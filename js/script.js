"use strict";

const { places, weather } = createInterface();

places.locate.disabled = true;
places.input.disabled = true;
places.add.disabled = true;
weather.setState("empty", "Место для прогноза пока не выбрано.");
