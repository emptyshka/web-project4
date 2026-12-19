"use strict";

const { places, weather } = createInterface();

let placeRequest;
let forecastRequest;
let currentPlace;
let searchTimer;
let searchRequest;
let selectedCity;

async function showForecast(place) {
    forecastRequest?.abort();
    const request = new AbortController();
    forecastRequest = request;
    weather.title.textContent = place.name;
    weather.setState("loading", "Загружаем прогноз…");

    try {
        const forecast = await getForecast(place, { signal: request.signal });
        if (!request.signal.aborted) renderForecast(weather, forecast);
    } catch (error) {
        if (!request.signal.aborted) weather.setState("error", error.message);
    }
}

function closeSuggestions() {
    clearTimeout(searchTimer);
    if (searchRequest) {
        searchRequest.abort();
        searchRequest = null;
        places.field.setAttribute("aria-busy", "false");
        places.message.textContent = "";
    }
    renderSuggestions(places, []);
}

function selectCity(city) {
    selectedCity = city;
    places.input.value = city.name;
    closeSuggestions();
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
        renderSuggestions(places, cities, selectCity);
        places.message.textContent = cities.length ? "" : "Города не найдены. Уточните название.";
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
    places.locate.disabled = false;
    places.add.disabled = !places.input.value.trim();
    places.message.textContent = "";
    if (!currentPlace) weather.setState("empty", "Введите город или определите местоположение.");
}

async function choosePlace(cityName) {
    closeSuggestions();
    cancelPlaceRequest();
    const request = new AbortController();
    placeRequest = request;
    places.locate.disabled = !cityName;
    places.add.disabled = true;
    const message = cityName ? "Ищем город…" : "Определяем местоположение…";
    if (!currentPlace) weather.setState("loading", message);

    try {
        const place = cityName
            ? selectedCity ?? await getCityByName(cityName, request.signal)
            : await getCurrentPlace();
        // Запрос геолокации нельзя отменить. После ручного ввода игнорируем его ответ.
        if (request.signal.aborted) return;
        currentPlace = place;
        places.empty.hidden = true;
        places.list.replaceChildren(createElement("li", "", place.name));
        places.input.value = "";
        selectedCity = null;
        showForecast(place);
    } catch (error) {
        if (request.signal.aborted) return;
        if (!currentPlace) weather.setState("empty", "Место для прогноза пока не выбрано.");
        places.message.textContent = error.message;
        places.input.focus();
    } finally {
        if (!request.signal.aborted) {
            places.locate.disabled = false;
            places.add.disabled = !places.input.value.trim();
        }
    }
}

places.input.addEventListener("input", () => {
    selectedCity = null;
    closeSuggestions();
    cancelPlaceRequest();
    const name = places.input.value.trim();
    if (name.length >= 2) searchTimer = setTimeout(() => loadSuggestions(name), 350);
});
document.addEventListener("pointerdown", event => {
    if (!places.field.contains(event.target)) closeSuggestions();
});
places.form.addEventListener("submit", event => {
    event.preventDefault();
    const name = places.input.value.trim();
    if (name) choosePlace(name);
});
places.locate.addEventListener("click", () => choosePlace());
weather.refresh.addEventListener("click", () => showForecast(currentPlace));

choosePlace();
