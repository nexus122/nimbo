// Check de renderer/search.js: `node test_search.js`
const assert = require('assert');
const { normalize, flattenItems, scoreText, searchItems, stackFor } = require('./renderer/search');

// --- normalize ---
assert.strictEqual(normalize('Cámara ÑANDÚ'), 'camara nandu');
assert.strictEqual(normalize(undefined), '');

// --- flattenItems: todo el arbol, con el camino de carpetas ---
const tree = [
  { type: 'app', name: 'Visual Studio Code' },
  {
    type: 'folder',
    name: 'Juegos',
    items: [
      { type: 'app', name: 'Steam' },
      { type: 'folder', name: 'Emuladores', items: [{ type: 'app', name: 'Dolphin' }] },
    ],
  },
  { type: 'link', name: 'Jira', url: 'https://empresa.atlassian.net/jira' },
  { type: 'script', name: 'Bloquear equipo', command: 'x' },
  { type: 'app', name: '' }, // sin nombre: no se puede buscar
  { type: 'app', name: 'Discord' },
  { type: 'app', name: 'Cámara' },
  { type: 'app', name: 'Code Review' },
];
const flat = flattenItems(tree);
assert.deepStrictEqual(
  flat.map((e) => `${e.parents.map((p) => p.name).join('/')}|${e.item.name}`),
  ['|Visual Studio Code', '|Juegos', 'Juegos|Steam', 'Juegos|Emuladores', 'Juegos/Emuladores|Dolphin', '|Jira', '|Bloquear equipo', '|Discord', '|Cámara', '|Code Review']
);
assert.deepStrictEqual(flattenItems(undefined), []);
assert.deepStrictEqual(flattenItems([null, { type: 'folder', name: 'F' }]).map((e) => e.item.name), ['F'], 'carpeta sin items y entradas rotas');

// --- scoreText: lo que coincide mas arriba puntua mas ---
assert.strictEqual(scoreText('Code', 'code'), 100);
assert.strictEqual(scoreText('Code Review', 'code'), 90, 'empieza por');
assert.strictEqual(scoreText('Visual Studio Code', 'code'), 70, 'empieza una palabra');
assert.strictEqual(scoreText('Visual Studio Code', 'vsc'), 65, 'iniciales');
assert.strictEqual(scoreText('Discord', 'cor'), 50, 'dentro de una palabra');
assert.strictEqual(scoreText('Discord', 'xyz'), 0);
assert.strictEqual(scoreText('Cámara', 'camara'), 100, 'sin tildes');
assert.strictEqual(scoreText('', 'a'), 0);
assert.strictEqual(scoreText('a', ''), 0);
assert.strictEqual(scoreText('Visual Studio Code', 'v'), 90, 'una sola letra = empieza por (las iniciales piden dos)');
assert.strictEqual(scoreText('Alpha Beta', 'b'), 70);

// --- searchItems ---
const names = (q, limit) => searchItems(tree, q, limit).map((r) => r.item.name);
assert.deepStrictEqual(searchItems(tree, ''), []);
assert.deepStrictEqual(searchItems(tree, '   '), []);
assert.deepStrictEqual(names('code'), ['Code Review', 'Visual Studio Code'], 'empieza por > empieza una palabra');
assert.deepStrictEqual(names('vsc'), ['Visual Studio Code']);
assert.deepStrictEqual(names('camara'), ['Cámara'], 'sin tildes');
assert.deepStrictEqual(names('CAMARA'), ['Cámara'], 'sin mayusculas');
assert.deepStrictEqual(names('zzz'), []);
// llega a lo que esta dentro de carpetas, con su camino
const dolphin = searchItems(tree, 'dol')[0];
assert.strictEqual(dolphin.item.name, 'Dolphin');
assert.deepStrictEqual(dolphin.parents.map((p) => p.name), ['Juegos', 'Emuladores']);
// por carpeta: "juegos" lista la carpeta y lo que lleva dentro
assert.deepStrictEqual(names('juegos'), ['Juegos', 'Steam', 'Emuladores', 'Dolphin'], 'la carpeta (nombre) primero, luego lo de dentro por la carpeta');
// por URL en un enlace, y puntua menos que un nombre
assert.deepStrictEqual(names('atlassian'), ['Jira']);
// varias palabras: todas tienen que coincidir con algo
assert.deepStrictEqual(names('juegos steam'), ['Steam']);
assert.deepStrictEqual(names('steam zzz'), []);
assert.deepStrictEqual(names('bloq eq'), ['Bloquear equipo']);
// el limite
assert.strictEqual(searchItems(tree, 'e', 3).length, 3);
// desempate: a igual puntuacion, antes el menos profundo y luego el orden de la rueda
const empate = searchItems([{ type: 'folder', name: 'A', items: [{ type: 'app', name: 'Zeta uno' }] }, { type: 'app', name: 'Zeta dos' }], 'zeta');
assert.deepStrictEqual(empate.map((r) => r.item.name), ['Zeta dos', 'Zeta uno']);
// las busquedas no modifican el arbol
assert.strictEqual(tree.length, 8);

// --- stackFor: reconstruir la pila al abrir una carpeta desde un resultado ---
const emu = searchItems(tree, 'emuladores')[0];
const pila = stackFor(tree, emu);
assert.strictEqual(pila.length, 3, 'raiz + Juegos + Emuladores');
assert.strictEqual(pila[0], tree);
assert.strictEqual(pila[1], tree[1].items);
assert.strictEqual(pila[2], tree[1].items[1].items);
assert.deepStrictEqual(stackFor(tree, searchItems(tree, 'juegos')[0]), [tree, tree[1].items], 'carpeta de primer nivel');

console.log('test_search: ok');
