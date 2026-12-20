"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const loadApp = require("./load-app");

function forecastData() {
    return {
        current: {
            temperature_2m: 0, apparent_temperature: -3.2,
            relative_humidity_2m: 85, wind_speed_10m: 2.5, weather_code: 0
        },
        daily: {
            time: ["2024-02-28", "2024-02-29", "2024-03-01"],
            temperature_2m_max: [2, 4, 6],
            temperature_2m_min: [-3, -1, 0],
            weather_code: [0, 61, 3]
        }
    };
}

test("Прогноз сохраняет нули, отрицательные температуры и високосный день", () => {
    const forecast = loadApp().normalizeForecast(forecastData());
    assert.deepEqual({ ...forecast.current }, {
        temperature: 0, feelsLike: -3.2, humidity: 85, wind: 2.5, code: 0
    });
    assert.equal(forecast.days.length, 3);
    assert.deepEqual({ ...forecast.days[1] }, { date: "2024-02-29", high: 4, low: -1, code: 61 });
    assert.equal(forecast.days[2].low, 0);
});

test("Пропуски и некорректные числа не превращаются в нулевые показания", () => {
    const data = forecastData();
    data.current.temperature_2m = null;
    data.current.wind_speed_10m = "1";
    data.daily.temperature_2m_max[0] = NaN;
    const forecast = loadApp().normalizeForecast(data);
    assert.equal(forecast.current.temperature, null);
    assert.equal(forecast.current.wind, null);
    assert.equal(forecast.days[0].high, null);
});

test("Прогноз отклоняется при нехватке данных, пропуске или повторе даты", () => {
    const { normalizeForecast } = loadApp();
    const data = forecastData();
    assert.throws(() => normalizeForecast({ daily: data.daily }), /три дня/);
    for (const date of ["2024-02-30", "2024-02-28", "2024-03-01"]) {
        data.daily.time[1] = date;
        assert.throws(() => normalizeForecast(data), /даты/);
    }
    const short = forecastData();
    short.daily.weather_code.pop();
    assert.throws(() => normalizeForecast(short), /три дня/);
});

test("Границы координат допустимы, при неверном значении запрос не отправляется", async () => {
    let calls = 0;
    const { validCoordinates, getForecast } = loadApp({ fetch: () => { calls++; } });
    for (const [latitude, longitude] of [[0, 0], [-90, -180], [90, 180]]) {
        assert.equal(validCoordinates({ latitude, longitude }), true);
    }
    for (const value of [undefined, null, "", "0", false, NaN, Infinity, -181, 181]) {
        await assert.rejects(getForecast({ latitude: 0, longitude: value }), /координаты/);
    }
    await assert.rejects(getForecast({ latitude: 91, longitude: 0 }), /координаты/);
    assert.equal(calls, 0);
});

test("Open-Meteo получает координаты, единицы измерения и запрос на три дня без кеша", async () => {
    const app = loadApp({
        fetch: async (url, options) => {
            assert.equal(url.origin + url.pathname, "https://api.open-meteo.com/v1/forecast");
            const params = url.searchParams;
            assert.equal(params.get("latitude"), "0");
            assert.equal(params.get("longitude"), "-18.5");
            assert.equal(params.get("forecast_days"), "3");
            assert.equal(params.get("temperature_unit"), "celsius");
            assert.equal(params.get("wind_speed_unit"), "ms");
            assert.equal(params.get("timezone"), "auto");
            assert.equal(options.cache, "no-store");
            return Response.json(forecastData());
        }
    });
    const result = await app.getForecast({ latitude: 0, longitude: -18.5 });
    assert.equal(result.days[2].high, 6);
});

test("Лимит запросов, сбой сервиса, неверный JSON и ошибка сети различаются", async () => {
    const cases = [
        [() => new Response(null, { status: 429 }), /Слишком много запросов/],
        [() => new Response(null, { status: 503 }), /недоступен/],
        [() => new Response("{"), /прочитать ответ/],
        [() => { throw new TypeError("Failed to fetch"); }, /Ошибка сети/]
    ];
    for (const [fetch, message] of cases) {
        await assert.rejects(loadApp({ fetch }).requestJson("/forecast"), message);
    }
});

function pendingFetch(url, { signal }) {
    return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
}

test("Таймаут прерывает зависший запрос", { timeout: 1000 }, async () => {
    const { requestJson } = loadApp({ fetch: pendingFetch });
    await assert.rejects(requestJson("/forecast", { timeout: 5 }), /не ответил вовремя/);
});

test("Отмена устаревшего поиска не выдаётся за таймаут", { timeout: 1000 }, async () => {
    const { searchCities } = loadApp({ fetch: pendingFetch });
    const controller = new AbortController();
    const search = searchCities("Моск", controller.signal);
    controller.abort();
    await assert.rejects(search, { name: "AbortError" });
});
