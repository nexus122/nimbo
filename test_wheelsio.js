// Check de wheelsIO: `node test_wheelsio.js`
const assert = require('assert');
const { serializeWheel, parseWheelsFile, prepareImported, FORMAT } = require('./wheelsIO');

const wheel = {
  id: 'w1',
  name: 'Trabajo',
  shortcut: 'Alt+Space',
  items: [
    { id: 'a', type: 'app', name: 'Code', execPath: 'C:\\code.exe', args: '--x', icon: 'data:image/png;base64,AA', customIcon: '🎮', toggleClose: false },
    { id: 'l', type: 'link', name: 'Jira', url: 'https://jira.example.com' },
    { id: 's', type: 'script', name: 'Bloquear', command: 'rundll32.exe user32.dll,LockWorkStation' },
    { id: 'f', type: 'folder', name: 'Mas', items: [{ id: 's2', type: 'script', name: 'Otro', command: 'Get-Date' }] },
  ],
};

// --- ida y vuelta ---
const text = serializeWheel(wheel);
assert.strictEqual(JSON.parse(text).format, FORMAT);
let r = parseWheelsFile(text);
assert.strictEqual(r.error, undefined);
assert.strictEqual(r.wheels.length, 1);
assert.strictEqual(r.wheels[0].name, 'Trabajo');
assert.strictEqual(r.wheels[0].shortcut, undefined, 'el atajo no viaja: lo decide quien importa');
const [a, l, s, f] = r.wheels[0].items;
assert.deepStrictEqual(a, { type: 'app', name: 'Code', execPath: 'C:\\code.exe', args: '--x', icon: 'data:image/png;base64,AA', customIcon: '🎮', toggleClose: false });
assert.strictEqual(l.url, 'https://jira.example.com');
assert.strictEqual(f.items[0].command, 'Get-Date');
assert.strictEqual(a.id, undefined, 'los ids viejos no pasan');

// --- un config.json entero tambien vale ---
r = parseWheelsFile(JSON.stringify({ wheels: [wheel, { ...wheel, name: 'Otra' }], theme: 'dark', wheelSize: 480 }));
assert.strictEqual(r.wheels.length, 2);
assert.strictEqual(r.wheels[1].name, 'Otra');
assert.strictEqual(r.wheels[0].theme, undefined);

// --- las macros de un archivo viejo se convierten ---
r = parseWheelsFile(JSON.stringify({ wheels: [{ name: 'V', items: [{ type: 'macro', name: 'M', items: [{ type: 'link', name: 'x', url: 'https://a.com' }] }] }] }));
assert.strictEqual(r.wheels[0].items[0].type, 'script');
assert.match(r.wheels[0].items[0].command, /Start-Process 'https:\/\/a\.com'/);

// --- entrada de fuera: lo raro se descarta, no se cuela ---
r = parseWheelsFile(
  JSON.stringify({
    wheels: [
      {
        name: 'X',
        evil: 'no',
        items: [
          { type: 'app', name: 'ok', execPath: 'C:\\a.exe', __proto__: { x: 1 }, extra: 'no', toggleClose: 'si' },
          { type: 'virus', name: 'v' },
          'basura',
          null,
          { type: 'link', url: 5, name: 7 },
        ],
      },
    ],
  })
);
assert.strictEqual(r.skipped, 3, 'tipo desconocido, string y null');
assert.deepStrictEqual(r.wheels[0].items[0], { type: 'app', name: 'ok', execPath: 'C:\\a.exe' });
assert.deepStrictEqual(r.wheels[0].items[1], { type: 'link', name: 'Sin nombre' }, 'campos de tipo equivocado se ignoran');
assert.strictEqual(r.wheels[0].evil, undefined);

// carpetas demasiado hondas se cortan en vez de recursar sin fin
let hondo = { type: 'app', name: 'fondo', execPath: 'x' };
for (let i = 0; i < 20; i++) hondo = { type: 'folder', name: `f${i}`, items: [hondo] };
r = parseWheelsFile(JSON.stringify({ wheels: [{ name: 'H', items: [hondo] }] }));
assert.ok(r.skipped >= 1);

// --- errores legibles ---
for (const [entrada, esperado] of [
  ['esto no es json', /JSON/],
  ['{}', /ninguna rueda/],
  ['{"wheels": []}', /ninguna rueda/],
  ['{"wheels": "x"}', /ninguna rueda/],
  ['null', /ninguna rueda/],
  ['{"format":"otra-cosa","wheels":[{"items":[]}]}', /no es de Nimbo/],
  ['{"format":"nimbo-wheels","version":99,"wheels":[{"items":[]}]}', /más nueva/],
  ['{"wheels":[5,"x"]}', /ninguna rueda/],
]) {
  const e = parseWheelsFile(entrada);
  assert.match(e.error || '', esperado, entrada);
}

// --- prepareImported ---
let n = 0;
const newId = () => `id${++n}`;
const imp = parseWheelsFile(text).wheels;
let p = prepareImported(imp, ['Principal'], newId);
assert.strictEqual(p.wheels[0].name, 'Trabajo');
assert.strictEqual(p.wheels[0].shortcut, '', 'sin atajo');
assert.match(p.wheels[0].id, /^id\d+$/);
assert.strictEqual(p.scripts, 2, 'cuenta los scripts, tambien los de dentro de carpetas');
const ids = [];
(function walk(items) { items.forEach((i) => { ids.push(i.id); if (i.items) walk(i.items); }); })(p.wheels[0].items);
assert.strictEqual(new Set(ids).size, ids.length, 'ids unicos');
assert.ok(ids.every((i) => /^id\d+$/.test(i)), 'todos nuevos');
// no repite nombre, sin distinguir mayusculas
p = prepareImported(imp, ['trabajo'], newId);
assert.strictEqual(p.wheels[0].name, 'Trabajo (importada)');
p = prepareImported(imp, ['Trabajo', 'Trabajo (importada)'], newId);
assert.strictEqual(p.wheels[0].name, 'Trabajo (importada 2)');
// dos ruedas del mismo nombre en el mismo archivo tampoco chocan entre si
p = prepareImported([{ name: 'A', items: [] }, { name: 'A', items: [] }], [], newId);
assert.deepStrictEqual(p.wheels.map((w) => w.name), ['A', 'A (importada)']);
assert.strictEqual(prepareImported([{ name: 'A', items: [{ type: 'app', name: 'x' }] }], [], newId).scripts, 0);

console.log('test_wheelsio: ok');
