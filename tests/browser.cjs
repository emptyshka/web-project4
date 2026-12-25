"use strict";

// Нужны Google Chrome и Playwright (npm install --no-save --package-lock=false playwright).
// node tests/browser.cjs         — тестовые ответы, без обращения к Open-Meteo
// node tests/browser.cjs --live  — отдельная проверка настоящего API
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { join, extname } = require("node:path");
const { chromium } = require("playwright");

const live = process.argv.includes("--live");
const location = { latitude: 59.94, longitude: 30.31 };
const forecastUrl = "https://api.open-meteo.com/v1/forecast";
const searchUrl = "https://geocoding-api.open-meteo.com/v1/search";
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
let browser, origin;

const server = createServer(async (req, res) => {
    const path = req.url === "/" ? "/index.html" : req.url;
    if (!/^\/(index\.html|style\.css|[\w-]+\.svg|js\/[\w-]+\.js)$/.test(path)) {
        return res.writeHead(404).end();
    }
    try {
        const file = await readFile(join(__dirname, "..", path));
        res.writeHead(200, { "Content-Type": types[extname(path)] + "; charset=utf-8" }).end(file);
    } catch {
        res.writeHead(404).end();
    }
});

before(async () => {
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    origin = "http://127.0.0.1:" + server.address().port;
    browser = await chromium.launch({ channel: "chrome", headless: true });
});

after(async () => {
    await browser?.close();
    server.close();
});

const cities = [
    { id: 1, name: "Казань", latitude: 55.79, longitude: 49.12, feature_code: "PPLA" },
    { id: 2, name: "Москва", latitude: 55.75, longitude: 37.62, feature_code: "PPLC" }
];

function forecast(temperature) {
    return {
        current: { temperature_2m: temperature, weather_code: 0 },
        daily: {
            time: ["2026-01-30", "2026-01-31", "2026-02-01"],
            temperature_2m_max: [5, 6, 7], temperature_2m_min: [-2, 0, 1], weather_code: [0, 1, 3]
        }
    };
}

async function openApp(t, { allowed = true, mobile = false, offline = false } = {}) {
    const context = await browser.newContext({
        geolocation: location, hasTouch: mobile, isMobile: mobile,
        viewport: mobile ? { width: 375, height: 812 } : { width: 1280, height: 800 }
    });
    const errors = [];
    t.after(async () => {
        await context.close();
        assert.deepEqual(errors, []);
    });
    await context.grantPermissions(allowed ? ["geolocation"] : [], { origin });
    const page = await context.newPage();
    page.setDefaultTimeout(live ? 16000 : 5000);
    page.on("pageerror", error => errors.push(error.message));
    const requests = [];
    page.on("request", request => {
        if (request.url().startsWith(forecastUrl)) {
            requests.push(new URL(request.url()).searchParams.get("latitude"));
        }
    });

    const network = { offline, failedCity: null, temperature: 10 };
    if (!live) {
        await page.route("https://**/*", route => {
            const url = new URL(route.request().url());
            if (url.href.startsWith(searchUrl)) {
                const name = url.searchParams.get("name");
                const results = cities.filter(city => city.name.startsWith(name));
                return route.fulfill({ json: { results } });
            }
            if (!url.href.startsWith(forecastUrl) || network.offline) return route.abort("failed");
            const latitude = Number(url.searchParams.get("latitude"));
            if (latitude === network.failedCity) return route.fulfill({ status: 503 });
            const index = cities.findIndex(city => city.latitude === latitude);
            return route.fulfill({ json: forecast(network.temperature + index + 1) });
        });
    }
    await page.goto(origin);
    return { page, network, requests };
}

async function checkWeather(page, name, temperature) {
    await page.locator('.weather[data-state="success"]').waitFor();
    assert.equal(await page.locator(".weather__title").innerText(), name);
    assert.equal(await page.locator('.places__list [aria-current="true"]').innerText(), name);
    assert.equal(await page.locator(".forecast-day:visible").count(), 3);
    const reading = await page.locator(".current__temperature").innerText();
    if (temperature === undefined) assert.match(reading, /\d+°C/);
    else assert.equal(reading, temperature + "°C");
}

async function addCity(page, name) {
    await page.locator("#city").fill(name);
    await page.getByRole("option").filter({ hasText: name }).first().click();
    await page.locator(".city-form__add").click();
}

async function refresh(page) {
    await page.locator(".weather__refresh").click();
    await page.locator(".weather__refresh:enabled").waitFor();
}

if (live) {
    test("Open-Meteo — геолокация, поиск города и повторные запросы", async t => {
        const { page, requests } = await openApp(t);
        await checkWeather(page, "Моё местоположение");
        await addCity(page, "Казань");
        await checkWeather(page, "Казань");
        assert.equal(new Set(requests).size, 2);
        await refresh(page);
        assert.deepEqual(requests.slice(2).sort(), requests.slice(0, 2).sort());
        assert.equal(await page.locator(".weather__status").innerText(), "");
        await checkWeather(page, "Казань");
    });
} else {
    test("Отказ в геолокации, неверный ввод и выбор города с клавиатуры", async t => {
        const { page, requests } = await openApp(t, { allowed: false });
        const input = page.locator("#city");
        await page.locator("#city:focus").waitFor();
        assert.match(await page.locator(".places__error").innerText(), /запрещён/);
        await input.fill("Неизвестный");
        await page.getByText(/Города не найдены/).waitFor();
        await input.press("Enter");
        assert.equal(await input.getAttribute("aria-invalid"), "true");
        assert.deepEqual(requests, []);
        await input.fill("Каз");
        const option = page.getByRole("option");
        await option.waitFor();
        await input.press("ArrowDown");
        assert.equal(await input.getAttribute("aria-activedescendant"), await option.getAttribute("id"));
        await input.press("Escape");
        assert.equal(await input.getAttribute("aria-expanded"), "false");
        await input.press("ArrowUp");
        await input.press("Enter");
        assert.equal(await input.inputValue(), "Казань");
        await input.press("Enter");
        await checkWeather(page, "Казань", 11);
    });

    test("Геолокация с выбранным городом, повторная попытка и диагностика", async t => {
        const { page, requests } = await openApp(t, { allowed: false });
        await page.locator(".places__error").waitFor();
        await addCity(page, "Казань");
        await checkWeather(page, "Казань", 11);
        await page.evaluate(() => {
            navigator.geolocation.getCurrentPosition = (ok, fail) => {
                window.failLocation = () => fail({ code: 2, message: "Position unavailable" });
            };
        });
        const button = page.locator(".places__locate");
        await button.click();
        assert.equal(await button.isDisabled(), true);
        assert.match(await button.innerText(), /Определяем/);
        await page.evaluate(() => {
            navigator.geolocation.getCurrentPosition = (ok, fail) => fail({ code: 2, message: "Unavailable" });
            window.failLocation();
        });
        await page.getByText("Повторяем запрос…").waitFor();
        await page.locator(".places__error").waitFor();
        await page.getByText("Подробнее об ошибке").click();
        assert.match(await page.locator(".places__details p").innerText(), /Код ошибки 2 · Попыток: 2 · Unavailable/);
        assert.equal(await button.isEnabled(), true);
        await checkWeather(page, "Казань", 11);
        assert.deepEqual(requests, ["55.79"]);
    });

    test("Ручной выбор отменяет геолокацию и сохраняет выбранный прогноз", async t => {
        const { page, requests } = await openApp(t);
        await checkWeather(page, "Моё местоположение", 10);
        await page.evaluate(() => {
            navigator.geolocation.getCurrentPosition = ok => { window.finishLocation = ok; };
        });
        await page.locator(".places__locate").click();
        await addCity(page, "Москва");
        await checkWeather(page, "Москва", 12);
        await page.evaluate(coords => window.finishLocation({ coords }), location);
        await checkWeather(page, "Москва", 12);
        assert.equal(await page.locator(".places__locate").innerText(), "Уточнить местоположение");
        assert.deepEqual(requests, ["59.94", "55.75"]);
    });

    test("Геолокация, два города, защита от дублей и восстановление после перезагрузки", async t => {
        const { page, network, requests } = await openApp(t);
        await checkWeather(page, "Моё местоположение", 10);
        await addCity(page, "Казань");
        await checkWeather(page, "Казань", 11);
        await addCity(page, "Москва");
        await checkWeather(page, "Москва", 12);
        await addCity(page, "Казань");
        assert.match(await page.locator("#city-message").innerText(), /уже есть/);
        const list = page.locator(".places__list button");
        await list.nth(1).click();
        await checkWeather(page, "Казань", 11);
        network.temperature = 20;
        await page.reload();
        await checkWeather(page, "Казань", 21);
        assert.deepEqual(await list.allInnerTexts(), ["Моё местоположение", "Казань", "Москва"]);
        assert.deepEqual(requests, ["59.94", "55.79", "55.75", "55.79"]);
    });

    test("Ошибка сети и повторная загрузка без перезагрузки страницы", async t => {
        const { page, network, requests } = await openApp(t, { offline: true });
        await page.locator('.weather[data-state="error"]').waitFor();
        assert.match(await page.locator(".weather__status").innerText(), /Ошибка сети/);
        const start = await page.evaluate(() => performance.timeOrigin);
        network.offline = false;
        await refresh(page);
        await checkWeather(page, "Моё местоположение", 10);
        assert.equal(await page.evaluate(() => performance.timeOrigin), start);
        assert.deepEqual(requests, ["59.94", "59.94"]);
    });

    test("Частичная ошибка при обновлении всех мест и повторная попытка", async t => {
        const { page, network, requests } = await openApp(t);
        await checkWeather(page, "Моё местоположение", 10);
        await addCity(page, "Москва");
        await checkWeather(page, "Москва", 12);
        network.temperature = 20;
        network.failedCity = cities[1].latitude;
        await refresh(page);
        assert.match(await page.locator(".weather__status").innerText(), /предыдущий прогноз/);
        await checkWeather(page, "Москва", 12);
        await page.locator(".places__list button").first().click();
        await checkWeather(page, "Моё местоположение", 20);
        network.failedCity = null;
        await refresh(page);
        await page.locator(".places__list button").last().click();
        await checkWeather(page, "Москва", 22);
        assert.equal(await page.locator(".weather__status").innerText(), "");
        assert.deepEqual(requests.slice(-2).sort(), ["55.75", "59.94"]);
    });

    test("Мобильная вёрстка и выбор города касанием", async t => {
        const { page } = await openApp(t, { mobile: true });
        await checkWeather(page, "Моё местоположение", 10);
        await page.locator("#city").fill("Мос");
        await page.getByRole("option").tap();
        await page.locator(".city-form__add").tap();
        await checkWeather(page, "Москва", 12);
        for (const width of [320, 375, 680, 768]) {
            await page.setViewportSize({ width, height: 812 });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            const field = await page.locator("#city").boundingBox();
            const add = await page.locator(".city-form__add").boundingBox();
            assert.ok(field.x + field.width <= add.x || field.y + field.height <= add.y);
        }
    });
}
