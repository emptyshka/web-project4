"use strict";

function getCurrentPlace() {
    return new Promise((resolve, reject) => {
        function fail(error) {
            let message = "Не удалось определить местоположение.";
            if (error?.code === 1 || error?.name === "SecurityError") {
                message = "Доступ к геолокации запрещён.";
            } else if (error?.code === 3) {
                message = "Время ожидания геолокации истекло.";
            }
            reject(new Error(message + " Введите город вручную."));
        }

        try {
            if (!navigator.geolocation) {
                fail();
                return;
            }
            navigator.geolocation.getCurrentPosition(position => {
                if (!validCoordinates(position.coords)) {
                    fail();
                    return;
                }
                const { latitude, longitude } = position.coords;
                resolve({ id: "current", name: "Моё местоположение", latitude, longitude });
            }, fail, { timeout: 10000, maximumAge: 0 });
        } catch (error) {
            fail(error);
        }
    });
}

function placeKey(place) {
    if (place.id === "current") return "current";
    return place.id != null ? "city:" + place.id : "coords:" + place.latitude + "," + place.longitude;
}

async function searchCities(name, signal) {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({ name, language: "ru", count: 10 });
    const data = await requestJson(url, { signal });
    if (!data || typeof data !== "object" || Array.isArray(data)
        || (data.results !== undefined && !Array.isArray(data.results))) {
        throw new Error("Не удалось прочитать список городов.");
    }
    return (data.results ?? []).filter(item => validCoordinates(item)
        && typeof item.feature_code === "string" && item.feature_code.startsWith("PPL")
        && typeof item.name === "string" && item.name.trim());
}

function citySelectionError(value, city) {
    if (!value.trim()) return "Введите название города.";
    if (value.trim().length < 2) return "Введите хотя бы две буквы названия.";
    if (!city || value !== city.name) return "Выберите город из списка подсказок.";
    return "";
}
