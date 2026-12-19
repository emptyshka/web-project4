"use strict";

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function createButton(text, className) {
    const button = createElement("button", className, text);
    button.type = "button";
    return button;
}

function createPlaces() {
    const panel = createElement("aside", "places");
    const title = createElement("h2", "places__title", "Мои места");
    title.id = "places-title";
    panel.setAttribute("aria-labelledby", title.id);

    const list = createElement("ul", "places__list");
    const empty = createElement("p", "places__empty", "Список городов пока пуст.");
    const locate = createButton("Моё местоположение", "places__locate");

    const form = createElement("form", "city-form");
    const label = createElement("label", "city-form__label", "Добавить город");
    const input = createElement("input", "city-form__input");
    input.id = "city";
    input.type = "search";
    input.placeholder = "Название города";
    input.autocomplete = "off";
    label.htmlFor = input.id;

    const suggestions = createElement("ul", "city-form__suggestions");
    suggestions.id = "city-suggestions";
    suggestions.hidden = true;
    suggestions.setAttribute("role", "listbox");
    suggestions.setAttribute("aria-label", "Найденные города");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-controls", suggestions.id);
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-autocomplete", "list");

    const message = createElement("p", "city-form__message");
    message.id = "city-message";
    message.setAttribute("role", "status");
    input.setAttribute("aria-describedby", message.id);
    const add = createButton("Добавить", "city-form__add");
    add.type = "submit";

    const field = createElement("div", "city-form__field");
    field.append(input, suggestions);
    form.append(label, field, message, add);
    panel.append(title, empty, list, locate, form);
    return { panel, list, empty, locate, form, input, suggestions, message, add };
}

function createCurrentWeather() {
    const section = createElement("section", "current");
    const title = createElement("h3", "current__title", "Сейчас");
    const temperature = createElement("strong", "current__temperature", "—");
    const description = createElement("p", "current__description");
    const details = createElement("dl", "current__details");

    function addDetail(label) {
        const row = createElement("div", "current__detail");
        const value = createElement("dd", "", "—");
        row.append(createElement("dt", "", label), value);
        details.append(row);
        return value;
    }

    const feelsLike = addDetail("Ощущается как");
    const wind = addDetail("Ветер");
    const humidity = addDetail("Влажность");
    section.append(title, temperature, description, details);
    return { section, temperature, description, feelsLike, wind, humidity };
}

function createForecastDay(label) {
    const item = createElement("li", "forecast-day");
    const title = createElement("h4", "forecast-day__title", label);
    const date = createElement("time", "forecast-day__date");
    const description = createElement("p", "forecast-day__description");
    const temperatures = createElement("p", "forecast-day__temperatures");
    const high = createElement("span", "forecast-day__high", "—");
    const low = createElement("span", "forecast-day__low", "—");
    temperatures.append("Макс. ", high, " / мин. ", low);
    item.append(title, date, description, temperatures);
    return { item, title, date, description, high, low };
}

function createWeather() {
    const panel = createElement("section", "weather");
    panel.id = "weather";
    panel.tabIndex = -1;
    const header = createElement("header", "weather__header");
    const title = createElement("h2", "weather__title", "Прогноз погоды");
    title.id = "weather-title";
    panel.setAttribute("aria-labelledby", title.id);
    const refresh = createButton("Обновить", "weather__refresh");
    refresh.setAttribute("aria-label", "Обновить погоду");
    header.append(title, refresh);

    const status = createElement("p", "weather__status");
    status.setAttribute("role", "status");
    const content = createElement("div", "weather__content");
    const current = createCurrentWeather();
    const forecast = createElement("section", "forecast");
    const list = createElement("ol", "forecast__days");
    const days = ["Сегодня", "Завтра", "Послезавтра"].map(createForecastDay);
    for (const day of days) list.append(day.item);
    forecast.append(createElement("h3", "forecast__title", "Прогноз на три дня"), list);
    const updated = createElement("p", "weather__updated");
    content.append(current.section, forecast, updated);
    panel.append(header, status, content);

    function setState(state, message) {
        panel.dataset.state = state;
        status.textContent = message;
        content.hidden = state !== "success";
        content.setAttribute("aria-busy", String(state === "loading"));
        refresh.disabled = state === "empty" || state === "loading";
    }

    return { panel, title, refresh, current, days, updated, setState };
}

function createInterface() {
    const skipLink = createElement("a", "skip-link", "Перейти к прогнозу");
    skipLink.href = "#weather";
    const header = createElement("header", "page-header");
    const date = createElement("time", "page-header__date");
    const today = new Date();
    date.dateTime = today.toLocaleDateString("sv-SE");
    date.textContent = today.toLocaleDateString("ru-RU", {
        weekday: "long", day: "numeric", month: "long", year: "numeric"
    });
    header.append(createElement("h1", "page-header__title", "Метеосводка"), date);
    const main = createElement("main", "dashboard");
    const places = createPlaces();
    const weather = createWeather();
    main.append(places.panel, weather.panel);
    document.body.append(skipLink, header, main);
    return { places, weather };
}
