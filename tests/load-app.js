"use strict";

const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

// Как в index.html, скрипты работают в общем окружении. Для каждого теста оно своё.
function loadApp(overrides = {}) {
    const context = vm.createContext({
        URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
        SyntaxError, TypeError, ...overrides
    });
    for (const file of ["weather-api.js", "location.js", "storage.js"]) {
        const source = readFileSync(join(__dirname, "..", "js", file), "utf8");
        vm.runInContext(source, context, { filename: file });
    }
    return context;
}

module.exports = loadApp;
