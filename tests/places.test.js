"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const loadApp = require("./load-app");

const first = {
    id: 101, name: "Мирный", admin1: "Якутия", country: "Россия",
    latitude: 62.54, longitude: 113.96, feature_code: "PPL"
};
const second = {
    ...first, id: 102, admin1: "Архангельская область", latitude: 62.76, longitude: 40.34
};

test("Поиск оставляет населённые пункты с координатами и различает одноимённые города", async () => {
    const results = [
        first, second, null, { ...first, feature_code: "AIRP" },
        { ...first, longitude: null }, { ...first, name: " " }
    ];
    const app = loadApp({
        fetch: async url => {
            assert.equal(url.origin + url.pathname, "https://geocoding-api.open-meteo.com/v1/search");
            assert.equal(url.searchParams.get("name"), "Мирный");
            assert.equal(url.searchParams.get("language"), "ru");
            return Response.json({ results });
        }
    });
    const cities = await app.searchCities("Мирный");
    assert.deepEqual(Array.from(cities, app.placeKey), ["city:101", "city:102"]);
});

test("Пустая выдача поиска отличается от повреждённого ответа", async () => {
    const app = loadApp({ fetch: () => Response.json({ generationtime_ms: 1 }) });
    assert.equal((await app.searchCities("Ненайдено")).length, 0);
    app.fetch = () => Response.json({ results: "ошибка" });
    await assert.rejects(app.searchCities("Мирный"), /прочитать список городов/);
});

test("Для добавления нужен выбранный город с неизменённым названием", () => {
    const { citySelectionError } = loadApp();
    assert.ok(citySelectionError("  ", null));
    assert.ok(citySelectionError("М", null));
    assert.ok(citySelectionError("Мирный", null));
    assert.ok(citySelectionError("Мирный!", first));
    assert.equal(citySelectionError("Мирный", first), "");
});

test("При отказе в геолокации или таймауте предлагается ручной ввод", async () => {
    for (const code of [1, 2, 3]) {
        const geolocation = { getCurrentPosition: (success, fail) => fail({ code }) };
        const app = loadApp({ navigator: { geolocation } });
        await assert.rejects(app.getCurrentPlace(), /Введите город вручную/);
    }
});

function memoryStorage() {
    const data = new Map();
    return {
        getItem: key => data.get(key) ?? null,
        setItem: (key, value) => data.set(key, value)
    };
}

test("После перезапуска сохраняются порядок мест, регионы и активный город", () => {
    const localStorage = memoryStorage();
    const app = loadApp({ localStorage });
    assert.equal(app.loadPlaces().locations.size, 0);
    const current = { id: "current", name: "Моё местоположение", latitude: 0, longitude: 0 };
    const places = [current, first, second];
    const locations = new Map(places.map(place => [app.placeKey(place), place]));
    assert.equal(app.savePlaces(locations, second), "");

    const restored = loadApp({ localStorage }).loadPlaces();
    assert.deepEqual([...restored.locations.keys()], ["current", "city:101", "city:102"]);
    assert.equal(restored.active, restored.locations.get("city:102"));
    assert.equal(restored.active.admin1, second.admin1);
    assert.equal(restored.locations.get("city:101").admin1, first.admin1);
    assert.equal(restored.locations.get("current").latitude, 0);
    assert.equal(restored.locations.get("current").longitude, 0);
});

test("Восстановление пропускает дубли и повреждённые места, сохраняя корректные", () => {
    const places = [
        null, { ...first, id: 103, longitude: null }, { ...first, id: 104, latitude: undefined },
        { ...first, id: 105, latitude: "0" }, { ...first, id: 106, name: " " },
        first, first, second
    ];
    const raw = JSON.stringify({ places, activeKey: "city:103" });
    const app = loadApp({ localStorage: { getItem: () => raw } });
    const restored = app.loadPlaces();
    assert.deepEqual([...restored.locations.keys()], ["city:101", "city:102"]);
    assert.equal(restored.active.id, first.id);
    assert.ok(restored.message);
});

test("Повреждённые данные не перезаписываются при чтении", () => {
    for (const raw of ["{", "null", '{"places":false}']) {
        let writes = 0;
        const localStorage = { getItem: () => raw, setItem: () => { writes++; } };
        const restored = loadApp({ localStorage }).loadPlaces();
        assert.equal(restored.locations.size, 0);
        assert.equal(restored.active, undefined);
        assert.ok(restored.message);
        assert.equal(writes, 0);
    }
});

test("Блокировка чтения и переполнение хранилища дают понятные предупреждения", () => {
    const localStorage = {
        getItem() { throw new DOMException("Denied", "SecurityError"); },
        setItem() { throw new DOMException("Full", "QuotaExceededError"); }
    };
    const app = loadApp({ localStorage });
    const { locations, message } = app.loadPlaces();
    assert.match(message, /недоступно/);
    locations.set(app.placeKey(first), first);
    assert.match(app.savePlaces(locations, first), /Не удалось сохранить/);
    assert.equal(locations.size, 1);
});
