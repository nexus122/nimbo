let wheelName = '';
let stack = []; // pila de arrays de items: cada push() es entrar en una carpeta
let slices = []; // los elementos DOM del nivel actual, en el mismo orden que los items
let selected = -1; // indice seleccionado con el teclado; -1 = nada seleccionado
let sweepEl = null; // el sector de luz que sigue a la seleccion
let searching = false; // escribiendo una busqueda: el anillo se atenua y manda la lista de resultados
let results = []; // resultados de la busqueda (ver search.js), mejor primero
let resultSel = 0; // el resultado resaltado con el teclado
// Angulo acumulado, no normalizado a 0-360: asi el sector siempre gira por el
// camino corto. Con el angulo crudo, saltar del ultimo item al primero daria
// una vuelta entera hacia atras.
let sweepAngle = 0;

// Cuanto esperamos, al pulsar un numero, antes de abrir. Lo justo para que el
// sector llegue a su sitio: si lanzamos en el mismo fotograma la ventana se
// oculta antes de pintar y no hay ninguna confirmacion de que has acertado.
const CONFIRM_MS = 110;

async function init() {
  document.documentElement.dataset.theme = await window.nimbo.getTheme();
  // Escalamos el diseno completo en vez de recalcular la geometria: asi el
  // anillo, los iconos, las etiquetas y el sector de luz no pueden quedar a
  // escalas distintas entre si.
  document.documentElement.style.setProperty('--wheel-scale', (await window.nimbo.getWheelSize()) / 480);
  // Sin ninguna rueda configurada se pinta igual que una rueda vacia: el
  // centro sigue siendo el engranaje que abre los ajustes, que es lo unico
  // que se puede hacer en los dos casos.
  const wheel = await window.nimbo.getActiveWheel();
  wheelName = wheel ? wheel.name || '' : '';
  stack = [wheel && Array.isArray(wheel.items) ? wheel.items : []];
  renderLevel();
}

// Abre un item. Comparten camino el click y el Enter del teclado, para que
// las dos formas de navegar no se puedan desincronizar.
function activate(item) {
  if (item.type === 'folder') {
    stack.push(Array.isArray(item.items) ? item.items : []);
    renderLevel();
  } else if (item.type === 'script') {
    window.nimbo.runScript(item.command);
  } else if (item.type === 'link') {
    window.nimbo.openLink(item.url);
  } else {
    window.nimbo.launchApp(item.execPath, item.toggleClose !== false, item.args);
  }
}

function goBack() {
  if (stack.length > 1) {
    stack.pop();
    renderLevel();
  } else {
    window.nimbo.closeRadial();
  }
}

// Avanza `current` hasta apuntar a `target` por el camino mas corto. Devuelve
// un angulo acumulado (puede salirse de 0-360 a proposito), para que el sector
// nunca de la vuelta larga al saltar del ultimo item al primero.
function shortestAngle(current, target) {
  return current + ((((target - current) % 360) + 540) % 360) - 180;
}

// Angulo donde empieza el sector del item `index`, medido como lo mide
// conic-gradient: 0 grados a las 12 y creciendo en sentido horario. Los items
// se colocan con el mismo criterio (el 0 arriba), asi que basta con retroceder
// medio sector para quedar centrado debajo del item.
function sectorStart(index, total) {
  return (index / total) * 360 - 180 / total;
}

function select(index) {
  slices.forEach((el, i) => el.classList.toggle('selected', i === index));
  selected = index;
  if (!sweepEl) return;
  const n = slices.length;
  if (index === -1 || n === 0) {
    sweepEl.style.opacity = '0';
    return;
  }
  // El item i esta centrado en (i/n)*360 - 90; el sector se abre medio ancho
  // antes para quedar centrado debajo.
  const size = 360 / n;
  sweepAngle = shortestAngle(sweepAngle, sectorStart(index, n));
  sweepEl.style.setProperty('--sweep-from', `${sweepAngle}deg`);
  sweepEl.style.setProperty('--sweep-size', `${size}deg`);
  sweepEl.style.opacity = '1';
}

// Siguiente indice al moverse por el anillo. Da la vuelta por los extremos
// (es un circulo, no una lista) y si no hay nada seleccionado entra por el
// primero o por el ultimo segun la direccion. Devuelve -1 si no hay items.
function nextIndex(current, step, total) {
  if (total === 0) return -1;
  if (current === -1) return step > 0 ? 0 : total - 1;
  return (((current + step) % total) + total) % total;
}

function move(step) {
  const next = nextIndex(selected, step, slices.length);
  if (next !== -1) select(next);
}

function renderLevel() {
  const wheelEl = document.getElementById('wheel');
  wheelEl.innerHTML = '';
  wheelEl.classList.remove('searching');
  searching = false; // repintar el nivel tira el panel de busqueda
  slices = [];
  selected = -1;

  const ring = document.createElement('div');
  ring.className = 'ring';
  wheelEl.appendChild(ring);

  sweepEl = document.createElement('div');
  sweepEl.className = 'sweep';
  wheelEl.appendChild(sweepEl);

  const items = stack[stack.length - 1];
  const isRoot = stack.length === 1;

  const title = document.createElement('div');
  title.id = 'wheel-title';
  title.textContent = wheelName;
  wheelEl.appendChild(title);

  const center = document.createElement('div');
  center.id = 'center';
  center.textContent = isRoot ? '⚙' : '⬅';
  center.title = isRoot ? 'Configurar' : 'Atrás';
  center.addEventListener('click', () => {
    if (isRoot) {
      window.nimbo.openSettings();
    } else {
      stack.pop();
      renderLevel();
    }
  });
  wheelEl.appendChild(center);

  const radius = 170;
  const cx = 240;
  const cy = 240;
  const n = items.length;

  items.forEach((item, i) => {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);

    const slice = document.createElement('div');
    const view = iconView(item);
    // El hueco con emoji lleva la clase 'folder' (fondo y tamano propios), sea
    // del tipo que sea: un programa con emoji propio se pinta igual que un enlace.
    slice.className = 'slice' + (view.kind === 'emoji' ? ' folder' : '');
    slice.style.left = `${x}px`;
    slice.style.top = `${y}px`;

    if (view.kind === 'emoji') {
      const iconEl = document.createElement('div');
      iconEl.className = 'folder-icon';
      iconEl.textContent = view.value;
      slice.appendChild(iconEl);
    } else {
      const img = document.createElement('img');
      img.src = view.value;
      slice.appendChild(img);
    }

    slice.addEventListener('click', () => activate(item));
    // El raton manda sobre la seleccion del teclado, para que el resaltado no
    // se quede en un sitio distinto de donde esta el puntero.
    slice.addEventListener('mouseenter', () => select(i));

    const label = document.createElement('div');
    label.className = 'label';
    // El numero de atajo solo tiene sentido hasta el 9.
    if (i < 9) {
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = i + 1;
      label.appendChild(key);
    }
    const nameEl = document.createElement('span');
    nameEl.textContent = item.name;
    label.appendChild(nameEl);
    slice.appendChild(label);

    wheelEl.appendChild(slice);
    slices.push(slice);
  });

  if (n === 0) {
    const hint = document.createElement('div');
    hint.id = 'hint';
    hint.textContent = isRoot ? 'Vacío. Click en ⚙ para añadir programas.' : 'Carpeta vacía.';
    wheelEl.appendChild(hint);
  } else {
    select(0);
  }
}

// --- Busqueda ---
// Escribir una letra con la rueda abierta busca en TODA la rueda, no solo en
// el nivel visible (ver search.js). Los numeros siguen siendo atajos del anillo
// y no abren la busqueda: dentro de ella si se escriben, porque "7zip" existe.

// Teclas que arrancan la busqueda: un caracter imprimible que no sea atajo.
// El espacio activa el elemento seleccionado y 1-9 los abren, asi que no.
function isSearchKey(e) {
  return e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ' && !(e.key >= '1' && e.key <= '9');
}

function startSearch(firstChar) {
  if (flattenItems(stack[0]).length === 0) return; // rueda vacia: nada que buscar
  const wheelEl = document.getElementById('wheel');
  wheelEl.classList.add('searching');
  searching = true;

  const panel = document.createElement('div');
  panel.id = 'search';
  const input = document.createElement('input');
  input.id = 'search-input';
  input.placeholder = 'Buscar…';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.addEventListener('input', runSearch);
  const list = document.createElement('div');
  list.id = 'search-results';
  panel.append(input, list);
  wheelEl.appendChild(panel);

  input.value = firstChar;
  input.focus();
  runSearch();
}

function exitSearch() {
  const panel = document.getElementById('search');
  if (panel) panel.remove();
  document.getElementById('wheel').classList.remove('searching');
  searching = false;
  results = [];
}

function runSearch() {
  results = searchItems(stack[0], document.getElementById('search-input').value);
  resultSel = 0;
  renderResults();
}

function renderResults() {
  const list = document.getElementById('search-results');
  list.innerHTML = '';
  if (results.length === 0) {
    const empty = document.createElement('div');
    empty.id = 'search-empty';
    empty.textContent = 'Nada coincide.';
    list.appendChild(empty);
    return;
  }
  results.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'result' + (i === resultSel ? ' selected' : '');
    const view = iconView(r.item);
    const icon = document.createElement(view.kind === 'image' ? 'img' : 'span');
    icon.className = 'result-icon';
    if (view.kind === 'image') icon.src = view.value;
    else icon.textContent = view.value;
    const name = document.createElement('span');
    name.className = 'result-name';
    name.textContent = r.item.name;
    // Donde esta: las carpetas por las que hay que pasar, o que es una carpeta.
    const hint = document.createElement('span');
    hint.className = 'result-hint';
    hint.textContent = r.item.type === 'folder' ? 'carpeta' : r.parents.map((p) => p.name).join(' › ');
    row.append(icon, name, hint);
    row.addEventListener('mouseenter', () => {
      resultSel = i;
      list.querySelectorAll('.result').forEach((el, j) => el.classList.toggle('selected', j === i));
    });
    row.addEventListener('click', () => activateResult(i));
    list.appendChild(row);
  });
}

function moveResult(step) {
  if (results.length === 0) return;
  resultSel = (((resultSel + step) % results.length) + results.length) % results.length;
  renderResults();
}

function activateResult(index) {
  const r = results[index];
  if (!r) return;
  if (r.item.type === 'folder') {
    // Abrir una carpeta desde un resultado: se reconstruye la pila entera, para
    // que "atras" suba por las carpetas por las que se habria llegado a mano.
    stack = stackFor(stack[0], r);
    renderLevel();
  } else {
    activate(r.item);
  }
}

function onSearchKeydown(e) {
  const input = document.getElementById('search-input');
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      moveResult(1);
      break;
    case 'ArrowUp':
      e.preventDefault();
      moveResult(-1);
      break;
    case 'Tab':
      e.preventDefault();
      moveResult(e.shiftKey ? -1 : 1);
      break;
    case 'Enter':
      e.preventDefault();
      activateResult(resultSel);
      break;
    case 'Escape':
      // Primero se sale de la busqueda; otro Escape ya cierra la rueda.
      e.preventDefault();
      exitSearch();
      break;
    case 'Backspace':
      if (input.value === '') {
        e.preventDefault();
        exitSearch();
      }
      break;
  }
  // El resto de teclas escriben en el campo: no se tocan.
}

function onKeydown(e) {
  if (searching) {
    onSearchKeydown(e);
    return;
  }
  if (isSearchKey(e)) {
    e.preventDefault(); // el caracter ya lo pone startSearch en el campo, no dos veces
    startSearch(e.key);
    return;
  }

  // Atajos numericos: 1-9 abren directamente ese item. Es la via mas rapida y
  // por eso el numero va escrito en la etiqueta.
  if (e.key >= '1' && e.key <= '9') {
    const items = stack[stack.length - 1] || [];
    const i = Number(e.key) - 1;
    if (i < items.length) {
      e.preventDefault();
      select(i);
      setTimeout(() => activate(items[i]), CONFIRM_MS);
    }
    return;
  }

  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      e.preventDefault();
      move(1);
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
      e.preventDefault();
      move(-1);
      break;
    case 'Tab':
      e.preventDefault();
      move(e.shiftKey ? -1 : 1);
      break;
    case 'Enter':
    case ' ':
      e.preventDefault();
      if (selected !== -1) activate(stack[stack.length - 1][selected]);
      break;
    case 'Escape':
    case 'Backspace':
      e.preventDefault();
      goBack();
      break;
  }
}

// En el navegador arrancamos; requerido desde node (test_radial.js) solo
// exponemos las funciones puras, sin tocar el DOM que alli no existe.
if (typeof document === 'undefined') {
  module.exports = { nextIndex, shortestAngle, sectorStart };
} else {
  document.addEventListener('keydown', onKeydown);
  init();
}
