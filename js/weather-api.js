"use strict";

async function requestJson(url, { signal, timeout = 12000 } = {}) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, timeout);

    try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (response.status === 429) {
            throw new Error("Слишком много запросов. Попробуйте позже.");
        }
        if (!response.ok) {
            throw new Error("Сервис временно недоступен. Попробуйте ещё раз.");
        }
        return await response.json();
    } catch (error) {
        if (signal?.aborted) throw error;
        if (controller.signal.aborted) {
            throw new Error("Сервис не ответил вовремя. Повторите запрос.");
        }
        if (error instanceof SyntaxError) {
            throw new Error("Не удалось прочитать ответ сервиса.");
        }
        if (error instanceof TypeError) {
            throw new Error("Ошибка сети. Проверьте подключение к интернету.");
        }
        throw error;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
    }
}

function validCoordinates(place) {
    return Number.isFinite(place?.latitude) && Math.abs(place.latitude) <= 90
        && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180;
}

function normalizeForecast(data) {
    const current = data?.current;
    const daily = data?.daily;
    const fields = ["time", "temperature_2m_max", "temperature_2m_min", "weather_code"];
    if (!current || typeof current !== "object" || Array.isArray(current)
        || !daily || fields.some(key => !Array.isArray(daily[key]) || daily[key].length < 3)) {
        throw new Error("Сервис не вернул прогноз на три дня.");
    }

    function numberOrNull(value) {
        return Number.isFinite(value) ? value : null;
    }

    // Даты приходят по местному времени города. Проверяем календарные дни без сдвига часового пояса.
    const days = daily.time.slice(0, 3).map((date, index) => {
        const timestamp = Date.parse(date);
        if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date
            || (index > 0 && timestamp - Date.parse(daily.time[index - 1]) !== 86400000)) {
            throw new Error("Сервис вернул неверные даты прогноза.");
        }
        return {
            date,
            high: numberOrNull(daily.temperature_2m_max[index]),
            low: numberOrNull(daily.temperature_2m_min[index]),
            code: numberOrNull(daily.weather_code[index])
        };
    });

    return {
        current: {
            temperature: numberOrNull(current.temperature_2m),
            feelsLike: numberOrNull(current.apparent_temperature),
            wind: numberOrNull(current.wind_speed_10m),
            humidity: numberOrNull(current.relative_humidity_2m),
            code: numberOrNull(current.weather_code)
        },
        days,
        receivedAt: Date.now()
    };
}

async function getForecast(place, options) {
    if (!validCoordinates(place)) throw new Error("Проверьте координаты выбранного места.");
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
        latitude: place.latitude,
        longitude: place.longitude,
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code",
        daily: "weather_code,temperature_2m_max,temperature_2m_min",
        timezone: "auto",
        forecast_days: 3,
        temperature_unit: "celsius",
        wind_speed_unit: "ms"
    });
    return normalizeForecast(await requestJson(url, options));
}
