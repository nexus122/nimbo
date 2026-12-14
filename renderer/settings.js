// Tope de items por nivel (rueda o carpeta). El anillo tiene 170px de radio y
// cada item ocupa 64px mas su etiqueta: pasando de 8 las etiquetas se pisan.
// No se aplica retroactivamente: una config vieja con mas items se sigue
// mostrando entera, solo se impide anadir mas.
const MAX_ITEMS = 8;

let wheels = [];
let selectedWheelId = null;
let scannedAppsCache = null;
let pickerTargetItems = null;

// Carpetas plegadas, por id. Es estado de la ventana y no de la config a
// proposito: plegar es para mirar, no una preferencia que merezca disco.
const collapsed = new Set();

// Copia de las ruedas tal y como estan en disco, para saber si hay cambios
// sin guardar sin tener que marcar una bandera en cada sitio que las toca.
let savedSnapshot = '[]';

// Rutas de programas que ya no existen, para marcarlos en el arbol.
let missing = new Set();

// Item que se esta arrastrando dentro del arbol: { items, item }. Hace falta
// una global porque dataTransfer no deja leer lo que lleva durante el
// dragover, solo en el drop, y el dragover es quien pinta la marca.
let dragSrc = null;

function newId() {
  return crypto.randomUUID();
}

// Mensaje en la cabecera. `error` lo pinta en rojo y sin autoborrado, para que
// un fallo no desaparezca antes de que al usuario le de tiempo a leerlo.
function setStatus(text, error = false) {
  const status = document.getElementById('status');
  status.textContent = text;
  status.classList.toggle('error', error);
  clearTimeout(setStatus.timer);
  if (!error && text) setStatus.timer = setTimeout(() => setStatus(''), 2500);
}

// window.prompt() no esta soportado en Electron (window.confirm() si), asi
// que usamos un cuadro de dialogo propio para pedir texto al usuario.
function showPrompt(title, defaultValue = '') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('prompt-overlay');
    const field = document.getElementById('prompt-input');
    document.getElementById('prompt-title').textContent = title;
    field.value = defaultValue;
    overlay.hidden = false;
    field.focus();
    field.select();

    // AbortController quita todos los listeners de una vez. Antes habia que
    // acordarse de un removeEventListener por cada uno, y olvidar uno deja el
    // dialogo respondiendo a la pulsacion siguiente.
    const ac = new AbortController();
    const signal = ac.signal;
    const done = (value) => {
      overlay.hidden = true;
      ac.abort();
      resolve(value);
    };
    const ok = () => done(field.value.trim() || null);

    document.getElementById('prompt-ok').addEventListener('click', ok, { signal });
    document.getElementById('prompt-cancel').addEventListener('click', () => done(null), { signal });
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') ok();
      if (e.key === 'Escape') done(null);
    }, { signal });
  });
}

// Editor de scripts: nombre, codigo, plantillas para empezar y "Probar". Un
// solo dialogo en vez de dos prompts seguidos, para poder ver el nombre y el
// codigo a la vez y probar sin cerrarlo. Resuelve a { name, command } o null.
function showScriptEditor({ name = '', command = '' } = {}) {
  const overlay = document.getElementById('script-overlay');
  const nameEl = document.getElementById('script-name');
  const codeEl = document.getElementById('script-code');
  const templatesEl = document.getElementById('script-templates');
  const testBtn = document.getElementById('script-test');
  const resultEl = document.getElementById('script-result');

  // Las plantillas se montan una vez, con <optgroup> por categoria.
  if (templatesEl.childElementCount === 1) {
    SCRIPT_TEMPLATES.forEach((g, gi) => {
      const og = document.createElement('optgroup');
      og.label = g.group;
      g.items.forEach((t, ti) => {
        const opt = document.createElement('option');
        opt.value = `${gi}.${ti}`;
        opt.textContent = t.label;
        og.appendChild(opt);
      });
      templatesEl.appendChild(og);
    });
  }

  return new Promise((resolve) => {
    nameEl.value = name;
    codeEl.value = command;
    templatesEl.value = '';
    resultEl.hidden = true;
    overlay.hidden = false;
    (name ? codeEl : nameEl).focus();

    const ac = new AbortController();
    const signal = ac.signal;
    const done = (value) => {
      overlay.hidden = true;
      ac.abort();
      resolve(value);
    };
    const on = (id, ev, fn) => document.getElementById(id).addEventListener(ev, fn, { signal });

    on('script-templates', 'change', () => {
      const [gi, ti] = templatesEl.value.split('.').map(Number);
      const template = SCRIPT_TEMPLATES[gi] && SCRIPT_TEMPLATES[gi].items[ti];
      templatesEl.value = '';
      if (!template) return;
      codeEl.value = insertSnippet(codeEl.value, template.code);
      codeEl.focus();
    });

    // "Probar" ejecuta el script de verdad. Mientras corre se bloquea el boton
    // para que no se lance dos veces, y el resultado se queda a la vista en
    // el propio dialogo.
    on('script-test', 'click', async () => {
      const code = codeEl.value.trim();
      if (!code) return;
      testBtn.disabled = true;
      testBtn.textContent = '⏳ Probando…';
      try {
        const shown = describeResult(await window.nimbo.testScript(code));
        resultEl.hidden = !shown;
        if (shown) {
          resultEl.textContent = shown.text;
          resultEl.dataset.kind = shown.kind;
        }
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = '▶ Probar';
      }
    });

    on('script-ok', 'click', () => {
      const n = nameEl.value.trim();
      const c = codeEl.value.trim();
      if (!n || !c) {
        resultEl.hidden = false;
        resultEl.dataset.kind = 'error';
        resultEl.textContent = !n ? 'Ponle un nombre al script.' : 'Escribe qué tiene que hacer: usa una plantilla o pega tu comando.';
        return;
      }
      done({ name: n, command: c });
    });
    on('script-cancel', 'click', () => done(null));
    overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(null); }, { signal });
  });
}

// El panel de emojis de Windows (Win+.) no es fiable dentro de Electron en
// modo desarrollo, asi que la paleta es propia: una pestana por grupo con la
// lista de Unicode (emojiData.js, generada) y, delante, unos sugeridos para
// iconos de carpeta/programa, que es lo que mas se busca.
const EMOJI_SUGGESTED = [
  '📁', '🗂️', '🎮', '🎵', '🎨', '📷', '💼', '🛠️',
  '🌐', '💬', '📊', '🔒', '⚙️', '🏠', '📚', '🎯',
  '🧩', '🛒', '📝', '🔥', '⭐', '❤️', '🎬', '🏆',
  '🚀', '💡', '🔗', '📅', '🖥️', '📱', '📧', '🎧',
];
const EMOJI_TABS = [{ name: 'Sugeridos', icon: '⭐', emojis: EMOJI_SUGGESTED }, ...EMOJI_GROUPS];

function renderEmojiGrid(tabIndex) {
  const grid = document.getElementById('iconpicker-emoji-grid');
  const frag = document.createDocumentFragment();
  EMOJI_TABS[tabIndex].emojis.forEach((emoji) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = emoji;
    btn.dataset.emoji = emoji;
    frag.appendChild(btn);
  });
  grid.replaceChildren(frag);
  grid.scrollTop = 0;
  document.querySelectorAll('#iconpicker-tabs button').forEach((b, i) => b.classList.toggle('active', i === tabIndex));
}

function populateEmojiTabs() {
  const tabs = document.getElementById('iconpicker-tabs');
  if (tabs.childElementCount > 0) return; // solo una vez
  EMOJI_TABS.forEach((tab, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = tab.icon;
    btn.title = tab.name;
    btn.dataset.tab = i;
    tabs.appendChild(btn);
  });
}

// Resuelve a: un string (emoji elegido/escrito o data-URL de imagen elegida o
// descargada), 'reset' (volver al icono por defecto del tipo), o null
// (cancelado).
// `faviconUrl`: si el item es un enlace web, la URL de la que sacar el icono;
// sin ella el boton de icono de la web no se ofrece.
function showIconPicker({ faviconUrl = null } = {}) {
  populateEmojiTabs();
  renderEmojiGrid(0);
  return new Promise((resolve) => {
    const overlay = document.getElementById('iconpicker-overlay');
    const input = document.getElementById('iconpicker-input');
    const sendBtn = document.getElementById('iconpicker-send');
    const errorEl = document.getElementById('iconpicker-error');
    const faviconBtn = document.getElementById('iconpicker-favicon-btn');
    faviconBtn.hidden = !faviconUrl;
    input.value = '';
    errorEl.hidden = true;
    overlay.hidden = false;
    input.focus();

    const ac = new AbortController();
    const signal = ac.signal;
    const done = (value) => {
      overlay.hidden = true;
      ac.abort();
      resolve(value);
    };
    const on = (id, ev, fn) => document.getElementById(id).addEventListener(ev, fn, { signal });
    const showError = (message) => {
      errorEl.textContent = message;
      errorEl.hidden = false;
    };

    // Un solo campo para dos cosas: emoji (se usa tal cual) o URL (se baja la
    // imagen y se guarda, ver iconFetch.js). Mientras baja se bloquea el
    // boton para que un doble Enter no lance dos descargas.
    let busy = false;
    const submit = async () => {
      if (busy) return;
      errorEl.hidden = true;
      const parsed = parseIconInput(input.value);
      if (!parsed) return;
      if (parsed.kind === 'error') return showError(parsed.message);
      if (parsed.kind === 'emoji') return done(parsed.value);

      busy = true;
      sendBtn.disabled = true;
      sendBtn.textContent = '…';
      try {
        const res = await window.nimbo.fetchIconUrl(parsed.value);
        if (res.ok) done(res.dataUrl);
        else showError(res.error);
      } finally {
        busy = false;
        sendBtn.disabled = false;
        sendBtn.textContent = '➤';
      }
    };

    // El icono de la propia web, leido de su pagina (ver faviconFetch.js).
    // Comparte `busy` con el campo para que no se lancen dos busquedas a la vez.
    on('iconpicker-favicon-btn', 'click', async () => {
      if (busy) return;
      errorEl.hidden = true;
      busy = true;
      faviconBtn.disabled = true;
      faviconBtn.textContent = '⏳ Buscando…';
      try {
        const res = await window.nimbo.fetchFavicon(faviconUrl);
        if (res.ok) done(res.dataUrl);
        else showError(res.error);
      } finally {
        busy = false;
        faviconBtn.disabled = false;
        faviconBtn.textContent = '🌐 Usar el icono de la web';
      }
    });

    on('iconpicker-tabs', 'click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (btn) renderEmojiGrid(Number(btn.dataset.tab));
    });
    on('iconpicker-emoji-grid', 'click', (e) => {
      const btn = e.target.closest('button[data-emoji]');
      if (btn) done(btn.dataset.emoji);
    });
    on('iconpicker-send', 'click', submit);
    on('iconpicker-image-btn', 'click', async () => done((await window.nimbo.pickIconFile()) || null));
    on('iconpicker-reset-btn', 'click', () => done('reset'));
    on('iconpicker-cancel', 'click', () => done(null));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') done(null);
    }, { signal });
  });
}

const THEMES = [
  { id: 'auto', name: 'Automático', hint: 'según Windows' },
  { id: 'grafito', name: 'Grafito' },
  { id: 'papel', name: 'Papel' },
  { id: 'malva', name: 'Malva' },
];

// El tema se guarda al momento, como el arranque con Windows: es una
// preferencia, no parte de la configuracion de las ruedas, asi que no tiene
// sentido que espere al boton de Guardar.
function renderThemes(current) {
  const list = document.getElementById('theme-list');
  list.innerHTML = '';
  THEMES.forEach((theme) => {
    const btn = document.createElement('button');
    btn.className = 'theme-item' + (theme.id === current ? ' selected' : '');

    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.dataset.theme = theme.id;
    btn.appendChild(swatch);

    btn.appendChild(document.createTextNode(theme.name));
    if (theme.hint) {
      const hint = document.createElement('span');
      hint.className = 'theme-hint';
      hint.textContent = theme.hint;
      btn.appendChild(hint);
    }

    btn.addEventListener('click', async () => {
      document.documentElement.dataset.theme = theme.id;
      await window.nimbo.setTheme(theme.id);
      renderThemes(theme.id);
    });
    list.appendChild(btn);
  });
}

// Los mismos valores que acepta main.js. Se guarda al momento, como el tema.
const WHEEL_SIZES = [
  { px: 380, name: 'S' },
  { px: 480, name: 'M' },
  { px: 620, name: 'L' },
  { px: 780, name: 'XL' },
];

function renderSizes(current) {
  const list = document.getElementById('size-list');
  list.innerHTML = '';
  WHEEL_SIZES.forEach((size) => {
    const btn = document.createElement('button');
    btn.className = 'size-item' + (size.px === current ? ' selected' : '');
    btn.textContent = size.name;
    btn.title = `${size.px} píxeles`;
    btn.addEventListener('click', async () => {
      renderSizes(await window.nimbo.setWheelSize(size.px));
      setStatus(`Rueda a ${size.px} px. Se ve al abrirla.`);
    });
    list.appendChild(btn);
  });
}

async function init() {
  renderSizes(await window.nimbo.getWheelSize());
  const theme = await window.nimbo.getTheme();
  document.documentElement.dataset.theme = theme;
  renderThemes(theme);

  const config = await window.nimbo.getWheelsConfig();
  wheels = config.wheels;
  // Si el config no se ha podido leer, lo que se ve son ruedas vacias que no
  // son las del usuario. Se avisa aqui, antes de que se ponga a rehacerlas.
  if (config.degraded) {
    setStatus('config.json no se ha podido leer en este arranque: lo que ves NO son tus ruedas y no se puede guardar. Cierra Nimbo y vuelve a abrirlo.', true);
  }
  if (!wheels || wheels.length === 0) {
    wheels = [{ id: newId(), name: 'Principal', shortcut: 'Control+Shift+Space', items: [] }];
  }
  selectedWheelId = wheels[0].id;
  savedSnapshot = JSON.stringify(wheels);
  await refreshMissing();
  renderAll();

  const autostartCb = document.getElementById('autostart-checkbox');
  autostartCb.checked = await window.nimbo.getAutostart();
  autostartCb.addEventListener('change', () => window.nimbo.setAutostart(autostartCb.checked));
}

// Recorre un nivel y todo lo que cuelga de sus carpetas.
function walkItems(items, fn) {
  items.forEach((it) => {
    fn(it);
    if (it.type === 'folder' && Array.isArray(it.items)) walkItems(it.items, fn);
  });
}

// Los programas se comprueban una sola vez, al abrir los ajustes: lo que se
// anade desde aqui existe por definicion, y repetirlo en cada repintado seria
// una vuelta al disco por cada tecla pulsada.
async function refreshMissing() {
  const paths = [];
  wheels.forEach((w) => walkItems(w.items || [], (it) => {
    if (it.type === 'app') paths.push(it.execPath);
  }));
  missing = new Set(await window.nimbo.missingPaths(paths));
}

// Le dice a main si queda algo sin guardar; lo pregunta al cerrar la ventana.
// Se llama desde renderSidebar porque todo cambio del arbol o de la cabecera
// acaba repintandola, asi que no hay que acordarse en cada sitio que edita.
function syncDirty() {
  window.nimbo.setSettingsDirty(JSON.stringify(wheels) !== savedSnapshot);
}

function renderAll() {
  renderSidebar();
  const wheel = wheels.find((w) => w.id === selectedWheelId);
  const main = document.getElementById('main');
  main.innerHTML = '';
  if (wheel) {
    renderWheelEditor(wheel, main);
  } else {
    const p = document.createElement('p');
    p.id = 'empty-hint';
    p.textContent = 'Crea una rueda para empezar.';
    main.appendChild(p);
  }
}

function renderSidebar() {
  syncDirty();
  const list = document.getElementById('wheel-list');
  list.innerHTML = '';
  wheels.forEach((w) => {
    const row = document.createElement('div');
    row.className = 'wheel-item' + (w.id === selectedWheelId ? ' selected' : '');

    const name = document.createElement('div');
    name.className = 'wheel-item-name';
    name.textContent = w.name;
    row.appendChild(name);

    const sc = document.createElement('div');
    sc.className = 'wheel-item-shortcut';
    sc.textContent = w.shortcut || 'sin atajo asignado';
    row.appendChild(sc);

    row.addEventListener('click', () => {
      selectedWheelId = w.id;
      renderAll();
    });

    // Soltar aqui un item del arbol lo manda a esa rueda. Es el unico sitio
    // donde se ven las demas ruedas, y arrastrar ya es el gesto de mover.
    const canDrop = () => dragSrc && w.id !== selectedWheelId;
    row.addEventListener('dragover', (e) => {
      if (!canDrop()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      row.classList.add('drop-target');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
    row.addEventListener('drop', (e) => {
      if (!canDrop()) return;
      e.preventDefault();
      const item = dragSrc.item;
      const from = dragSrc.items.indexOf(item);
      const error = from === -1 ? null : moveTreeItem(dragSrc.items, from, w.items, null, 'end', MAX_ITEMS);
      dragSrc = null;
      row.classList.remove('drop-target');
      if (error) {
        setStatus(error, true);
        return;
      }
      renderAll();
      // El item desaparece de la vista al irse a otra rueda, asi que se dice.
      setStatus(`"${item.name}" movido a la rueda "${w.name}".`);
    });

    list.appendChild(row);
  });
}

function renderWheelEditor(wheel, main) {
  const nameRow = document.createElement('div');
  nameRow.className = 'editor-row';

  const nameInput = document.createElement('input');
  nameInput.className = 'wheel-name-input';
  nameInput.value = wheel.name;
  nameInput.addEventListener('input', () => {
    wheel.name = nameInput.value;
    renderSidebar();
  });
  nameRow.appendChild(nameInput);

  const delWheelBtn = document.createElement('button');
  delWheelBtn.className = 'danger-btn';
  delWheelBtn.textContent = 'Eliminar rueda';
  delWheelBtn.addEventListener('click', () => {
    if (!confirm(`¿Eliminar la rueda "${wheel.name}"?`)) return;
    wheels = wheels.filter((w) => w.id !== wheel.id);
    selectedWheelId = wheels.length > 0 ? wheels[0].id : null;
    renderAll();
  });
  nameRow.appendChild(delWheelBtn);

  const exportBtn = document.createElement('button');
  exportBtn.className = 'small-btn';
  exportBtn.textContent = '⬆ Exportar';
  exportBtn.title = 'Guardar esta rueda en un archivo, para tenerla de copia o pasársela a alguien';
  exportBtn.addEventListener('click', async () => {
    const res = await window.nimbo.exportWheel(wheel);
    if (!res || res.cancelled) return;
    if (res.error) setStatus(res.error, true);
    else setStatus('Rueda exportada ✓');
  });
  nameRow.appendChild(exportBtn);
  main.appendChild(nameRow);

  const shortcutRow = document.createElement('div');
  shortcutRow.className = 'editor-row';

  const shortcutLabel = document.createElement('span');
  shortcutLabel.textContent = 'Atajo de teclado:';
  shortcutLabel.className = 'editor-label';
  shortcutRow.appendChild(shortcutLabel);

  const shortcutBtn = document.createElement('button');
  shortcutBtn.className = 'shortcut-btn';
  shortcutBtn.textContent = wheel.shortcut || '(sin asignar) — click para asignar';
  shortcutBtn.addEventListener('click', () => startCapture(wheel, shortcutBtn));
  shortcutRow.appendChild(shortcutBtn);

  const clearBtn = document.createElement('button');
  clearBtn.className = 'small-btn';
  clearBtn.textContent = 'Quitar atajo';
  clearBtn.addEventListener('click', () => {
    wheel.shortcut = '';
    shortcutBtn.textContent = '(sin asignar) — click para asignar';
    renderSidebar();
  });
  shortcutRow.appendChild(clearBtn);

  main.appendChild(shortcutRow);

  const treeRoot = document.createElement('div');
  treeRoot.id = 'tree-root';
  main.appendChild(treeRoot);

  // Plegar todo de una vez. Solo aparece si hay carpetas: sin ellas seria un
  // boton que no hace nada. Pliega salvo que ya este todo plegado.
  const folderIds = [];
  walkItems(wheel.items, (it) => {
    if (it.type === 'folder') folderIds.push(it.id);
  });
  if (folderIds.length > 0) {
    const allCollapsed = folderIds.every((id) => collapsed.has(id));
    const toggleAll = document.createElement('button');
    toggleAll.className = 'small-btn';
    toggleAll.textContent = allCollapsed ? '▾ Desplegar todo' : '▸ Plegar todo';
    toggleAll.addEventListener('click', () => {
      folderIds.forEach((id) => (allCollapsed ? collapsed.delete(id) : collapsed.add(id)));
      renderAll();
    });
    const headerRow = document.createElement('div');
    headerRow.className = 'tree-actions';
    headerRow.appendChild(toggleAll);
    treeRoot.appendChild(headerRow);
  }

  renderTree(wheel.items, treeRoot, 0);

  const rootActions = makeActionsRow(wheel.items);
  treeRoot.appendChild(rootActions);
}

function renderTree(items, container, depth) {
  items.forEach((item, idx) => {
    const isFolder = item.type === 'folder';
    if (isFolder && !Array.isArray(item.items)) item.items = [];
    const isCollapsed = isFolder && collapsed.has(item.id);

    const row = document.createElement('div');
    row.className = 'tree-row';
    row.style.marginLeft = `${depth * 18}px`;
    row.draggable = true;
    attachDrag(row, items, item);

    // Flecha de plegado. En lo que no es carpeta se queda un hueco vacio del
    // mismo ancho para que las columnas de todas las filas sigan alineadas.
    const caret = document.createElement(isFolder ? 'button' : 'span');
    caret.className = 'tree-caret';
    if (isFolder) {
      caret.textContent = isCollapsed ? '▸' : '▾';
      caret.title = isCollapsed ? `Desplegar (${item.items.length})` : 'Plegar';
      caret.addEventListener('click', () => {
        if (isCollapsed) collapsed.delete(item.id);
        else collapsed.add(item.id);
        renderAll();
      });
    }
    row.appendChild(caret);

    // La posicion en el array ES la tecla 1-9 que abre el elemento en la
    // rueda, asi que se muestra para que reordenar no sea una sorpresa.
    const pos = document.createElement('span');
    pos.className = 'tree-pos';
    pos.textContent = idx + 1;
    row.appendChild(pos);

    // Cualquier tipo: icono por defecto o personalizado (emoji o imagen).
    // Click en el icono para cambiarlo. En un programa el por defecto es el
    // del propio .exe y "Usar por defecto" lo recupera.
    const view = iconView(item);
    const iconEl = document.createElement(view.kind === 'image' ? 'img' : 'span');
    iconEl.className = view.kind === 'image' ? 'tree-icon' : 'tree-folder-icon';
    if (view.kind === 'image') iconEl.src = view.value;
    else iconEl.textContent = view.value;
    iconEl.style.cursor = 'pointer';
    iconEl.title = 'Cambiar icono';
    iconEl.addEventListener('click', async (e) => {
      e.stopPropagation();
      const isWeb = item.type === 'link' && /^https?:\/\//i.test(item.url || '');
      const result = await showIconPicker({ faviconUrl: isWeb ? item.url : null });
      if (!result) return;
      setItemIcon(item, result);
      renderAll();
    });
    row.appendChild(iconEl);

    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = item.name;
    row.appendChild(name);

    if (item.type === 'app' && missing.has(item.execPath)) {
      row.classList.add('missing');
      const warn = document.createElement('span');
      warn.className = 'tree-warn';
      warn.textContent = '⚠️';
      warn.title = `No se encuentra ${item.execPath}
En la rueda no hara nada.`;
      row.appendChild(warn);
    }

    if (item.type === 'link' || item.type === 'script') {
      const urlSpan = document.createElement('span');
      urlSpan.className = 'tree-url';
      urlSpan.textContent = item.type === 'link' ? item.url : scriptSummary(item.command);
      row.appendChild(urlSpan);
    }

    if (item.type === 'app') {
      const label = document.createElement('label');
      label.className = 'tree-toggle';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = item.toggleClose !== false;
      cb.addEventListener('change', () => {
        item.toggleClose = cb.checked;
        syncDirty(); // no repinta nada, hay que avisar a mano
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode('Cerrar si abierto'));
      row.appendChild(label);
    }

    const renameBtn = document.createElement('button');
    renameBtn.className = 'tree-icon-btn';
    renameBtn.textContent = '✏️';
    renameBtn.title = 'Renombrar';
    renameBtn.addEventListener('click', async () => {
      const name = await showPrompt('Nuevo nombre:', item.name);
      if (!name) return;
      item.name = name;
      renderAll();
    });
    row.appendChild(renameBtn);

    // Atajo directo: lanza este elemento desde cualquier sitio, sin abrir la
    // rueda. Una carpeta solo navega, asi que no lo ofrece.
    if (LAUNCHABLE.has(item.type)) {
      const keyBtn = document.createElement('button');
      keyBtn.className = 'tree-key' + (item.shortcut ? '' : ' empty');
      keyBtn.textContent = item.shortcut || '⌨';
      keyBtn.title = item.shortcut ? `Atajo: ${item.shortcut}. Clic para cambiarlo` : 'Asignar un atajo para lanzarlo sin abrir la rueda';
      keyBtn.addEventListener('click', () => startCapture(item, keyBtn, '⌨'));
      row.appendChild(keyBtn);
    }

    const dupBtn = document.createElement('button');
    dupBtn.className = 'tree-icon-btn';
    dupBtn.textContent = '📋';
    dupBtn.title = items.length >= MAX_ITEMS ? `Máximo ${MAX_ITEMS} elementos por nivel` : 'Duplicar';
    dupBtn.disabled = items.length >= MAX_ITEMS;
    dupBtn.addEventListener('click', () => {
      const error = duplicateItem(items, idx, MAX_ITEMS, newId);
      if (error) setStatus(error, true);
      else renderAll();
    });
    row.appendChild(dupBtn);

    // Editar el script: nombre y codigo juntos, con las plantillas a mano. Los
    // programas y enlaces no tienen nada que editar aqui.
    if (item.type === 'script') {
      const editBtn = document.createElement('button');
      editBtn.className = 'tree-icon-btn';
      editBtn.textContent = '📝';
      editBtn.title = 'Editar script';
      editBtn.addEventListener('click', async () => {
        const result = await showScriptEditor({ name: item.name, command: item.command });
        if (!result) return;
        item.name = result.name;
        item.command = result.command;
        renderAll();
      });
      row.appendChild(editBtn);
    }

    // Subir/bajar se quedan aunque se pueda arrastrar: para moverse un puesto
    // son mas precisos que apuntar con el raton, y funcionan con teclado. Se
    // deshabilitan en los extremos en vez de dejarlos sin efecto, para que
    // quede claro por que no hacen nada.
    const upBtn = document.createElement('button');
    upBtn.className = 'tree-icon-btn';
    upBtn.textContent = '▲';
    upBtn.title = 'Subir';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => {
      [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
      renderAll();
    });
    row.appendChild(upBtn);

    const downBtn = document.createElement('button');
    downBtn.className = 'tree-icon-btn';
    downBtn.textContent = '▼';
    downBtn.title = 'Bajar';
    downBtn.disabled = idx === items.length - 1;
    downBtn.addEventListener('click', () => {
      [items[idx], items[idx + 1]] = [items[idx + 1], items[idx]];
      renderAll();
    });
    row.appendChild(downBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'tree-del';
    delBtn.textContent = '🗑️';
    delBtn.title = 'Quitar';
    delBtn.addEventListener('click', () => {
      if (isFolder && item.items && item.items.length > 0) {
        if (!confirm(`"${item.name}" tiene ${item.items.length} elemento(s) dentro. ¿Eliminar de todos modos?`)) return;
      }
      items.splice(idx, 1);
      renderAll();
    });
    row.appendChild(delBtn);

    container.appendChild(row);

    if (isFolder && !isCollapsed) {
      const sub = document.createElement('div');
      container.appendChild(sub);
      renderTree(item.items, sub, depth + 1);

      const actions = makeActionsRow(item.items);
      actions.style.marginLeft = `${(depth + 1) * 18}px`;
      container.appendChild(actions);
    }
  });
}

// Donde cae el item segun la altura del puntero sobre la fila: las carpetas
// tienen tres bandas (encima / dentro / debajo) y el resto dos. Asi reordenar
// y meter/sacar de carpetas es el mismo gesto, sin teclas ni modos.
function dropZone(e, row, item) {
  const rect = row.getBoundingClientRect();
  const p = (e.clientY - rect.top) / rect.height;
  if (item.type === 'folder') return p < 0.3 ? 'before' : p > 0.7 ? 'after' : 'inside';
  return p < 0.5 ? 'before' : 'after';
}

function attachDrag(row, items, item) {
  row.addEventListener('dragstart', (e) => {
    dragSrc = { items, item };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.name);
    row.classList.add('dragging');
  });

  // Un drop valido ya ha vuelto a pintar el arbol y esta fila ya no existe;
  // esto limpia el caso contrario (soltar fuera, o cancelar con Escape).
  row.addEventListener('dragend', () => {
    dragSrc = null;
    row.classList.remove('dragging');
    delete row.dataset.drop;
  });

  row.addEventListener('dragover', (e) => {
    if (!dragSrc) return; // arrastre de ficheros: lo lleva el drop de ventana
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    row.dataset.drop = dropZone(e, row, item);
  });
  row.addEventListener('dragleave', () => delete row.dataset.drop);

  row.addEventListener('drop', (e) => {
    if (!dragSrc) return;
    e.preventDefault();
    e.stopPropagation();
    const zone = dropZone(e, row, item);
    // El indice de origen se busca aqui y no al empezar a arrastrar: guardado
    // desde el dragstart, cualquier repintado por el camino lo dejaria
    // apuntando a otro item y el movimiento saldria mal en silencio.
    const from = dragSrc.items.indexOf(dragSrc.item);
    const error = from === -1 ? null : moveTreeItem(dragSrc.items, from, items, item, zone, MAX_ITEMS);
    dragSrc = null;
    if (error) {
      delete row.dataset.drop;
      setStatus(error, true);
      return;
    }
    if (zone === 'inside') collapsed.delete(item.id); // que se vea donde cayo
    renderAll();
  });
}

// Todos los "+ Anadir" pasan por aqui, asi el tope se aplica en un solo sitio.
function makeActionsRow(targetItems) {
  const actions = document.createElement('div');
  actions.className = 'tree-actions';

  actions.appendChild(makeAddButton(targetItems, '+ Añadir programa', () => openPicker(targetItems)));

  actions.appendChild(
    makeAddButton(targetItems, '+ Añadir enlace', async () => {
      const name = await showPrompt('Nombre del enlace:');
      if (!name) return;
      let url = await showPrompt('URL, o ruta de una carpeta del equipo:', 'https://');
      if (!url || url === 'https://') return;
      // Una ruta de Windows (D:\Cosas) o un recurso de red (\\servidor) se
      // guarda tal cual: la abre el explorador. Al resto se le pone https://.
      const isLocalPath = /^[a-z]:[\\/]|^\\\\/i.test(url);
      if (!isLocalPath && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      const link = { id: newId(), type: 'link', name, url };
      targetItems.push(link);
      renderAll();
      // El icono de la web se busca en segundo plano: no se espera a el para
      // mostrar el enlace, y si no aparece se queda el icono por defecto.
      if (/^https?:\/\//i.test(url)) {
        window.nimbo.fetchFavicon(url).then((res) => {
          if (res.ok && !link.icon) {
            link.icon = res.dataUrl;
            renderAll();
          }
        });
      }
    })
  );

  actions.appendChild(
    makeAddButton(targetItems, '+ Añadir script', async () => {
      const result = await showScriptEditor();
      if (!result) return;
      targetItems.push({ id: newId(), type: 'script', name: result.name, command: result.command });
      renderAll();
    })
  );

  actions.appendChild(
    makeAddButton(targetItems, '+ Añadir carpeta', async () => {
      const name = await showPrompt('Nombre de la carpeta:');
      if (!name) return;
      targetItems.push({ id: newId(), type: 'folder', name, items: [] });
      renderAll();
    })
  );

  const count = document.createElement('span');
  count.className = 'items-count' + (targetItems.length >= MAX_ITEMS ? ' full' : '');
  count.textContent = `${targetItems.length}/${MAX_ITEMS}`;
  actions.appendChild(count);
  return actions;
}

function makeAddButton(targetItems, label, onClick) {
  const btn = document.createElement('button');
  btn.className = 'small-btn';
  btn.textContent = label;
  if (targetItems.length >= MAX_ITEMS) {
    btn.disabled = true;
    btn.title = `Máximo ${MAX_ITEMS} elementos por nivel. Quita alguno o usa una carpeta.`;
  } else {
    btn.addEventListener('click', onClick);
  }
  return btn;
}

// --- Captura de atajo de teclado ---

function eventToAccelerator(e) {
  const parts = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');

  const key = e.key;
  if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(key)) return null;

  let keyName;
  if (key === ' ') keyName = 'Space';
  else if (key.length === 1) keyName = key.toUpperCase();
  else {
    const map = {
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      Escape: 'Escape',
      Enter: 'Return',
      Backspace: 'Backspace',
      Delete: 'Delete',
      Tab: 'Tab',
    };
    keyName = map[key] || key;
  }

  if (parts.length === 0) return null; // exige al menos un modificador
  parts.push(keyName);
  return parts.join('+');
}

// Un atajo puede estar mal de dos formas distintas y solo una la sabemos sin
// preguntar a Windows: que lo use otra rueda o elemento nuestro. Para lo demas (que lo
// tenga cogido otra aplicacion) no hay API de consulta, asi que el proceso
// principal lo comprueba intentando registrarlo de verdad.
async function shortcutProblem(owner, accel) {
  const clash = shortcutClash(wheels, accel, owner.id);
  if (clash) return `"${accel}" ya lo usa ${clash}.`;
  const free = await window.nimbo.checkShortcut(accel);
  if (!free) return `"${accel}" está ocupado por otra aplicación (o Windows no lo permite).`;
  return null;
}

// `owner` es una rueda o un elemento: los dos guardan su atajo en `.shortcut`.
// `idleText` es lo que dice el boton cuando no se esta capturando y no hay
// atajo; el de una rueda es un texto largo y el de un elemento un icono.
function startCapture(owner, btn, idleText = '(sin asignar) — click para asignar') {
  const idle = () => owner.shortcut || idleText;
  btn.textContent = 'Pulsa una combinación... (Esc cancela, Supr quita)';
  btn.classList.add('capturing');

  const handler = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      cleanup();
      btn.textContent = idle();
      return;
    }
    // Sin modificadores, Supr o Retroceso quitan el atajo (con modificador
    // serian la combinacion Ctrl+Supr, que es otra cosa).
    if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      cleanup();
      owner.shortcut = '';
      setStatus('');
      renderAll();
      return;
    }
    const accel = eventToAccelerator(e);
    if (!accel) return; // solo se pulsaron modificadores, sigue esperando
    cleanup();

    btn.textContent = `Comprobando ${accel}...`;
    const problem = accel === owner.shortcut ? null : await shortcutProblem(owner, accel);
    if (problem) {
      btn.textContent = idle();
      setStatus(problem, true);
      return;
    }

    owner.shortcut = accel;
    setStatus('');
    renderAll();
  };

  function cleanup() {
    btn.classList.remove('capturing');
    window.removeEventListener('keydown', handler, true);
  }

  window.addEventListener('keydown', handler, true);
}

// --- Picker de programas (escaneo perezoso) ---

// Abrir el picker ya no dispara el escaneo: recorrer todo el menu Inicio
// tarda varios segundos y casi nunca hace falta, porque normalmente ya sabes
// que programa quieres. El escaneo es ahora una opcion mas, bajo peticion.
function openPicker(targetItems) {
  pickerTargetItems = targetItems;
  document.getElementById('picker-overlay').hidden = false;
  document.getElementById('picker-note').textContent = '';
  const searchInput = document.getElementById('picker-search');
  searchInput.value = '';
  searchInput.disabled = !scannedAppsCache;

  if (scannedAppsCache) {
    document.getElementById('picker-empty').hidden = true;
    renderPickerList('');
    searchInput.focus();
  } else {
    document.getElementById('picker-empty').hidden = false;
    document.getElementById('picker-list').innerHTML = '';
  }
}

async function runScan() {
  const listEl = document.getElementById('picker-list');
  document.getElementById('picker-empty').hidden = true;
  if (scannedAppsCache) {
    // Ya escaneado en esta sesion: no repetimos los segundos de espera. Para
    // ver programas instalados despues, se reabre la ventana de ajustes.
    renderPickerList(document.getElementById('picker-search').value);
    return;
  }
  listEl.textContent = 'Escaneando programas instalados...';
  try {
    scannedAppsCache = await window.nimbo.scanApps();
  } catch (err) {
    listEl.textContent = 'No se pudo escanear los programas instalados.';
    console.error(err);
    return;
  }
  const searchInput = document.getElementById('picker-search');
  searchInput.disabled = false;
  renderPickerList('');
  searchInput.focus();
}

// Anade un programa ya resuelto por el proceso principal. Devuelve true si
// ha entrado. Es el punto comun de examinar / pegar / arrastrar.
function addResolvedApp(targetItems, result) {
  if (!result) return false; // el usuario ha cancelado el dialogo
  if (result.error) {
    setStatus(result.error, true);
    return false;
  }
  if (targetItems.length >= MAX_ITEMS) {
    setStatus(`Este nivel ya tiene el máximo de ${MAX_ITEMS} elementos.`, true);
    return false;
  }
  if (targetItems.some((it) => it.type === 'app' && it.execPath === result.app.execPath)) {
    setStatus(`"${result.app.name}" ya está en este nivel.`, true);
    return false;
  }
  targetItems.push({ id: newId(), type: 'app', ...result.app, toggleClose: true });
  renderAll();
  setStatus(`Añadido "${result.app.name}".`);
  return true;
}

function renderPickerList(filter) {
  if (!scannedAppsCache) return; // el escaneo aun no ha terminado
  const listEl = document.getElementById('picker-list');
  listEl.innerHTML = '';
  const f = filter.trim().toLowerCase();
  const filtered = scannedAppsCache.filter((a) => a.name.toLowerCase().includes(f));

  if (filtered.length === 0) {
    listEl.textContent = 'Sin resultados.';
    return;
  }

  filtered.forEach((a) => {
    const already = pickerTargetItems.some((it) => it.type === 'app' && it.execPath === a.execPath);
    const item = document.createElement('div');
    item.className = 'picker-item' + (already ? ' added' : '');

    const img = document.createElement('img');
    img.src = a.icon || '';
    item.appendChild(img);

    const span = document.createElement('span');
    span.textContent = a.name + (already ? ' ✓' : '');
    item.appendChild(span);

    item.addEventListener('click', () => {
      if (already) {
        const idx = pickerTargetItems.findIndex((it) => it.type === 'app' && it.execPath === a.execPath);
        if (idx !== -1) pickerTargetItems.splice(idx, 1);
      } else {
        if (pickerTargetItems.length >= MAX_ITEMS) {
          document.getElementById('picker-note').textContent =
            `Este nivel ya tiene el máximo de ${MAX_ITEMS} elementos.`;
          return;
        }
        pickerTargetItems.push({
          id: newId(),
          type: 'app',
          name: a.name,
          execPath: a.execPath,
          icon: a.icon,
          args: a.args || '',
          toggleClose: true,
        });
      }
      renderPickerList(document.getElementById('picker-search').value);
      renderAll();
    });

    listEl.appendChild(item);
  });
}

document.getElementById('picker-scan').addEventListener('click', runScan);

document.getElementById('picker-browse').addEventListener('click', async () => {
  const result = await window.nimbo.pickAppFile();
  if (addResolvedApp(pickerTargetItems, result)) {
    document.getElementById('picker-overlay').hidden = true;
  }
});

document.getElementById('picker-paste').addEventListener('click', async () => {
  const raw = await showPrompt('Pega la ruta del programa (.exe o .lnk):');
  if (!raw) return;
  const result = await window.nimbo.appFromPath(raw);
  if (addResolvedApp(pickerTargetItems, result)) {
    document.getElementById('picker-overlay').hidden = true;
  }
});

document.getElementById('picker-search').addEventListener('input', (e) => renderPickerList(e.target.value));
document.getElementById('picker-close').addEventListener('click', () => {
  document.getElementById('picker-overlay').hidden = true;
});
document.getElementById('picker-overlay').addEventListener('click', (e) => {
  if (e.target.id === 'picker-overlay') document.getElementById('picker-overlay').hidden = true;
});

// --- Añadir rueda / Guardar ---

document.getElementById('add-wheel').addEventListener('click', async () => {
  const name = await showPrompt('Nombre de la nueva rueda:', 'Nueva rueda');
  if (!name) return;
  const w = { id: newId(), name, shortcut: '', items: [] };
  wheels.push(w);
  selectedWheelId = w.id;
  renderAll();
});

// Importar no guarda nada: la rueda entra como una mas, sin atajo, y se
// aplica con Guardar todo como cualquier otro cambio. Asi se puede mirar
// antes (y descartar cerrando sin guardar).
document.getElementById('import-wheel').addEventListener('click', async () => {
  const res = await window.nimbo.importWheels(wheels.map((w) => w.name));
  if (!res || res.cancelled) return;
  if (res.error) {
    setStatus(res.error, true);
    return;
  }
  wheels.push(...res.wheels);
  selectedWheelId = res.wheels[0].id;
  await refreshMissing();
  renderAll();
  const names = res.wheels.map((w) => `"${w.name}"`).join(', ');
  if (res.skipped > 0) {
    setStatus(`Importada ${names}, pero ${res.skipped} elemento(s) del archivo no eran válidos y se han saltado. Pulsa Guardar todo para aplicarla.`, true);
  } else {
    setStatus(`Importada ${names}. Asígnale un atajo y pulsa Guardar todo.`);
  }
});

async function saveWheels() {
  // Los duplicados los sabemos sin salir de aqui, asi que ni guardamos: si lo
  // hicieramos, la segunda rueda con el atajo repetido se quedaria muda.
  const dup = firstDuplicateShortcut(wheels);
  if (dup) {
    setStatus(`No guardado: "${dup.accelerator}" está repetido en ${dup.a} y ${dup.b}.`, true);
    return;
  }

  const { failed, error } = await window.nimbo.saveWheelsConfig(wheels);
  if (error) {
    setStatus(error, true);
    return;
  }
  // Aunque algun atajo no se haya registrado, en disco ya esta: la ventana se
  // puede cerrar sin perder nada y no hay que avisar de cambios pendientes.
  savedSnapshot = JSON.stringify(wheels);
  syncDirty();
  if (failed.length > 0) {
    const list = failed.map((f) => `"${f.shortcut}" (${f.what})`).join(', ');
    setStatus(`Guardado, pero estos atajos no se han podido registrar: ${list}`, true);
  } else {
    setStatus('Guardado ✓ (atajos actualizados)');
  }
}

document.getElementById('save').addEventListener('click', saveWheels);

// Ctrl+S. La captura de atajos se traga el teclado mientras esta activa (su
// listener va en fase de captura), asi que no se dispara sin querer al asignar
// un atajo que lleve Ctrl+S.
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveWheels();
  }
});

// --- Arrastrar y soltar ---

// Donde cae lo que sueltas: si el selector esta abierto, en el nivel que
// estuvieras editando (puede ser una carpeta); si no, en la raiz de la rueda
// seleccionada. Cualquier otra cosa seria adivinar.
function dropTarget() {
  const pickerOpen = !document.getElementById('picker-overlay').hidden;
  if (pickerOpen && pickerTargetItems) return { items: pickerTargetItems, name: 'este nivel' };
  const wheel = wheels.find((w) => w.id === selectedWheelId);
  return wheel ? { items: wheel.items, name: `la rueda "${wheel.name}"` } : null;
}

const dropOverlay = document.getElementById('drop-overlay');
// dragenter y dragleave saltan tambien al pasar por encima de cada elemento
// hijo, asi que contamos entradas y salidas en vez de fiarnos de una sola.
let dragDepth = 0;

function hideDropOverlay() {
  dragDepth = 0;
  dropOverlay.hidden = true;
}

// Solo nos interesa lo que viene de fuera (ficheros del explorador). El
// arrastre interno del arbol lo gestionan las propias filas.
const isFileDrag = (e) => Array.from(e.dataTransfer.types).includes('Files');

window.addEventListener('dragenter', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth++;
  const target = dropTarget();
  if (!target) dropOverlay.textContent = 'Crea una rueda antes de añadir programas.';
  else if (target.items.length >= MAX_ITEMS) dropOverlay.textContent = `${target.name} ya tiene el máximo de ${MAX_ITEMS} elementos.`;
  else dropOverlay.textContent = `Suelta para añadir a ${target.name}`;
  dropOverlay.hidden = false;
});

window.addEventListener('dragover', (e) => {
  if (isFileDrag(e)) e.preventDefault();
});

window.addEventListener('dragleave', (e) => {
  if (!isFileDrag(e)) return;
  if (--dragDepth <= 0) hideDropOverlay();
});

window.addEventListener('drop', async (e) => {
  if (!isFileDrag(e)) return;
  // Sin esto, Electron navegaria la ventana al fichero soltado y perderias
  // los cambios sin guardar.
  e.preventDefault();
  hideDropOverlay();

  const target = dropTarget();
  if (!target) {
    setStatus('Crea una rueda antes de añadir programas.', true);
    return;
  }

  const paths = Array.from(e.dataTransfer.files).map((f) => window.nimbo.pathForFile(f));
  if (paths.length === 0) return;

  let added = 0;
  for (const filePath of paths) {
    if (addResolvedApp(target.items, await window.nimbo.appFromPath(filePath))) added++;
  }
  if (paths.length > 1) setStatus(`Añadidos ${added} de ${paths.length}.`, added === 0);
});

init();
