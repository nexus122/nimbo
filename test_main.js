// Humo de main.js con un 'electron' de mentira: `node test_main.js`
//
// main.js hace require('electron') al cargar, asi que ningun otro test lo
// toca. Este no prueba Electron (no puede), prueba lo nuestro: que main.js
// carga entero con todos sus modulos, que cablea el aviso de version nueva
// con el menu y el globo de la bandeja, y que guarda sus ajustes sin pisar
// el resto del config. Un identificador mal escrito en main.js falla aqui y
// no el dia que alguien pulsa el boton.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nimbo-main-test-'));
const configPath = path.join(tmp, 'config.json');
fs.writeFileSync(configPath, JSON.stringify({ wheels: [{ id: 'w', name: 'R', shortcut: '', items: [] }] }));

const opened = [];
const channels = new Set();
const handlers = {};
const registered = new Map(); // atajo -> funcion que lo atiende
const TAKEN = 'Control+Alt+X'; // un atajo que 'otra aplicacion' ya tiene cogido
let tray;

class FakeTray {
  constructor() {
    tray = this;
    this.listeners = {};
    this.balloons = [];
    this.menu = [];
  }
  setToolTip(t) { this.tooltip = t; }
  setContextMenu(m) { this.menu = m; }
  on(ev, fn) { this.listeners[ev] = fn; }
  isDestroyed() { return false; }
  displayBalloon(b) { this.balloons.push(b); }
}

const fakeElectron = {
  app: {
    requestSingleInstanceLock: () => true,
    on() {},
    quit() {},
    commandLine: { appendSwitch() {} },
    getPath: () => tmp,
    getAppPath: () => tmp,
    isPackaged: true,
    getVersion: () => '0.4.0',
    getLoginItemSettings: () => ({ openAtLogin: false }),
    setLoginItemSettings() {},
    whenReady: () => Promise.resolve(),
  },
  BrowserWindow: class { static fromWebContents() { return null; } },
  globalShortcut: {
    unregisterAll() { registered.clear(); },
    register: (acc, fn) => (acc === TAKEN ? false : (registered.set(acc, fn), true)),
    unregister(acc) { registered.delete(acc); },
  },
  screen: {},
  ipcMain: { handle: (c, f) => (channels.add(c), (handlers[c] = f)), on: (c) => channels.add(c) },
  shell: { openExternal: (u) => opened.push(u), openPath: async (p) => (opened.push(`path:${p}`), '') },
  Tray: FakeTray,
  Menu: { buildFromTemplate: (t) => t },
  nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
  dialog: {},
};
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? fakeElectron : realLoad.call(this, request, ...rest);
};

// La comprobacion de version espera 20 s al arrancar y se repite cada dia: aqui
// la primera sale enseguida y la repeticion no se arma.
const realSetTimeout = setTimeout;
global.setTimeout = (fn, ms, ...a) => realSetTimeout(fn, ms >= 20000 ? 5 : ms, ...a);
global.setInterval = () => 0;

let latest = 'v0.5.0';
let fetchBehavior = 'ok'; // 'ok' | 'down' | 'forbidden'
global.fetch = async () => {
  if (fetchBehavior === 'down') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  if (fetchBehavior === 'forbidden') return { ok: false, status: 403 };
  return { ok: true, json: async () => ({ tag_name: latest }) };
};

require('./main.js');

const labels = () => tray.menu.map((i) => i.label || '---');
const item = (label) => tray.menu.find((i) => i.label === label);
const readConfig = () => JSON.parse(fs.readFileSync(configPath, 'utf8'));
// Esperar a una condicion en vez de dormir un rato fijo: en un CI lento un
// sleep justo es la receta de un test que falla de vez en cuando.
async function until(cond, what) {
  for (let i = 0; i < 200; i++) {
    if (cond()) return;
    await new Promise((r) => realSetTimeout(r, 10));
  }
  throw new Error(`no ocurrio: ${what}`);
}

(async () => {
  await until(() => tray && tray.balloons.length === 1, 'el globo de version nueva');
  assert.strictEqual(tray.tooltip, 'Nimbo 0.4.0');
  assert.deepStrictEqual(labels().slice(0, 3), ['Configurar...', '⬆ Nueva versión 0.5.0: descargar', 'Iniciar con Windows']);
  assert.ok(labels().includes('Nimbo 0.4.0'), 'la version que corre, en el menu');
  assert.strictEqual(item('Nimbo 0.4.0').enabled, false, 'solo informa');
  assert.match(tray.balloons[0].title, /0\.5\.0/);

  // clic en el globo y en la entrada del menu abren la release de ESE repo
  const url = 'https://github.com/nexus122/nimbo/releases/tag/v0.5.0';
  tray.listeners['balloon-click']();
  item('⬆ Nueva versión 0.5.0: descargar').click();
  assert.deepStrictEqual(opened, [url, url]);

  // se recuerda la version avisada y el resto del config sobrevive
  assert.strictEqual(readConfig().lastNotifiedVersion, '0.5.0');
  assert.strictEqual(readConfig().wheels[0].name, 'R');

  // apagar el aviso: se guarda y desaparece la entrada
  assert.strictEqual(item('Avisar de versiones nuevas').checked, true);
  item('Avisar de versiones nuevas').click({ checked: false });
  assert.strictEqual(readConfig().checkUpdates, false);
  assert.ok(!labels().some((l) => l.includes('Nueva versión')));
  assert.strictEqual(item('Avisar de versiones nuevas').checked, false);

  // encenderlo otra vez: vuelve la entrada, pero NO se repite el globo de una
  // version que ya se aviso
  item('Avisar de versiones nuevas').click({ checked: true });
  await until(() => labels().some((l) => l.includes('Nueva versión 0.5.0')), 'la entrada tras reactivar');
  assert.strictEqual(tray.balloons.length, 1, 'sin globo repetido');

  // una version posterior si avisa
  latest = 'v0.6.0';
  item('Avisar de versiones nuevas').click({ checked: false });
  item('Avisar de versiones nuevas').click({ checked: true });
  await until(() => tray.balloons.length === 2, 'el globo de la 0.6.0');
  assert.match(tray.balloons[1].title, /0\.6\.0/);

  // --- atajos por elemento: se registran junto a los de rueda, y lanzan ---
  const wheelsConAtajos = [
    {
      id: 'w1',
      name: 'Trabajo',
      shortcut: 'Control+Shift+Space',
      items: [
        { id: 'l', type: 'link', name: 'Jira', url: 'https://jira.example.com', shortcut: 'Control+Alt+J' },
        { id: 'a', type: 'app', name: 'Bloc', execPath: 'C:\\bloc.exe', shortcut: 'Control+Alt+B' },
        { id: 'f', type: 'folder', name: 'Carpeta', items: [{ id: 'l2', type: 'link', name: 'Dentro', url: 'https://dentro.example.com', shortcut: 'Control+Alt+D' }] },
        { id: 'x', type: 'link', name: 'Ocupado', url: 'https://x.example.com', shortcut: TAKEN },
        { id: 'n', type: 'link', name: 'Sin atajo', url: 'https://n.example.com' },
      ],
    },
  ];
  const saved = await handlers['save-wheels-config']({}, wheelsConAtajos);
  assert.deepStrictEqual([...registered.keys()].sort(), ['Control+Alt+B', 'Control+Alt+D', 'Control+Alt+J', 'Control+Shift+Space']);
  assert.deepStrictEqual(saved.failed, [{ what: '"Ocupado" (rueda "Trabajo")', shortcut: TAKEN }], 'avisa de los que no se pudieron registrar, con el nombre del elemento');
  assert.strictEqual(readConfig().wheels[0].items[0].shortcut, 'Control+Alt+J', 'el atajo del elemento se guarda');

  opened.length = 0;
  registered.get('Control+Alt+J')(); // enlace
  registered.get('Control+Alt+D')(); // enlace dentro de una carpeta
  assert.deepStrictEqual(opened, ['https://jira.example.com', 'https://dentro.example.com']);
  await until(() => true, 'nada');

  // --- "Buscar actualizaciones ahora": siempre contesta ---
  const manual = () => item('Buscar actualizaciones ahora').click();
  const last = () => tray.balloons[tray.balloons.length - 1];
  const count = () => tray.balloons.length;
  let n = count();

  // hay version nueva: globo aunque esa version ya se hubiera avisado
  assert.strictEqual(latest, 'v0.6.0');
  manual();
  await until(() => count() === n + 1, 'globo de la comprobacion manual');
  assert.match(last().title, /0\.6\.0 disponible/, 'avisa otra vez en manual, aunque ya estuviera avisada');

  // el aviso automatico apagado NO impide la comprobacion manual
  item('Avisar de versiones nuevas').click({ checked: false });
  n = count();
  manual();
  await until(() => count() === n + 1, 'manual con el aviso apagado');
  assert.match(last().title, /0\.6\.0/);
  item('Avisar de versiones nuevas').click({ checked: true });

  // esta al dia
  latest = 'v0.4.0';
  n = count();
  manual();
  await until(() => count() === n + 1, 'globo de al dia');
  assert.match(last().title, /al día/);
  assert.match(last().content, /0\.4\.0/, 'dice que version tiene');

  // sin red: dice por que, con el codigo del error
  fetchBehavior = 'down';
  n = count();
  manual();
  await until(() => count() === n + 1, 'globo de error de red');
  assert.match(last().title, /no se pudo comprobar/);
  assert.match(last().content, /ENOTFOUND/);

  // limite de la API
  fetchBehavior = 'forbidden';
  n = count();
  manual();
  await until(() => count() === n + 1, 'globo de 403');
  assert.match(last().content, /403/);

  // la comprobacion AUTOMATICA, en cambio, no molesta cuando falla
  fetchBehavior = 'down';
  n = count();
  item('Avisar de versiones nuevas').click({ checked: false });
  item('Avisar de versiones nuevas').click({ checked: true });
  await new Promise((r) => realSetTimeout(r, 100));
  assert.strictEqual(count(), n, 'un fallo automatico no avisa');
  fetchBehavior = 'ok';

  // los canales IPC que el preload pide existen (test_preload cruza los nombres;
  // aqui se comprueba que main.js llego a registrarlos al cargar con el mock)
  for (const c of ['save-wheels-config', 'test-script', 'fetch-favicon', 'export-wheel', 'import-wheels', 'fetch-icon-url']) {
    assert.ok(channels.has(c), `main.js no registro el canal ${c}`);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('test_main: ok');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
