const { app, BrowserWindow, globalShortcut, screen, ipcMain, shell, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { execFileSync, spawn } = require('child_process');
const { scanApps, appFromPath } = require('./appScanner');
const { findRunningProcesses, closeProcesses, parseWindowsArgs } = require('./processUtils');
const configFile = require('./config');
const { fetchIconAsDataUrl } = require('./iconFetch');
const { fetchFavicon } = require('./faviconFetch');
const { serializeWheel, parseWheelsFile, prepareImported } = require('./wheelsIO');
const { checkForUpdate } = require('./updateCheck');
const { collectShortcuts } = require('./renderer/shortcuts');
const { powershellArgs, powershellArgsUtf8, looksDestructive, runPowerShell, POWERSHELL } = require('./scriptRunner');

// Evita un crash nativo conocido de Electron en Windows 10/11: la feature
// "Native Window Occlusion" choca con ventanas transparentes + always-on-top.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Dos instancias no pueden convivir: los atajos globales los coge la primera,
// asi que la segunda arranca con la rueda muda y dos iconos en la bandeja, sin
// ninguna pista de por que. La segunda se retira y le pide a la primera que
// abra los ajustes, que es lo unico util que podia querer quien la lanzo.
// Ojo en desarrollo: `npm start` con la version instalada abierta se cierra
// solo, y es correcto — comparten config y atajos.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();
else app.on('second-instance', () => createSettingsWindow());

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');
// Tamano al que esta dibujado el CSS de la rueda. No se toca: para agrandarla
// se escala el diseno entero (ver --wheel-scale en radial.js), en vez de
// recalcular radios, iconos y etiquetas por separado, que es donde se
// desincronizan las cosas.
const DESIGN_SIZE = 480;
const WHEEL_SIZES = [380, 480, 620, 780];
const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');
// La bandeja tiene su propio PNG transparente: el icono de aplicacion lleva
// fondo solido y a 16 px se leeria como un cuadrado, no como la marca.
const TRAY_ICON = nativeImage
  .createFromPath(path.join(__dirname, 'assets', 'tray.png'))
  .resize({ width: 16, height: 16 });

let radialWindow = null;
let settingsWindow = null;
let tray = null;
let activeWheelId = null;

// La logica de lectura/escritura vive en config.js (recibe la ruta como
// parametro) para poder probarla con node a secas, fuera de Electron.
function loadConfig() {
  return configFile.loadConfig(CONFIG_PATH);
}

function saveConfig(config) {
  configFile.saveConfig(CONFIG_PATH, config);
}

// Ocultar la rueda pasa por aqui SIEMPRE. Cualquier cosa que la cierre
// (perder el foco, lanzar una app, abrir ajustes) puede llegar cuando la
// ventana ya esta destruida, y llamar a .hide() sobre una ventana destruida
// lanza excepcion. Una sola guarda aqui cubre a todos los que la ocultan.
function hideRadial() {
  if (radialWindow && !radialWindow.isDestroyed()) radialWindow.hide();
}

function wheelSize() {
  const saved = loadConfig().wheelSize;
  return WHEEL_SIZES.includes(saved) ? saved : DESIGN_SIZE;
}

// Devuelve tamano y posicion a la vez porque uno depende del otro: la rueda no
// puede ser mas grande que la pantalla donde va a salir, asi que si no cabe se
// recorta antes de centrarla.
function getPlacement() {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const size = Math.min(wheelSize(), width, height);
  return {
    size,
    x: Math.round(x + width / 2 - size / 2),
    y: Math.round(y + height / 2 - size / 2),
  };
}

function createRadialWindow() {
  const pos = getPlacement();
  radialWindow = new BrowserWindow({
    width: pos.size,
    height: pos.size,
    x: pos.x,
    y: pos.y,
    icon: ICON_PATH,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });
  radialWindow.setAlwaysOnTop(true, 'floating');
  radialWindow.loadFile(path.join(__dirname, 'renderer', 'radial.html'));
  radialWindow.once('ready-to-show', () => {
    radialWindow.show();
    radialWindow.focus();
  });
  radialWindow.on('blur', hideRadial);
}

function toggleWheel(wheelId) {
  const alreadyShowingThis =
    radialWindow && !radialWindow.isDestroyed() && radialWindow.isVisible() && activeWheelId === wheelId;

  if (alreadyShowingThis) {
    radialWindow.hide();
    return;
  }

  activeWheelId = wheelId;

  if (!radialWindow || radialWindow.isDestroyed()) {
    createRadialWindow();
  } else {
    // El tamano puede haber cambiado en ajustes desde la ultima vez, y la
    // ventana ya existente conserva el de entonces.
    const pos = getPlacement();
    radialWindow.setBounds({ x: pos.x, y: pos.y, width: pos.size, height: pos.size });
    radialWindow.webContents.reload();
    radialWindow.show();
    radialWindow.focus();
  }
}

// Registra todos los atajos del config: el de cada rueda (abre la rueda) y el
// de cada elemento que lo tenga (lo lanza directamente, sin abrir la rueda).
// Devuelve la lista de los que no se han podido registrar, para que la
// ventana de ajustes pueda avisar al usuario en vez de fallar en silencio.
// `what` es como se nombra al dueno del atajo en el aviso.
function registerShortcuts() {
  globalShortcut.unregisterAll();
  const failed = [];
  collectShortcuts(loadConfig().wheels).forEach(({ accelerator, kind, label, target }) => {
    const run = kind === 'wheel' ? () => toggleWheel(target.id) : () => launchItem(target);
    let ok = false;
    try {
      ok = globalShortcut.register(accelerator, run);
    } catch {
      ok = false; // acelerador con sintaxis que Electron no acepta
    }
    if (!ok) {
      console.error(`[shortcuts] no se pudo registrar "${accelerator}" para ${label}`);
      failed.push({ what: label, shortcut: accelerator });
    }
  });
  return failed;
}

// Lo que hace un elemento al activarlo con su atajo: lo mismo que al elegirlo
// en la rueda, que es de donde salen estas tres funciones.
function launchItem(item) {
  if (item.type === 'script') return runScript(item.command);
  if (item.type === 'link') return openLink(item.url);
  return launchApp(item.execPath, item.toggleClose !== false, item.args);
}

// Lo que el renderer nos ha dicho la ultima vez sobre si el arbol tiene
// cambios sin guardar. Se pregunta al cerrar: el arbol solo se persiste al
// pulsar Guardar, y un aspa por error se llevaba por delante todo el rato.
let settingsDirty = false;
ipcMain.on('settings-dirty', (_evt, dirty) => {
  settingsDirty = dirty;
});

// Los avisos van por globo de la bandeja: en la app instalada no hay consola
// donde leer un console.error, asi que un fallo se vivia como que Nimbo
// simplemente no hacia nada.
function notify(title, content) {
  updateBalloonShown = false; // quien quiera marcarlo como aviso de version lo hace despues
  console.error(`[${title}] ${content}`);
  if (tray && !tray.isDestroyed()) tray.displayBalloon({ icon: ICON_PATH, title, content });
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsDirty = false;
  settingsWindow = new BrowserWindow({
    width: 820,
    height: 680,
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });
  settingsWindow.loadFile(path.join(__dirname, 'renderer', 'settings.html'));

  // El dialogo lo pone el proceso principal, no un confirm() del renderer:
  // Chromium ignora los dialogos lanzados desde beforeunload, asi que alli la
  // pregunta no llegaria a verse y la respuesta seria siempre "no".
  settingsWindow.on('close', (e) => {
    if (!settingsDirty) return;
    const choice = dialog.showMessageBoxSync(settingsWindow, {
      type: 'warning',
      buttons: ['Cerrar sin guardar', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      title: 'Nimbo',
      message: 'Hay cambios sin guardar.',
      detail: 'Si cierras ahora se pierden los cambios en las ruedas.',
    });
    if (choice === 1) e.preventDefault();
    else settingsDirty = false;
  });
}

const AUTOSTART_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const AUTOSTART_REG_VALUE = 'Nimbo';

function getAutostart() {
  if (app.isPackaged) {
    return app.getLoginItemSettings().openAtLogin;
  }
  // En desarrollo escribimos la entrada del registro a mano (ver applyAutostart).
  try {
    execFileSync('reg', ['query', AUTOSTART_REG_KEY, '/v', AUTOSTART_REG_VALUE], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function applyAutostart(enabled) {
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: enabled });
    return;
  }

  // En desarrollo ("electron ."), electron.exe no sabe que carpeta cargar por
  // si solo: hay que pasarle la ruta del proyecto como argumento. Escribimos
  // la entrada del registro nosotros mismos (en vez de usar
  // app.setLoginItemSettings con path/args personalizados) porque esa API no
  // pone comillas alrededor de rutas con espacios, lo que rompe el arranque
  // en cualquier cuenta de Windows cuyo nombre de usuario tenga un espacio.
  if (enabled) {
    const command = `"${process.execPath}" "${app.getAppPath()}"`;
    execFileSync('reg', ['add', AUTOSTART_REG_KEY, '/v', AUTOSTART_REG_VALUE, '/t', 'REG_SZ', '/d', command, '/f']);
  } else {
    try {
      execFileSync('reg', ['delete', AUTOSTART_REG_KEY, '/v', AUTOSTART_REG_VALUE, '/f']);
    } catch {
      // no existia, nada que borrar
    }
  }
}

// Ajustes sueltos del config (distintos de las ruedas). Con el config
// degradado (ilegible en este arranque) no se escribe nada: lo que devuelve
// loadConfig entonces son ruedas vacias, y guardarlas encima borraria las de
// verdad, que siguen intactas en el fichero. Perder un ajuste es poca cosa.
function saveSetting(key, value) {
  const config = loadConfig();
  if (config.degraded) return;
  saveConfig({ ...config, [key]: value });
}

// --- Aviso de version nueva (ver updateCheck.js) ---
// Solo avisa y abre la pagina de la release: no descarga ni instala nada.
// Se pregunta a GitHub al arrancar y una vez al dia, y se puede apagar desde el
// menu de la bandeja (por defecto encendido). En desarrollo (`npm start`) no se
// comprueba: la version de package.json no es la de ninguna release.
const UPDATE_CHECK_DELAY_MS = 20 * 1000; // que no compita con el arranque
const UPDATE_CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
let updateInfo = null; // { version, url } si hay una mas nueva
let updateBalloonShown = false; // el ultimo globo era el de la actualizacion

const updatesEnabled = () => loadConfig().checkUpdates !== false;

// `manual`: lo ha pedido el usuario desde la bandeja. Entonces siempre se
// contesta, pase lo que pase (esta al dia, hay version, o por que no se pudo
// comprobar), aunque el aviso automatico este apagado o la version ya se
// hubiera avisado: un boton que a veces no responde nada es peor que no tenerlo.
// Sin el, un aviso que no llega es indistinguible de uno que no tiene nada que
// avisar, y no hay consola donde mirar en la app instalada.
async function runUpdateCheck({ manual = false } = {}) {
  if (!manual && !updatesEnabled()) return;
  const res = await checkForUpdate(app.getVersion());
  if (!res.ok) {
    console.error(`[update] ${res.reason}`);
    if (manual) notify('Nimbo: no se pudo comprobar', res.reason);
    return;
  }
  if (!res.available) {
    if (manual) notify('Nimbo está al día', `Tienes la ${app.getVersion()}, que es la última.`);
    return;
  }
  updateInfo = { version: res.version, url: res.url };
  buildTrayMenu();
  // Un globo por version: si no lo hacemos asi, avisaria cada vez que se abre
  // Nimbo hasta que se actualice, y eso es ruido, no un aviso.
  if (manual || loadConfig().lastNotifiedVersion !== res.version) {
    notify(`Nimbo ${res.version} disponible`, `Tienes la ${app.getVersion()}. Haz clic aquí para ver qué trae y descargarla.`);
    updateBalloonShown = true; // despues de notify(), que lo apaga
    saveSetting('lastNotifiedVersion', res.version);
  }
}

function buildTrayMenu() {
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Configurar...', click: createSettingsWindow },
      ...(updateInfo
        ? [{ label: `⬆ Nueva versión ${updateInfo.version}: descargar`, click: () => shell.openExternal(updateInfo.url) }]
        : []),
      {
        label: 'Iniciar con Windows',
        type: 'checkbox',
        checked: getAutostart(),
        click: (menuItem) => applyAutostart(menuItem.checked),
      },
      { label: 'Buscar actualizaciones ahora', click: () => runUpdateCheck({ manual: true }) },
      {
        label: 'Avisar de versiones nuevas',
        type: 'checkbox',
        checked: updatesEnabled(),
        click: (menuItem) => {
          saveSetting('checkUpdates', menuItem.checked);
          if (menuItem.checked) runUpdateCheck();
          else {
            updateInfo = null;
            buildTrayMenu();
          }
        },
      },
      { type: 'separator' },
      // La version que corre, a la vista: cuando un aviso no llega, lo primero
      // que hace falta saber es si de verdad estas en la version que crees.
      { label: `Nimbo ${app.getVersion()}`, enabled: false },
      { label: 'Salir', click: () => app.quit() },
    ])
  );
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return; // esta instancia ya se esta cerrando
  const failed = registerShortcuts();

  tray = new Tray(TRAY_ICON);
  tray.setToolTip(`Nimbo ${app.getVersion()}`);
  buildTrayMenu();
  // Clic en el globo de "version nueva" abre la release. Los demas globos (un
  // script que falla, un atajo ocupado) no abren nada.
  tray.on('balloon-click', () => {
    if (updateBalloonShown && updateInfo) shell.openExternal(updateInfo.url);
  });

  if (app.isPackaged) {
    setTimeout(runUpdateCheck, UPDATE_CHECK_DELAY_MS);
    setInterval(runUpdateCheck, UPDATE_CHECK_EVERY_MS);
  }

  // En la app instalada no hay consola donde leer el error de registerShortcuts:
  // sin este globo, un atajo que tiene cogido otro programa se vive como que
  // Nimbo simplemente no hace nada al arrancar.
  if (failed.length > 0) {
    notify(
      'Nimbo: atajo no disponible',
      failed.map((f) => `${f.shortcut} — ${f.what}`).join('\n') +
        '\nLo tiene cogido otro programa. Cambia el atajo en Configurar...'
    );
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', (e) => {
  e.preventDefault(); // seguir vivo en la bandeja del sistema
});

ipcMain.handle('get-active-wheel', () => {
  const config = loadConfig();
  return config.wheels.find((w) => w.id === activeWheelId) || config.wheels[0] || null;
});

ipcMain.handle('get-wheels-config', () => {
  const config = loadConfig();
  return { wheels: config.wheels, degraded: !!config.degraded };
});

ipcMain.handle('save-wheels-config', (_evt, wheels) => {
  const current = loadConfig();
  // Si el config no se ha podido leer en este arranque, lo que se ha estado
  // editando son las ruedas vacias por defecto: guardarlas machacaria las de
  // verdad, que siguen enteras en disco. No se guarda y se dice por que.
  if (current.degraded) {
    return {
      error:
        'No se guarda: config.json no se ha podido leer en este arranque y guardarlo ahora borraría tus ruedas. Cierra Nimbo y vuelve a abrirlo.',
      failed: [],
    };
  }
  // Conservamos el resto del config (el tema, y lo que venga despues): antes
  // esto escribia { wheels } a secas y se llevaba por delante lo demas.
  saveConfig({ ...current, wheels });
  return { failed: registerShortcuts() };
});

ipcMain.handle('get-theme', () => loadConfig().theme || 'auto');

ipcMain.handle('get-wheel-size', () => wheelSize());

ipcMain.handle('set-wheel-size', (_evt, size) => {
  saveConfig({ ...loadConfig(), wheelSize: size });
  return wheelSize();
});

ipcMain.handle('set-theme', (_evt, theme) => {
  saveConfig({ ...loadConfig(), theme });
  // La rueda no necesita aviso: se recarga cada vez que se abre.
  return theme;
});

// Windows no ofrece ninguna forma de listar los atajos globales que ya estan
// cogidos: lo unico que se puede hacer es intentar registrar uno y ver si
// entra. Eso es lo que hacemos aqui, y lo deshacemos acto seguido.
// Soltamos antes los nuestros porque si no, un atajo que sigue en el config
// guardado (aunque el usuario lo acabe de cambiar en la ventana de ajustes)
// se reportaria como ocupado por culpa de nosotros mismos.
ipcMain.handle('check-shortcut', (_evt, accelerator) => {
  globalShortcut.unregisterAll();
  let free = false;
  try {
    free = globalShortcut.register(accelerator, () => {});
    if (free) globalShortcut.unregister(accelerator);
  } catch {
    free = false; // acelerador invalido
  }
  registerShortcuts();
  return free;
});

ipcMain.handle('scan-apps', () => scanApps());

// Las tres formas de anadir un programa sin escanear nada: elegirlo en el
// dialogo de archivos, soltarlo sobre la ventana, o pegar su ruta. Las tres
// acaban en appFromPath(), que es quien valida.
ipcMain.handle('pick-app-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Elegir programa',
    properties: ['openFile'],
    filters: [
      { name: 'Programas y accesos directos', extensions: ['exe', 'lnk'] },
      { name: 'Todos los archivos', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return appFromPath(result.filePaths[0]);
});

ipcMain.handle('app-from-path', (_evt, filePath) => appFromPath(filePath));

// De una lista de rutas devuelve las que ya no existen. Un programa
// desinstalado se quedaba mudo en la rueda sin decir por que; asi los ajustes
// pueden marcarlo. Va en bloque para no hacer un ida y vuelta por item.
ipcMain.handle('missing-paths', (_evt, paths) => paths.filter((p) => !fs.existsSync(p)));

ipcMain.handle('get-autostart', () => getAutostart());
ipcMain.handle('set-autostart', (_evt, enabled) => {
  applyAutostart(enabled);
  return getAutostart();
});

const ICON_MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

ipcMain.handle('pick-icon-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Elegir icono',
    properties: ['openFile'],
    filters: [{ name: 'Imagenes', extensions: Object.keys(ICON_MIME_BY_EXT) }],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const mime = ICON_MIME_BY_EXT[ext] || 'application/octet-stream';
  const buffer = fs.readFileSync(filePath);
  return `data:${mime};base64,${buffer.toString('base64')}`;
});

// La descarga se hace aqui y no en el renderer: tiene red sin las
// restricciones de una pagina y el icono se guarda como data-URL, igual que
// uno elegido desde disco (ver iconFetch.js).
ipcMain.handle('fetch-icon-url', (_evt, url) => fetchIconAsDataUrl(String(url)));
ipcMain.handle('fetch-favicon', (_evt, url) => fetchFavicon(String(url)));

// Exportar e importar ruedas. El archivo lo elige/crea el usuario con el
// dialogo del sistema; lo que entra se limpia y se vuelve a identificar en
// wheelsIO.js antes de tocar nada, porque un archivo es entrada de fuera.
ipcMain.handle('export-wheel', async (evt, wheel) => {
  const win = BrowserWindow.fromWebContents(evt.sender);
  // Un nombre de rueda puede llevar cualquier caracter, y Windows no admite
  // algunos en un nombre de archivo.
  const safe = String(wheel.name || 'rueda').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'rueda';
  const result = await dialog.showSaveDialog(win, {
    title: 'Exportar rueda',
    defaultPath: `${safe}.nimbo.json`,
    filters: [{ name: 'Rueda de Nimbo', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return { cancelled: true };
  try {
    fs.writeFileSync(result.filePath, serializeWheel(wheel));
  } catch (err) {
    return { error: `No se pudo guardar el archivo: ${err.message}` };
  }
  return { path: result.filePath };
});

ipcMain.handle('import-wheels', async (evt, existingNames) => {
  const win = BrowserWindow.fromWebContents(evt.sender);
  const result = await dialog.showOpenDialog(win, {
    title: 'Importar rueda',
    properties: ['openFile'],
    filters: [{ name: 'Rueda de Nimbo', extensions: ['json'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return { cancelled: true };

  let text;
  try {
    text = fs.readFileSync(result.filePaths[0], 'utf-8');
  } catch (err) {
    return { error: `No se pudo leer el archivo: ${err.message}` };
  }
  const parsed = parseWheelsFile(text);
  if (parsed.error) return { error: parsed.error };

  const { wheels, scripts } = prepareImported(parsed.wheels, existingNames, () => crypto.randomUUID());
  // Los scripts son lo unico de un archivo ajeno que ejecuta codigo en este
  // equipo, con los permisos del usuario. Se pregunta antes de meterlos, no
  // despues de que alguien los lance desde la rueda sin haberlos leido.
  if (scripts > 0) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Importar', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      title: 'Nimbo',
      message: scripts === 1 ? 'Esta rueda trae 1 script de PowerShell.' : `Esta rueda trae ${scripts} scripts de PowerShell.`,
      detail: 'Se ejecutan en tu equipo, con tus permisos, cuando los lances desde la rueda. Si no confías en quien te pasó el archivo, revísalos antes (botón 📝 de cada script).',
    });
    if (response === 1) return { cancelled: true };
  }
  return { wheels, skipped: parsed.skipped };
});

ipcMain.handle('launch-app', (_evt, execPath, toggleClose, args) => launchApp(execPath, toggleClose, args));

async function launchApp(execPath, toggleClose = true, args = '') {
  hideRadial();

  const { running, mismatched } = toggleClose
    ? await findRunningProcesses(execPath)
    : { running: [], mismatched: [] };
  // Los de ruta distinta se cierran igual que los demas. Hilar mas fino no
  // compensa: coincide el nombre del ejecutable, casi siempre es el mismo
  // programa movido de sitio, y no cerrarlo deja el interruptor sin funcionar,
  // que es el fallo que se quiere arreglar. El limite lo pone la regla de
  // abajo, que no cambia: a la fuerza solo lo que no tiene ventana.
  const all = [...running, ...mismatched];
  if (all.length > 0) {
    // Apps sin ventana (bandeja, ej. NVDA): no pueden tener dialogos de
    // "guardar cambios", asi que cerrarlas forzado es seguro.
    const headless = all.filter((p) => !p.hasWindow).map((p) => p.pid);
    // Apps con ventana: cierre normal (como pulsar la X), nunca forzado,
    // para no perder cambios sin guardar.
    const windowed = all.filter((p) => p.hasWindow).map((p) => p.pid);
    // Los dos cierres se ejecutan siempre: con un && el segundo se saltaria
    // cuando el primero falla, y quedarian procesos vivos sin intentarlo.
    const okHeadless = closeProcesses(headless, true);
    const okWindowed = closeProcesses(windowed, false);
    // Un proceso elevado rechaza el cierre. Lo unico que no se puede hacer es
    // callarse: sin aviso, "cerrar" parece que no hace nada.
    if (!(okHeadless && okWindowed) && all.some((p) => p.blind)) {
      notify(
        'Nimbo: no se pudo cerrar',
        `${path.basename(execPath)} está abierto pero no deja cerrarse desde aquí.\n` +
          'Suele pasar con programas que corren como administrador: ciérralo desde su ventana o su icono de la bandeja.'
      );
    } else if (mismatched.length > 0) {
      // Se ha cerrado, pero desde otra carpeta: la ruta guardada esta vieja y
      // conviene corregirla, o abrirlo desde la rueda seguira sin funcionar.
      notify(
        'Nimbo: cerrado, pero la ruta no cuadra',
        `Se ha cerrado "${path.basename(execPath)}", que estaba abierto desde:\n${mismatched[0].path}\n` +
          `Este elemento apunta a:\n${execPath}\n` +
          'Vuelve a añadirlo en Configurar para que abrirlo funcione también.'
      );
    }
    return;
  }

  if (args) {
    // shell.openPath no sabe pasar argumentos, asi que con argumentos usamos
    // spawn desligado (detached + stdio ignore + unref) para que el programa
    // sobreviva aunque Nimbo se cierre. Sin argumentos NO tocamos esto: dejamos
    // shell.openPath, que es el camino comun y maneja mejor los casos raros
    // (UAC, tipos de fichero asociados, etc).
    try {
      const child = spawn(execPath, parseWindowsArgs(args), { detached: true, stdio: 'ignore' });
      child.on('error', (err) => notify('Nimbo: no se pudo abrir', `${execPath}\n${err.message}`));
      child.unref();
    } catch (err) {
      notify('Nimbo: no se pudo abrir', `${execPath}\n${err.message}`);
    }
    return;
  }

  const result = await shell.openPath(execPath);
  if (result) notify('Nimbo: no se pudo abrir', `${execPath}\n${result}`);
}

// El item 'script': el usuario escribe el comando el mismo. Se lanza como
// PowerShell porque ya es lo unico asumido en este proyecto (ver appScanner,
// que lee los .lnk asi) y esta en cualquier Windows sin instalar nada.
// ponytail: SIN detached (a diferencia de launch-app con argumentos). Se
// probo lanzando un script real: con detached:true + stdio:'ignore' el
// proceso se crea (tiene pid) pero el script nunca llega a ejecutarse, ni
// su primera linea, sin ningun error - un fallo silencioso total. Sin
// detached funciona. Coste: el script muere si Nimbo se cierra mientras
// corre (launch-app no tiene este problema). Si algun dia hace falta que
// sobreviva, investigar por que detached rompe esta combinacion en concreto.
ipcMain.handle('run-script', (_evt, command) => runScript(command));

async function runScript(command) {
  hideRadial();
  try {
    const child = spawn(POWERSHELL, powershellArgs(command), {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    // stdio ignorado del todo (como launch-app) dejaria un script roto sin
    // ningun aviso, que es precisamente el fallo que costo encontrar esta vez.
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => notify('Nimbo: no se pudo ejecutar el script', err.message));
    child.on('close', (code) => {
      if (code !== 0 && stderr.trim()) notify('Nimbo: el script fallo', stderr.trim().split('\n')[0]);
    });
  } catch (err) {
    notify('Nimbo: no se pudo ejecutar el script', err.message);
  }
}

// "Probar" desde el editor de scripts: a diferencia de run-script espera a que
// acabe y devuelve la salida. Si el script parece apagar, reiniciar, bloquear o
// borrar, se pregunta antes: probar una plantilla no debe apagarte el equipo.
// El dialogo lo pone el proceso principal por lo mismo que el de cerrar ajustes
// (ver createSettingsWindow).
ipcMain.handle('test-script', async (evt, command) => {
  command = String(command || '');
  if (looksDestructive(command)) {
    const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(evt.sender), {
      type: 'warning',
      buttons: ['Probar de todos modos', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      title: 'Nimbo',
      message: 'Este script parece apagar, reiniciar, bloquear o borrar cosas.',
      detail: 'Probarlo lo ejecuta de verdad en este equipo.',
    });
    if (response === 1) return { cancelled: true };
  }
  return runPowerShell(command, { args: powershellArgsUtf8 });
});

ipcMain.handle('close-radial', hideRadial);

ipcMain.handle('open-link', (_evt, url) => openLink(url));

async function openLink(url) {
  hideRadial();
  // Lo que no trae esquema (http://, mailto:...) es una ruta local: una
  // carpeta o un fichero, y eso lo abre el explorador, no el navegador. El
  // esquema pide dos caracteres o mas: con uno, "D:" pasaria por esquema.
  if (!/^[a-z][a-z0-9+.-]+:/i.test(url)) {
    const err = await shell.openPath(url);
    if (err) notify('Nimbo: no se pudo abrir', `${url}\n${err}`);
    return;
  }
  await shell.openExternal(url);
}

ipcMain.handle('open-settings', () => {
  if (radialWindow && !radialWindow.isDestroyed()) {
    radialWindow.destroy();
  }
  radialWindow = null;
  createSettingsWindow();
});
