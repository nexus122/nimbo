// Busqueda dentro de la rueda: escribes y salen los elementos de TODA la rueda
// (no solo del nivel que estas viendo) que coinciden. Sin DOM, para poder
// probarla con node a secas (test_search.js). radial.js la carga con un
// <script> antes que a si mismo, asi que aqui son funciones globales.
//
// Por que existe: la rueda tiene un maximo de 8 elementos por nivel, asi que lo
// que no cabe va en carpetas, y llegar a algo de la segunda carpeta son dos
// pasos de navegacion. Escribir dos letras es uno.

// Minusculas y sin tildes: se escribe "camara" y se encuentra "Cámara".
function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Todos los elementos de un arbol, con la cadena de carpetas que hay que
// recorrer para llegar a ellos. `parents` guarda los propios objetos carpeta
// (y no solo sus nombres) porque abrir una carpeta desde un resultado exige
// reconstruir la pila de niveles de la rueda.
function flattenItems(items, parents = []) {
  const out = [];
  (items || []).forEach((item) => {
    if (!item || !item.name) return;
    out.push({ item, parents });
    if (item.type === 'folder' && Array.isArray(item.items)) out.push(...flattenItems(item.items, [...parents, item]));
  });
  return out;
}

// De 0 (no coincide) a 100. Cuanto mas al principio y mas entero coincida, mas
// alto: asi "co" pone "Code" por delante de "Discord" (que solo lo lleva
// dentro). Las iniciales ("vsc" -> Visual Studio Code) puntuan casi como el
// comienzo de una palabra, porque es como mucha gente nombra los programas.
function scoreText(text, query) {
  const t = normalize(text);
  if (!t || !query) return 0;
  if (t === query) return 100;
  if (t.startsWith(query)) return 90;
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(query))) return 70;
  if (query.length >= 2 && words.map((w) => w[0]).join('').startsWith(query)) return 65;
  if (t.includes(query)) return 50;
  return 0;
}

// Lo que tiene ademas del nombre y puede buscarse: las carpetas por las que
// hay que pasar (escribir "juegos" lista lo que hay en la carpeta Juegos) y,
// en un enlace, su direccion.
function secondaryText(entry) {
  const trail = entry.parents.map((p) => p.name).join(' ');
  return entry.item.type === 'link' ? `${trail} ${entry.item.url || ''}` : trail;
}

// Los mejores resultados para lo escrito. Cada palabra de la busqueda tiene que
// coincidir con algo (nombre o, peor puntuado, carpetas/URL), y el orden final
// pone antes lo que coincide mejor, y a igualdad lo menos profundo y lo que
// va antes en la rueda.
function searchItems(rootItems, query, limit = 6) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const flat = flattenItems(rootItems);
  const results = [];
  flat.forEach((entry, order) => {
    const secondary = secondaryText(entry);
    let total = 0;
    for (const token of tokens) {
      const inName = scoreText(entry.item.name, token);
      // Fuera del nombre vale poco: es para desempatar y para encontrar por
      // carpeta, no para que una URL le gane a un nombre.
      const elsewhere = Math.min(30, scoreText(secondary, token));
      const best = Math.max(inName, elsewhere);
      if (best === 0) return; // una palabra sin coincidencia descarta el elemento
      total += best;
    }
    results.push({ ...entry, score: total / tokens.length, order });
  });
  results.sort((a, b) => b.score - a.score || a.parents.length - b.parents.length || a.order - b.order);
  return results.slice(0, limit);
}

// La pila de niveles de la rueda para mostrar el contenido de `item` (una
// carpeta) abierta desde un resultado: raiz, cada carpeta del camino, y la
// propia.
function stackFor(rootItems, entry) {
  return [rootItems, ...entry.parents.map((p) => p.items), entry.item.items || []];
}

if (typeof module !== 'undefined') module.exports = { normalize, flattenItems, scoreText, searchItems, stackFor };
