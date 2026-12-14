// Coherencia del tema con lo que pinta el sistema: `node test_theme.js`
//
// Un <select> abre un desplegable que dibuja el sistema, no el CSS. Sin
// `color-scheme` en el tema, o sin colores propios en sus <option>, el popup
// sale con la paleta clara de Windows y el texto claro del tema encima: blanco
// sobre blanco, ilegible. No hay forma de ver ese popup sin Electron, asi que
// se vigila por texto, igual que test_preload.js cruza main y preload.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const theme = read('renderer/theme.css');
const settings = read('renderer/settings.html');

// Cada bloque de tema declara su color-scheme: [data-theme='x'] { ... } y el
// de 'auto', que vive dentro de la media query.
const blocks = [...theme.matchAll(/\[data-theme='([a-z]+)'\]\s*\{([^}]*)\}/g)];
const names = new Set(blocks.map((b) => b[1]));
for (const expected of ['grafito', 'papel', 'malva', 'auto']) assert.ok(names.has(expected), `no encuentro el tema ${expected}: la expresion ya no casa`);
for (const [, name, body] of blocks) {
  assert.match(body, /color-scheme:\s*(dark|light)\s*;/, `el tema "${name}" no declara color-scheme`);
}
// y coherente con su fondo: los oscuros dicen dark y los claros light
const scheme = (name) => /color-scheme:\s*(\w+)/.exec(blocks.find((b) => b[1] === name)[2])[1];
assert.strictEqual(scheme('grafito'), 'dark');
assert.strictEqual(scheme('malva'), 'dark');
assert.strictEqual(scheme('papel'), 'light');
assert.strictEqual(scheme('auto'), 'light', "el bloque de 'auto' dentro de la media query es el claro");

// Cada <select> de los ajustes pinta sus opciones con las variables del tema.
const selects = [...settings.matchAll(/<select\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
assert.ok(selects.length >= 1, 'no encuentro ningun <select>: la expresion ya no casa');
for (const id of selects) {
  const rule = new RegExp(`#${id}\\s+option[^{]*\\{[^}]*background:\\s*var\\(--[a-z-]+\\)[^}]*color:\\s*var\\(--[a-z-]+\\)`, 's');
  assert.match(settings, rule, `#${id}: sus <option> no llevan background y color del tema`);
}

console.log('test_theme: ok');
