// Que atajos de teclado hay en uso y a quien pertenecen: las ruedas (abren la
// rueda) y, desde que los elementos tambien pueden tener uno, programas,
// enlaces y scripts (los lanzan directamente, sin abrir la rueda). Vive fuera
// de main.js y settings.js, y sin DOM ni electron, porque lo necesitan los dos
// lados (main para registrarlos, ajustes para avisar de choques antes de
// guardar) y para probarlo con node a secas (test_shortcuts.js). settings.js lo
// carga con un <script> antes que a si mismo, asi que aqui son funciones
// globales.

// Los elementos que pueden llevar atajo: lo que se lanza. Una carpeta solo
// navega, y un atajo suyo no tendria nada que hacer.
const LAUNCHABLE = new Set(['app', 'link', 'script']);

// Todos los atajos asignados, ruedas y elementos (tambien los de dentro de
// carpetas). Cada uno: { accelerator, ownerId, kind: 'wheel' | 'item', label,
// target } donde `label` es como se le nombra al usuario en un aviso, y
// `target` el objeto rueda o elemento al que pertenece.
function collectShortcuts(wheels) {
  const out = [];
  const walk = (items, wheel) => {
    (items || []).forEach((it) => {
      if (LAUNCHABLE.has(it.type) && typeof it.shortcut === 'string' && it.shortcut) {
        out.push({ accelerator: it.shortcut, ownerId: it.id, kind: 'item', label: `"${it.name}" (rueda "${wheel.name}")`, target: it });
      }
      if (it.type === 'folder') walk(it.items, wheel);
    });
  };
  (wheels || []).forEach((w) => {
    if (typeof w.shortcut === 'string' && w.shortcut) {
      out.push({ accelerator: w.shortcut, ownerId: w.id, kind: 'wheel', label: `la rueda "${w.name}"`, target: w });
    }
    walk(w.items, w);
  });
  return out;
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Quien usa ya `accelerator` aparte del propio `ownerId`, o null si esta libre
// entre los nuestros. (Que lo tenga cogido otra aplicacion no se puede saber
// desde aqui: eso lo comprueba main intentando registrarlo.)
function shortcutClash(wheels, accelerator, ownerId) {
  const other = collectShortcuts(wheels).find((s) => s.ownerId !== ownerId && same(s.accelerator, accelerator));
  return other ? other.label : null;
}

// El primer atajo repetido entre todos los asignados: { accelerator, a, b }
// con los nombres de los dos, o null. Se mira al guardar: el segundo se
// quedaria mudo, porque Windows solo deja registrar un atajo una vez.
function firstDuplicateShortcut(wheels) {
  const seen = new Map();
  for (const s of collectShortcuts(wheels)) {
    const key = s.accelerator.toLowerCase();
    if (seen.has(key)) return { accelerator: s.accelerator, a: seen.get(key), b: s.label };
    seen.set(key, s.label);
  }
  return null;
}

if (typeof module !== 'undefined') module.exports = { collectShortcuts, shortcutClash, firstDuplicateShortcut, LAUNCHABLE };
