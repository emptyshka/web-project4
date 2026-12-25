"use strict";

const { places, weather } = createInterface();
const { locations, active: restoredPlace, message: storageWarning } = loadPlaces();
const forecasts = new WeakMap();
const updating = new Set();
const refreshErrors = new Map();

let placeRequest;
let forecastRequest;
let currentPlace;
let searchTimer;
let searchRequest;
let selectedCity;
let suggestions = [];

function updateRefreshStatus() {
    const state = weather.panel.dataset.state;
    weather.refresh.disabled = updating.size > 0 || state === "loading" || state === "empty";
    if (state !== "success") return;

    if (updating.size) {
        weather.status.textContent = "Обновляем погоду для всех мест…";
    } else if (refreshErrors.size) {
        const all = [...locations.values()];
        const failed = [...refreshErrors.keys()].map(place => placeLabel(place, all));
        const warning = refreshErrors.has(currentPlace) ? " Показан предыдущий прогноз." : "";
        weather.status.textContent = "Не удалось обновить прогноз (" + failed.join(", ")
            + ")." + warning + " Нажмите «Обновить», чтобы повторить.";
    } else {
        weather.status.textContent = "";
    }
}

async function refreshAll() {
    if (updating.size || !currentPlace) return;
    const batch = [...locations.values()];
    refreshErrors.clear();
    for (const place of batch) updating.add(place);
    if (!forecasts.has(currentPlace)) weather.setState("loading", "Обновляем прогноз…");
    updateRefreshStatus();

    await Promise.all(batch.map(async place => {
        try {
            const forecast = await getForecast(place);
            forecasts.set(place, forecast);
        } catch (error) {
            if (locations.get(placeKey(place)) === place) refreshErrors.set(place, error.message);
        } finally {
            updating.delete(place);
        }
        // Пока загружался прогноз, пользователь мог переключиться на другой город.
        if (place === currentPlace) showForecast(place);
    }));
    updateRefreshStatus();
}

async function showForecast(place) {
    forecastRequest?.abort();
    weather.title.textContent = placeLabel(place, [...locations.values()]);
    if (forecasts.has(place)) {
        renderForecast(weather, forecasts.get(place));
        updateRefreshStatus();
        return;
    }
    if (updating.has(place)) {
        weather.setState("loading", "Обновляем прогноз…");
        return;
    }
    if (refreshErrors.has(place)) {
        weather.setState("error", refreshErrors.get(place));
        updateRefreshStatus();
        return;
    }

    const request = new AbortController();
    forecastRequest = request;
    weather.setState("loading", "Загружаем прогноз…");

    try {
        const forecast = await getForecast(place, { signal: request.signal });
        if (request.signal.aborted) return;
        forecasts.set(place, forecast);
        renderForecast(weather, forecast);
    } catch (error) {
        if (!request.signal.aborted) weather.setState("error", error.message);
    }
    if (!request.signal.aborted) updateRefreshStatus();
}

function updatePlaceList() {
    renderPlaceList(places, [...locations.values()], item => {
        cancelPlaceRequest();
        activatePlace(item);
    });
    setLocationProgress();
}

function setLocationProgress(label) {
    places.locate.disabled = Boolean(label);
    places.locate.textContent = label || (locations.has("current")
        ? "Уточнить местоположение" : "Моё местоположение");
}

function activatePlace(place, save = true) {
    currentPlace = place;
    if (save) places.storageMessage.textContent = savePlaces(locations, place);
    for (const button of places.list.querySelectorAll("button")) {
        button.setAttribute("aria-current", String(button.dataset.key === placeKey(place)));
    }
    showForecast(place);
}

function closeSuggestions() {
    clearTimeout(searchTimer);
    if (searchRequest) {
        searchRequest.abort();
        searchRequest = null;
        places.field.setAttribute("aria-busy", "false");
        places.message.textContent = "";
    }
    places.input.removeAttribute("aria-activedescendant");
    renderSuggestions(places, []);
}

function setCityError(message) {
    places.input.setAttribute("aria-invalid", String(Boolean(message)));
    places.message.textContent = message;
}

function selectCity(city) {
    selectedCity = city;
    places.input.value = city.name;
    suggestions = [];
    closeSuggestions();
    setCityError("");
    places.input.focus();
}

async function loadSuggestions(name) {
    const request = new AbortController();
    searchRequest = request;
    places.field.setAttribute("aria-busy", "true");
    places.message.textContent = "Ищем города…";
    try {
        const cities = await searchCities(name, request.signal);
        if (request.signal.aborted) return;
        suggestions = cities;
        renderSuggestions(places, cities, selectCity);
        setCityError(cities.length ? "" : "Города не найдены. Уточните название.");
    } catch (error) {
        if (!request.signal.aborted) places.message.textContent = error.message;
    } finally {
        if (!request.signal.aborted) {
            places.field.setAttribute("aria-busy", "false");
            searchRequest = null;
        }
    }
}

function cancelPlaceRequest() {
    placeRequest?.abort();
    setLocationProgress();
    places.showLocationError();
    places.add.disabled = false;
    setCityError("");
    if (!currentPlace) weather.setState("empty", "Введите город или определите местоположение.");
}

async function choosePlace(city, save = true) {
    closeSuggestions();
    suggestions = [];
    cancelPlaceRequest();
    const request = new AbortController();
    placeRequest = request;
    places.add.disabled = true;
    if (!city) {
        setLocationProgress("Определяем место…");
        if (!currentPlace) weather.setState("loading", "Определяем местоположение…");
    }

    try {
        const place = city ?? await getCurrentPlace({
            signal: request.signal,
            onRetry: () => setLocationProgress("Повторяем запрос…")
        });
        // Запрос геолокации нельзя отменить. После ручного ввода игнорируем его ответ.
        if (request.signal.aborted) return;
        const key = placeKey(place);
        if (city && locations.has(key)) {
            setCityError("Этот город уже есть в списке «Мои места».");
            return;
        }
        refreshErrors.delete(locations.get(key));
        locations.set(key, place);
        updatePlaceList();
        places.input.value = "";
        selectedCity = null;
        activatePlace(place, save);
    } catch (error) {
        if (request.signal.aborted) return;
        if (!currentPlace) weather.setState("empty", "Место для прогноза пока не выбрано.");
        if (city) places.message.textContent = error.message;
        else places.showLocationError(error);
        if (!currentPlace) places.input.focus();
    } finally {
        if (!request.signal.aborted) {
            setLocationProgress();
            places.add.disabled = false;
        }
    }
}

function reopenSuggestions() {
    if (!places.suggestions.hidden || selectedCity || searchRequest) return;
    const name = places.input.value.trim();
    if (name.length < 2) return;
    clearTimeout(searchTimer);
    setCityError("");
    if (suggestions.length) {
        renderSuggestions(places, suggestions, selectCity);
    } else {
        loadSuggestions(name);
    }
}

places.input.addEventListener("input", () => {
    selectedCity = null;
    suggestions = [];
    closeSuggestions();
    cancelPlaceRequest();
    const name = places.input.value.trim();
    if (name.length >= 2) searchTimer = setTimeout(() => loadSuggestions(name), 350);
});
places.input.addEventListener("click", reopenSuggestions);
places.input.addEventListener("blur", closeSuggestions);
places.input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
        event.preventDefault();
        closeSuggestions();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        reopenSuggestions();
        highlightSuggestion(places, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
        const active = places.suggestions.querySelector('[aria-selected="true"]');
        if (active) {
            event.preventDefault();
            active.click();
        }
    }
});
document.addEventListener("pointerdown", event => {
    if (!places.field.contains(event.target)) closeSuggestions();
});
places.form.addEventListener("submit", event => {
    event.preventDefault();
    const error = citySelectionError(places.input.value, selectedCity);
    if (error) {
        closeSuggestions();
        setCityError(error);
        places.input.focus();
        return;
    }
    choosePlace(selectedCity);
    places.input.focus();
});
places.locate.addEventListener("click", () => choosePlace());
weather.refresh.addEventListener("click", refreshAll);

places.storageMessage.textContent = storageWarning || "";
if (restoredPlace) {
    updatePlaceList();
    activatePlace(restoredPlace, false);
} else {
    // Не перезаписываем повреждённые данные при автоматическом запуске.
    choosePlace(null, !storageWarning);
}
