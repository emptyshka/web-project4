"use strict";

const { places, weather } = createInterface();

let placeRequest;
let forecastRequest;
let currentPlace;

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

function cancelPlaceRequest() {
    placeRequest?.abort();
    places.locate.disabled = false;
    places.add.disabled = !places.input.value.trim();
    places.message.textContent = "";
    if (!currentPlace) weather.setState("empty", "Введите город или определите местоположение.");
}

async function choosePlace(cityName) {
    cancelPlaceRequest();
    const request = new AbortController();
    placeRequest = request;
    places.locate.disabled = !cityName;
    places.add.disabled = true;
    const message = cityName ? "Ищем город…" : "Определяем местоположение…";
    if (!currentPlace) weather.setState("loading", message);

    try {
        const place = cityName ? await getCityByName(cityName, request.signal) : await getCurrentPlace();
        // Запрос геолокации нельзя отменить. После ручного ввода игнорируем его ответ.
        if (request.signal.aborted) return;
        currentPlace = place;
        places.empty.hidden = true;
        places.list.replaceChildren(createElement("li", "", place.name));
        places.input.value = "";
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

places.input.addEventListener("input", cancelPlaceRequest);
places.form.addEventListener("submit", event => {
    event.preventDefault();
    const name = places.input.value.trim();
    if (name) choosePlace(name);
});
places.locate.addEventListener("click", () => choosePlace());
weather.refresh.addEventListener("click", () => showForecast(currentPlace));

choosePlace();
