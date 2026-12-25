"use strict";

function locationError(error, attempts) {
    let message = "Не удалось определить местоположение.";
    if (error?.code === 1 || error?.name === "SecurityError") {
        message = "Доступ к геолокации запрещён. Проверьте разрешения сайта и браузера.";
    } else if (error?.code === 2) {
        message = "Служба геолокации не смогла определить координаты. Попробуйте позже.";
    } else if (error?.code === 3) {
        message = "Время ожидания геолокации истекло.";
    }
    const result = new Error(message + " Введите город вручную.");
    const label = error?.code ? "Код ошибки " + error.code : error?.name;
    result.details = [label, "Попыток: " + attempts, error?.message].filter(Boolean).join(" · ");
    return result;
}

async function requestPosition(signal, timeout, maximumAge) {
    let timer;
    let cancel;
    try {
        return await new Promise((resolve, reject) => {
            cancel = () => reject(signal.reason);
            signal?.addEventListener("abort", cancel, { once: true });
            // Браузер может оставить запрос без ответа, в том числе при ожидании разрешения.
            timer = setTimeout(() => reject({
                code: 3, message: "Браузер не ответил за 30 секунд."
            }), timeout);
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout, maximumAge });
        });
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
    }
}

async function getCurrentPlace({ signal, onRetry } = {}) {
    if (!navigator.geolocation) {
        throw new Error("Геолокация недоступна в этом браузере. Введите город вручную.");
    }
    const deadline = Date.now() + 30000;
    const retryDelay = 1500;
    let attempts = 0;
    while (true) {
        signal?.throwIfAborted();
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw locationError({ code: 3 }, attempts);
        attempts++;
        let position;
        try {
            // При повторе для прогноза подходит и позиция за последнюю минуту.
            position = await requestPosition(signal, remaining, attempts === 1 ? 0 : 60000);
        } catch (error) {
            signal?.throwIfAborted();
            // Повторяем только при временной недоступности, в пределах тех же 30 секунд.
            if (error?.code !== 2 || attempts > 1 || Date.now() + retryDelay >= deadline) {
                throw locationError(error, attempts);
            }
            onRetry?.();
            await new Promise(resolve => setTimeout(resolve, retryDelay));
            continue;
        }
        if (!validCoordinates(position?.coords)) {
            throw new Error("Браузер вернул некорректные координаты. Введите город вручную.");
        }
        const { latitude, longitude } = position.coords;
        return { id: "current", name: "Моё местоположение", latitude, longitude };
    }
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
