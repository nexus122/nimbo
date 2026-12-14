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
  globalShortcut: { unregisterAll() {}, register: () => true, unregister() {} },
  screen: {},
  ipcMain: { handle: (c) => channels.add(c), on: (c) => channels.add(c) },
  shell: { openExternal: (u) => opened.push(u) },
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
global.fetch = async () => ({ ok: true, json: async () => ({ tag_name: latest }) });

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
