// Check de renderer/shortcuts.js: `node test_shortcuts.js`
const assert = require('assert');
const { collectShortcuts, shortcutClash, firstDuplicateShortcut } = require('./renderer/shortcuts');

const wheels = [
  {
    id: 'w1',
    name: 'Trabajo',
    shortcut: 'Control+Shift+Space',
    items: [
      { id: 'a', type: 'app', name: 'Code', shortcut: 'Control+Alt+C' },
      { id: 'b', type: 'link', name: 'Jira' }, // sin atajo
      { id: 'f', type: 'folder', name: 'Mas', shortcut: 'Control+Alt+F', items: [{ id: 's', type: 'script', name: 'Bloquear', shortcut: 'Control+Alt+L' }] },
    ],
  },
  { id: 'w2', name: 'Juegos', shortcut: '', items: [{ id: 'g', type: 'app', name: 'Steam', shortcut: 'Control+Alt+S' }] },
  { id: 'w3', name: 'Sin items' },
];

// --- collectShortcuts: ruedas y elementos, tambien dentro de carpetas ---
const all = collectShortcuts(wheels);
assert.deepStrictEqual(
  all.map((s) => [s.accelerator, s.kind, s.ownerId]),
  [
    ['Control+Shift+Space', 'wheel', 'w1'],
    ['Control+Alt+C', 'item', 'a'],
    ['Control+Alt+L', 'item', 's'],
    ['Control+Alt+S', 'item', 'g'],
  ],
  'una carpeta no lanza nada: su atajo no cuenta; una rueda sin atajo tampoco'
);
assert.strictEqual(all[0].label, 'la rueda "Trabajo"');
assert.strictEqual(all[2].label, '"Bloquear" (rueda "Trabajo")', 'un elemento se nombra con su rueda');
assert.strictEqual(all[1].target, wheels[0].items[0], 'devuelve el propio objeto, para poder lanzarlo');
assert.deepStrictEqual(collectShortcuts([]), []);
assert.deepStrictEqual(collectShortcuts(undefined), []);

// --- shortcutClash: choques entre nuestros atajos ---
assert.strictEqual(shortcutClash(wheels, 'Control+Alt+C', 'g'), '"Code" (rueda "Trabajo")', 'lo usa otro elemento');
assert.strictEqual(shortcutClash(wheels, 'Control+Shift+Space', 'g'), 'la rueda "Trabajo"', 'lo usa una rueda');
assert.strictEqual(shortcutClash(wheels, 'Control+Alt+C', 'a'), null, 'el propio dueño no choca consigo mismo');
assert.strictEqual(shortcutClash(wheels, 'control+alt+c', 'g'), '"Code" (rueda "Trabajo")', 'sin distinguir mayusculas');
assert.strictEqual(shortcutClash(wheels, 'Control+Alt+Z', 'g'), null, 'libre');
// el atajo de una carpeta no esta registrado, asi que no choca
assert.strictEqual(shortcutClash(wheels, 'Control+Alt+F', 'g'), null);

// --- firstDuplicateShortcut ---
assert.strictEqual(firstDuplicateShortcut(wheels), null);
const repetidos = JSON.parse(JSON.stringify(wheels));
repetidos[1].items[0].shortcut = 'Control+Alt+C'; // Steam usa el de Code
assert.deepStrictEqual(firstDuplicateShortcut(repetidos), {
  accelerator: 'Control+Alt+C',
  a: '"Code" (rueda "Trabajo")',
  b: '"Steam" (rueda "Juegos")',
});
const conRueda = JSON.parse(JSON.stringify(wheels));
conRueda[1].shortcut = 'Control+Shift+Space'; // una rueda y otra rueda
assert.strictEqual(firstDuplicateShortcut(conRueda).b, 'la rueda "Juegos"');
const mezcla = JSON.parse(JSON.stringify(wheels));
mezcla[0].items[0].shortcut = 'control+shift+space'; // un elemento y una rueda, distinta capitalizacion
assert.ok(firstDuplicateShortcut(mezcla));

console.log('test_shortcuts: ok');
