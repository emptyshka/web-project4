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
    locate.setAttribute("aria-live", "polite");
    const locationMessage = createElement("p", "places__notice places__error");
    locationMessage.setAttribute("role", "status");
    const details = createElement("details", "places__details");
    const reason = createElement("p");
    details.append(createElement("summary", "", "Подробнее об ошибке"), reason);
    details.hidden = true;

    function showLocationError(error) {
        locationMessage.textContent = error?.message || "";
        reason.textContent = error?.details || "";
        details.open = false;
        details.hidden = !reason.textContent;
    }

    const storageMessage = createElement("p", "places__notice");
    storageMessage.setAttribute("role", "status");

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
    panel.append(title, empty, list, locate, locationMessage, details, storageMessage, form);
    return { panel, list, empty, locate, showLocationError, storageMessage,
        form, field, input, suggestions, message, add };
}

function regionLabel(city, cities) {
    const namesakes = cities.filter(other => other !== city && other.name === city.name
        && other.admin1 === city.admin1 && other.country === city.country);
    let detail = "";
    if (namesakes.length) {
        detail = city.admin2 && !namesakes.some(other => other.admin2 === city.admin2)
            ? city.admin2 : [city.latitude, city.longitude].join(", ");
    }
    return [detail, city.admin1, city.country].filter(Boolean).join(", ");
}

function placeLabel(place, locations) {
    if (!locations.some(other => other !== place && other.name === place.name)) return place.name;
    return [place.name, regionLabel(place, locations)].filter(Boolean).join(", ");
}

function renderPlaceList(places, locations, onSelect) {
    const items = locations.map(place => {
        const item = createElement("li");
        const button = createButton(placeLabel(place, locations));
        button.dataset.key = placeKey(place);
        button.setAttribute("aria-controls", "weather");
        button.addEventListener("click", () => onSelect(place));
        item.append(button);
        return item;
    });
    places.empty.hidden = items.length > 0;
    places.list.replaceChildren(...items);
}

function renderSuggestions(places, cities, onSelect) {
    const options = cities.map((city, index) => {
        const option = createElement("li", "", city.name);
        option.id = "city-option-" + index;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        const region = regionLabel(city, cities);
        if (region) option.append(createElement("small", "", region));
        option.addEventListener("mousedown", event => event.preventDefault());
        option.addEventListener("click", () => onSelect(city));
        return option;
    });
    places.suggestions.replaceChildren(...options);
    places.suggestions.hidden = !options.length;
    places.input.setAttribute("aria-expanded", String(options.length > 0));
}

function highlightSuggestion(places, direction) {
    const options = places.suggestions.children;
    if (!options.length) return;
    const current = places.suggestions.querySelector('[aria-selected="true"]');
    let next;
    if (direction > 0) {
        next = current?.nextElementSibling ?? options[0];
    } else {
        next = current?.previousElementSibling ?? options[options.length - 1];
    }
    current?.setAttribute("aria-selected", "false");
    next.setAttribute("aria-selected", "true");
    places.input.setAttribute("aria-activedescendant", next.id);
    next.scrollIntoView({ block: "nearest" });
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

// Коды погоды WMO из ответа Open-Meteo.
const weatherDescriptions = {
    0: "Ясно", 1: "Преимущественно ясно", 2: "Переменная облачность", 3: "Пасмурно",
    45: "Туман", 48: "Туман с изморозью",
    51: "Слабая морось", 53: "Морось", 55: "Сильная морось",
    56: "Ледяная морось", 57: "Сильная ледяная морось",
    61: "Небольшой дождь", 63: "Дождь", 65: "Сильный дождь",
    66: "Ледяной дождь", 67: "Сильный ледяной дождь",
    71: "Небольшой снег", 73: "Снег", 75: "Сильный снег", 77: "Снежные зёрна",
    80: "Небольшой ливень", 81: "Ливень", 82: "Сильный ливень",
    85: "Ливневый снег", 86: "Сильный ливневый снег",
    95: "Гроза", 96: "Гроза с градом", 97: "Сильная гроза", 99: "Гроза с крупным градом"
};

function formatValue(value, unit, digits = 0) {
    if (!Number.isFinite(value)) return "—";
    const rounded = Number(value.toFixed(digits)) || 0;
    return rounded.toLocaleString("ru-RU").replace("-", "−") + unit;
}

function renderForecast(view, forecast) {
    const current = forecast.current;
    view.current.temperature.textContent = formatValue(current.temperature, "°C");
    view.current.description.textContent = weatherDescriptions[current.code] ?? "Нет описания";
    view.current.feelsLike.textContent = formatValue(current.feelsLike, "°");
    view.current.wind.textContent = formatValue(current.wind, " м/с", 1);
    view.current.humidity.textContent = formatValue(current.humidity, " %");

    const dateFormat = new Intl.DateTimeFormat("ru-RU", {
        timeZone: "UTC", day: "numeric", month: "long"
    });
    forecast.days.forEach((day, index) => {
        const row = view.days[index];
        row.date.dateTime = day.date;
        row.date.textContent = dateFormat.format(new Date(day.date));
        row.description.textContent = weatherDescriptions[day.code] ?? "Нет описания";
        row.high.textContent = formatValue(day.high, "°");
        row.low.textContent = formatValue(day.low, "°");
    });

    const time = new Date(forecast.receivedAt).toLocaleTimeString("ru-RU", {
        hour: "2-digit", minute: "2-digit"
    });
    const source = createElement("a", "weather__source", "Open-Meteo");
    source.href = "https://open-meteo.com/";
    view.updated.replaceChildren(`Обновлено в ${time} · `, source);
    view.setState("success", "");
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
    refresh.setAttribute("aria-label", "Обновить погоду для всех мест");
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

    return { panel, title, refresh, status, current, days, updated, setState };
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
