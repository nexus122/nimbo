// Check minimo de loadConfig/saveConfig: `node test_config.js`
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig, saveConfig, migrateMacros } = require('./config');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nimbo-config-test-'));

// --- fichero inexistente: primera ejecucion, config por defecto ---
const p1 = path.join(dir, 'no-existe.json');
const c1 = loadConfig(p1);
assert.ok(Array.isArray(c1.wheels) && c1.wheels.length === 1);
assert.strictEqual(c1.wheels[0].name, 'Principal');
assert.ok(fs.existsSync(p1), 'debe crear el fichero en la primera ejecucion');

// --- fichero valido: se devuelve tal cual, sin tocarlo ---
const p2 = path.join(dir, 'valido.json');
const valido = { wheels: [{ id: 'w1', name: 'Otra', shortcut: 'Alt+Space', items: [] }], theme: 'dark' };
fs.writeFileSync(p2, JSON.stringify(valido));
const c2 = loadConfig(p2);
assert.deepStrictEqual(c2, valido);

// --- fichero corrupto: NO se pierde, se renombra aparte ---
const p3 = path.join(dir, 'corrupto.json');
fs.writeFileSync(p3, '{ "wheels": [ esto no es JSON');
const before = fs.readdirSync(dir);
const c3 = loadConfig(p3);
assert.ok(Array.isArray(c3.wheels), 'debe arrancar con la config por defecto');
const after = fs.readdirSync(dir);
const nuevos = after.filter((f) => !before.includes(f));
assert.strictEqual(nuevos.length, 1, 'debe aparecer exactamente un fichero nuevo (el respaldo)');
assert.match(nuevos[0], /^corrupto\.corrupto-\d+\.json$/);
assert.strictEqual(
  fs.readFileSync(path.join(dir, nuevos[0]), 'utf-8'),
  '{ "wheels": [ esto no es JSON',
  'el contenido original debe seguir intacto en el respaldo'
);
assert.ok(fs.existsSync(p3), 'debe quedar una config por defecto nueva en la ruta original');

// --- ilegible pero existente: jamas escribir encima ---
// Un directorio en la ruta del config da EISDIR al leer, que es un error
// distinto de "no existe" y sirve para simular un bloqueo o unos permisos
// malos sin depender del antivirus de turno.
const p6 = path.join(dir, 'bloqueado.json');
fs.mkdirSync(p6);
const c6 = loadConfig(p6);
assert.ok(Array.isArray(c6.wheels), 'debe arrancar con la config por defecto');
assert.ok(fs.statSync(p6).isDirectory(), 'no debe haber tocado lo que ya habia en esa ruta');
assert.ok(!fs.existsSync(p6 + '.tmp'), 'no debe ni intentar escribir');
// La marca es lo que impide que la ventana de ajustes guarde encima estas
// ruedas vacias creyendo que son las del usuario (main.js, save-wheels-config).
assert.strictEqual(c6.degraded, true, 'la config ilegible debe venir marcada');
assert.ok(!loadConfig(path.join(dir, 'nueva.json')).degraded, 'una config normal no lleva marca');

// --- migracion desde el formato viejo (pinned -> wheels) ---
const p4 = path.join(dir, 'legacy.json');
fs.writeFileSync(
  p4,
  JSON.stringify({
    pinned: [{ name: 'Notepad', execPath: 'C:\\notepad.exe', icon: null, toggleClose: false }],
  })
);
const c4 = loadConfig(p4);
assert.strictEqual(c4.wheels.length, 1);
assert.strictEqual(c4.wheels[0].items.length, 1);
assert.strictEqual(c4.wheels[0].items[0].name, 'Notepad');
assert.strictEqual(c4.wheels[0].items[0].execPath, 'C:\\notepad.exe');
assert.strictEqual(c4.wheels[0].items[0].toggleClose, false);

// --- un campo extra (theme) sobrevive a un guardado ---
const p5 = path.join(dir, 'theme.json');
saveConfig(p5, { wheels: [], theme: 'dark' });
const guardado = { ...loadConfig(p5), wheels: [{ id: 'w2', name: 'X', shortcut: '', items: [] }] };
saveConfig(p5, guardado);
const c5 = loadConfig(p5);
assert.strictEqual(c5.theme, 'dark');
assert.strictEqual(c5.wheels[0].name, 'X');

// --- las macros se convierten en scripts, tambien dentro de carpetas ---
const p7 = path.join(dir, 'macros.json');
const antes = {
  wheels: [
    {
      id: 'w1',
      name: 'R',
      shortcut: '',
      items: [
        {
          id: 'm1',
          type: 'macro',
          name: 'Modo trabajo',
          items: [
            { id: 'a', type: 'app', name: 'Code', execPath: 'C:\\Apps\\code.exe', args: '--nueva' },
            { id: 'b', type: 'link', name: 'Jira', url: 'https://jira.example.com' },
            { id: 'c', type: 'script', name: 'S', command: 'Start-Sleep 1\nGet-Date' },
            { id: 'd', type: 'folder', name: 'no se ejecuta', items: [] },
          ],
        },
        { id: 'f1', type: 'folder', name: 'Carpeta', items: [{ id: 'm2', type: 'macro', name: 'Vacia', icon: '🚀', items: [] }] },
        { id: 'k', type: 'app', name: 'Intacto', execPath: 'C:\\k.exe' },
      ],
    },
  ],
  theme: 'dark',
};
fs.writeFileSync(p7, JSON.stringify(antes));
const c7 = loadConfig(p7);
const [m1, f1, k] = c7.wheels[0].items;
assert.strictEqual(m1.type, 'script');
assert.strictEqual(m1.id, 'm1', 'conserva el id');
assert.strictEqual(m1.name, 'Modo trabajo');
assert.strictEqual(m1.icon, '⚡', 'conserva el rayo como icono propio');
assert.strictEqual(m1.items, undefined, 'ya no anida');
assert.strictEqual(
  m1.command,
  [
    '# Modo trabajo (antes era una macro)',
    "Start-Process -FilePath 'C:\\Apps\\code.exe' -ArgumentList '--nueva'",
    'Start-Sleep -Milliseconds 800',
    "Start-Process 'https://jira.example.com'",
    'Start-Sleep -Milliseconds 800',
    'Start-Sleep 1\nGet-Date',
  ].join('\n'),
  'un paso por linea, con la espera entre ellos y sin la carpeta anidada'
);
assert.strictEqual(f1.type, 'folder', 'las carpetas siguen siendo carpetas');
assert.strictEqual(f1.items[0].type, 'script', 'convierte las macros de dentro de carpetas');
assert.strictEqual(f1.items[0].icon, '🚀', 'respeta el icono que ya tuviera');
assert.strictEqual(f1.items[0].command, '# Vacia (antes era una macro)', 'una macro vacia queda en un script que no hace nada');
assert.deepStrictEqual(k, antes.wheels[0].items[2], 'lo que no es macro no se toca');
assert.strictEqual(c7.theme, 'dark', 'el resto del config sobrevive');
// quedo guardado, con copia del original
assert.strictEqual(JSON.parse(fs.readFileSync(p7, 'utf-8')).wheels[0].items[0].type, 'script');
const copia = path.join(dir, 'macros.antes-de-macros.json');
assert.deepStrictEqual(JSON.parse(fs.readFileSync(copia, 'utf-8')), antes, 'copia del original');
// una segunda carga no cambia nada ni pisa la copia
const mtime = fs.statSync(copia).mtimeMs;
assert.deepStrictEqual(loadConfig(p7), c7);
assert.strictEqual(fs.statSync(copia).mtimeMs, mtime);
// migrateMacros sola: sin macros devuelve false
assert.strictEqual(migrateMacros([{ items: [{ type: 'app' }] }, {}]), false);

// --- escritura atomica: no debe quedar ningun .tmp suelto ---
assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.tmp')), 'no deben quedar ficheros .tmp');

fs.rmSync(dir, { recursive: true, force: true });
console.log('ok: config (carga, corrupcion, migracion, guardado)');
