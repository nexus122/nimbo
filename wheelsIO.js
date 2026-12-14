// Exportar una rueda a un archivo e importarla en otro Nimbo. Separado de
// main.js, y sin importar electron, para probarlo con node a secas
// (test_wheelsio.js).

const { migrateMacros } = require('./config');

const FORMAT = 'nimbo-wheels';
const VERSION = 1;
const MAX_DEPTH = 8; // carpetas dentro de carpetas: mas que esto es un archivo raro, no una rueda
const MAX_BYTES = 20 * 1024 * 1024; // los iconos van dentro como data-URL: pesa, pero no 20 MB

const TYPES = new Set(['app', 'link', 'folder', 'script', 'macro']);
// Solo estos campos pasan al importar. Un archivo es entrada de fuera: lo que
// no es de Nimbo no entra en el config, y el config se escribe tal cual.
const STRING_FIELDS = ['name', 'icon', 'customIcon', 'execPath', 'args', 'url', 'command'];

function cleanItems(items, depth, stats) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || !TYPES.has(raw.type)) {
      stats.skipped++;
      continue;
    }
    const item = { type: raw.type };
    for (const f of STRING_FIELDS) if (typeof raw[f] === 'string') item[f] = raw[f];
    if (typeof item.name !== 'string' || !item.name) item.name = 'Sin nombre';
    if (raw.type === 'app' && typeof raw.toggleClose === 'boolean') item.toggleClose = raw.toggleClose;
    if (raw.type === 'folder' || raw.type === 'macro') {
      if (depth >= MAX_DEPTH) {
        stats.skipped++;
        continue;
      }
      item.items = cleanItems(raw.items, depth + 1, stats);
    }
    out.push(item);
  }
  return out;
}

// El texto del archivo que se guarda al exportar una rueda.
function serializeWheel(wheel) {
  return JSON.stringify({ format: FORMAT, version: VERSION, wheels: [wheel] }, null, 2);
}

// Lee un archivo importado. Vale uno exportado por Nimbo y tambien un
// config.json entero (que tambien lleva `wheels`), asi sirve de via para
// recuperar ruedas de una copia. Devuelve { wheels, skipped } o { error }.
function parseWheelsFile(text) {
  if (Buffer.byteLength(String(text), 'utf8') > MAX_BYTES) return { error: 'El archivo es demasiado grande para ser una rueda.' };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'El archivo no es un JSON válido.' };
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.wheels) || data.wheels.length === 0) {
    return { error: 'Este archivo no contiene ninguna rueda de Nimbo.' };
  }
  if (data.format !== undefined && data.format !== FORMAT) return { error: 'Este archivo no es de Nimbo.' };
  if (typeof data.version === 'number' && data.version > VERSION) {
    return { error: 'Este archivo es de una versión de Nimbo más nueva. Actualiza Nimbo para importarlo.' };
  }

  const stats = { skipped: 0 };
  const wheels = [];
  for (const raw of data.wheels) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) {
      stats.skipped++;
      continue;
    }
    wheels.push({ name: typeof raw.name === 'string' && raw.name ? raw.name : 'Rueda importada', items: cleanItems(raw.items, 0, stats) });
  }
  if (wheels.length === 0) return { error: 'Este archivo no contiene ninguna rueda de Nimbo.' };
  // Un archivo de una version con macros llega igual de bien que un config viejo.
  migrateMacros(wheels);
  return { wheels, skipped: stats.skipped };
}

// Deja las ruedas listas para meterlas en las que ya hay: ids nuevos (los del
// archivo podrian chocar con los de este equipo, y los de otra instalacion no
// significan nada aqui), sin atajo (si lo traia, casi seguro choca con uno
// existente y la rueda se quedaria muda al guardar), y con un nombre que no
// repita uno existente. `scripts` es cuantos scripts de PowerShell traen: lo
// unico de un archivo ajeno que ejecuta codigo en el equipo.
function prepareImported(wheels, existingNames, newId) {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  let scripts = 0;
  const reId = (items) =>
    items.map((it) => {
      if (it.type === 'script') scripts++;
      return { ...it, id: newId(), ...(Array.isArray(it.items) ? { items: reId(it.items) } : {}) };
    });
  const prepared = wheels.map((w) => {
    let name = w.name;
    if (taken.has(name.toLowerCase())) name = `${name} (importada)`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${w.name} (importada ${n})`;
    taken.add(name.toLowerCase());
    return { id: newId(), name, shortcut: '', items: reId(w.items) };
  });
  return { wheels: prepared, scripts };
}

module.exports = { serializeWheel, parseWheelsFile, prepareImported, FORMAT, VERSION };
