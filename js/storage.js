"use strict";

const placesStorageKey = "weather.places.v1";

function storedPlace(place) {
    if (!validCoordinates(place) || typeof place.name !== "string" || !place.name.trim()) {
        return null;
    }
    const { id, latitude, longitude } = place;
    if (id !== undefined && id !== "current" && !(Number.isSafeInteger(id) && id > 0)) {
        return null;
    }

    // Для списка нужны только координаты, идентификатор и подписи.
    const result = { id, name: place.name.trim(), latitude, longitude };
    for (const field of ["country", "admin1", "admin2"]) {
        if (typeof place[field] === "string") result[field] = place[field].trim();
    }
    return result;
}

function loadPlaces() {
    const locations = new Map();
    let raw;
    try {
        raw = localStorage.getItem(placesStorageKey);
    } catch {
        return { locations, message: "Хранилище браузера недоступно. Места доступны только на этой странице." };
    }
    if (raw === null) return { locations };

    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return { locations, message: "Не удалось прочитать сохранённые места." };
    }
    if (!Array.isArray(data?.places)) {
        return { locations, message: "Не удалось прочитать сохранённые места." };
    }

    for (const entry of data.places) {
        const place = storedPlace(entry);
        if (place) locations.set(placeKey(place), place);
    }
    const active = locations.get(data.activeKey) ?? locations.values().next().value;
    const message = locations.size < data.places.length ? "Часть сохранённых мест пропущена." : "";
    return { locations, active, message };
}

function savePlaces(locations, active) {
    const data = {
        places: Array.from(locations.values(), storedPlace),
        activeKey: placeKey(active)
    };
    try {
        localStorage.setItem(placesStorageKey, JSON.stringify(data));
        return "";
    } catch {
        return "Не удалось сохранить изменения. После перезагрузки они могут пропасть.";
    }
}
