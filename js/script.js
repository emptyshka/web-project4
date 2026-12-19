"use strict";

const { places, weather } = createInterface();

places.locate.disabled = true;
places.input.disabled = true;
places.add.disabled = true;
weather.setState("empty", "Место для прогноза пока не выбрано.");

let forecastRequest;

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
