// Carga y guardado del config.json. Separado de main.js para poder probar
// esta logica con node a secas (main.js hace require('electron') al cargar,
// lo que revienta fuera de Electron).
const fs = require('fs');
const crypto = require('crypto');
const { launchCommand } = require('./renderer/treeMove');

function id() {
  return crypto.randomUUID();
}

function defaultConfig(legacyPinned = []) {
  return {
    wheels: [
      {
        id: id(),
        name: 'Principal',
        shortcut: 'Control+Shift+Space',
        items: legacyPinned.map((p) => ({
          id: id(),
          type: 'app',
          name: p.name,
          execPath: p.execPath,
          icon: p.icon,
          toggleClose: p.toggleClose !== false,
        })),
      },
    ],
  };
}

// Cuanto esperaba una macro entre un paso y el siguiente. Se conserva como
// Start-Sleep al convertirla: abrirlo todo de golpe amontona a Windows.
const MACRO_STEP_MS = 800;

// Las macros desaparecieron: un script hace lo mismo y mas (esperas,
// condiciones, cerrar programas), y tener las dos obligaba a explicar en que
// se diferenciaban. Cada macro guardada se convierte en un script con un
// Start-Process por paso y un Start-Sleep entre ellos, y conserva nombre e
// icono. Como solo ejecutaba app/link/script, lo demas que llevase dentro se
// descarta igual que lo descartaba la macro. Recorre tambien las carpetas.
// Devuelve true si cambio algo; modifica `items` en el sitio.
function convertMacros(items) {
  let changed = false;
  items.forEach((item, i) => {
    if (item.type === 'folder' && Array.isArray(item.items)) {
      if (convertMacros(item.items)) changed = true;
      return;
    }
    if (item.type !== 'macro') return;
    const steps = (Array.isArray(item.items) ? item.items : [])
      .filter((s) => s.type === 'app' || s.type === 'link' || s.type === 'script')
      .map(launchCommand);
    const title = `# ${String(item.name || 'Macro').replace(/[\r\n]+/g, ' ')} (antes era una macro)`;
    const command = [title, ...steps.flatMap((c, n) => (n === 0 ? [c] : [`Start-Sleep -Milliseconds ${MACRO_STEP_MS}`, c]))].join('\n');
    items[i] = {
      id: item.id,
      type: 'script',
      name: item.name,
      command,
      // Su rayo de macro se queda como icono propio: sin esto pasaria a ser
      // el pergamino de script y se notaria el cambio en la rueda.
      icon: item.icon || '⚡',
    };
    changed = true;
  });
  return changed;
}

function migrateMacros(wheels) {
  let changed = false;
  wheels.forEach((w) => {
    if (Array.isArray(w.items) && convertMacros(w.items)) changed = true;
  });
  return changed;
}

function loadConfig(configPath) {
  let raw;
  try {
    raw = fs.readFileSync(configPath, 'utf-8');
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // El fichero esta ahi pero no se deja leer ahora mismo: un antivirus
      // mirandolo, un bloqueo momentaneo, permisos. Devolvemos la config por
      // defecto SIN guardar nada, porque escribir aqui destruiria las ruedas
      // del usuario por un fallo que probablemente no se repita al arrancar
      // otra vez. Que la sesion salga vacia es molesto; perderlo todo, no.
      console.error(`[config] "${configPath}" existe pero no se pudo leer, se arranca en blanco sin tocarlo:`, err.message);
      // Marcado para que nadie escriba encima: lo que devolvemos son ruedas
      // vacias, y guardarlas se llevaria por delante las de verdad, que
      // siguen intactas en el fichero que no hemos podido leer.
      return { ...defaultConfig(), degraded: true };
    }
    // No existe: primera ejecucion. Crear la config por defecto es correcto.
    const config = defaultConfig();
    saveConfig(configPath, config);
    return config;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // Existe pero no se puede leer (p.ej. un cierre a media escritura lo dejo
    // truncado). NO lo machacamos: lo apartamos para que el usuario lo pueda
    // recuperar a mano, y arrancamos desde la config por defecto.
    const backupPath = configPath.replace(/\.json$/, '') + `.corrupto-${Date.now()}.json`;
    try {
      fs.renameSync(configPath, backupPath);
      console.error(`[config] "${configPath}" no se pudo leer, se ha movido a "${backupPath}":`, err.message);
    } catch (renameErr) {
      console.error(`[config] "${configPath}" no se pudo leer ni renombrar:`, renameErr.message);
    }
    const config = defaultConfig();
    saveConfig(configPath, config);
    return config;
  }

  if (!parsed || !Array.isArray(parsed.wheels)) {
    // Migracion desde el formato viejo (una lista plana "pinned") o config sin wheels.
    const legacyPinned = parsed && Array.isArray(parsed.pinned) ? parsed.pinned : [];
    const config = defaultConfig(legacyPinned);
    saveConfig(configPath, config);
    return config;
  }

  if (migrateMacros(parsed.wheels)) {
    // Una copia del fichero tal como estaba, por si la conversion no es lo
    // que alguien esperaba. Solo la primera vez: no se machaca con las
    // siguientes cargas, que ya no tienen macros que convertir.
    const backupPath = configPath.replace(/\.json$/, '') + '.antes-de-macros.json';
    try {
      if (!fs.existsSync(backupPath)) fs.writeFileSync(backupPath, raw);
    } catch (err) {
      console.error(`[config] no se pudo guardar la copia previa a convertir macros en "${backupPath}":`, err.message);
    }
    saveConfig(configPath, parsed);
  }
  return parsed;
}

function saveConfig(configPath, config) {
  // Escritura atomica: escribimos a un fichero temporal junto al destino y
  // lo renombramos encima. Un corte a media escritura deja el .tmp a medias
  // pero el config.json anterior sigue intacto (rename es atomico en el
  // mismo volumen).
  const tmpPath = `${configPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2));
  fs.renameSync(tmpPath, configPath);
}

module.exports = { loadConfig, saveConfig, migrateMacros };
