// Busca el icono de una web y lo devuelve como data-URL (el formato en el que
// Nimbo guarda cualquier icono propio, ver iconView.js). Separado de main.js,
// y sin importar electron, para probarlo con node a secas (test_favicon.js).
//
// Se lee la propia pagina en busca de <link rel="icon"> y no se pregunta a un
// servicio de favicons de terceros: asi la web que enlazas no se entera de
// nadie mas, y a cambio no hay que mandarle a nadie la lista de tus enlaces.

const { fetchIconAsDataUrl } = require('./iconFetch');

const PAGE_TIMEOUT_MS = 6000;
const MAX_PAGE_BYTES = 300 * 1024;
const MAX_TRIES = 4;

// Atributos de una etiqueta <link ...>, en minusculas. Sin parser de HTML: lo
// unico que se busca son <link> y sus atributos, y una expresion regular
// aguanta bien el HTML real (comillas simples, dobles o ninguna).
function attributes(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

// Lado en pixeles que dice tener un icono (sizes="32x32"). 'any' es un SVG:
// escala a lo que sea, asi que se trata como grande.
function declaredSize(sizes) {
  if (!sizes) return 0;
  if (/\bany\b/i.test(sizes)) return 256;
  const nums = [...sizes.matchAll(/(\d+)x(\d+)/gi)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 0;
}

// Las URLs de icono que declara la pagina, de mejor a peor, mas /favicon.ico
// al final por si no declara ninguna. Mejor = el mas grande: se dibujan a 40 px
// en la rueda y uno de 16 sale borroso. El apple-touch-icon suele ser el mejor
// (180 px) y por eso va primero cuando existe. Pura: recibe el HTML ya leido.
function iconCandidates(html, baseUrl) {
  const found = [];
  for (const tag of String(html || '').match(/<link\b[^>]*>/gi) || []) {
    const a = attributes(tag);
    if (!a.href) continue;
    const rel = (a.rel || '').toLowerCase().split(/\s+/);
    const isTouch = rel.includes('apple-touch-icon');
    if (!isTouch && !rel.includes('icon')) continue; // mask-icon, stylesheet...
    let url;
    try {
      url = new URL(a.href, baseUrl);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue; // data: y compania, no
    const isSvg = /\.svg$/i.test(url.pathname) || /svg/i.test(a.type || '');
    const size = declaredSize(a.sizes) || (isTouch ? 180 : isSvg ? 128 : 32);
    found.push({ href: url.href, score: size + (isTouch ? 1000 : 0) });
  }
  found.sort((x, y) => y.score - x.score);
  const urls = [...new Set(found.map((f) => f.href))];
  const fallback = new URL('/favicon.ico', baseUrl).href;
  if (!urls.includes(fallback)) urls.push(fallback);
  return urls;
}

// Lee el principio de la pagina, o null si no hay forma. Un fallo aqui no es
// un fallo del icono: todavia queda /favicon.ico.
async function fetchPageHtml(url, fetchImpl) {
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), redirect: 'follow' });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type && !type.includes('html')) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return { html: buffer.subarray(0, MAX_PAGE_BYTES).toString('utf8'), finalUrl: res.url || url.href };
  } catch {
    return null;
  }
}

// Devuelve { ok: true, dataUrl } o { ok: false, error }. Nunca lanza.
async function fetchFavicon(rawUrl, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Eso no parece una URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'Solo se puede buscar el icono de una web (http:// o https://).' };
  }

  const page = await fetchPageHtml(url, fetchImpl);
  // Tras una redireccion (acortadores, dominio sin www), los iconos relativos
  // cuelgan del sitio al que se llego, no del que se escribio.
  const base = page ? page.finalUrl : url.href;
  const candidates = iconCandidates(page ? page.html : '', base).slice(0, MAX_TRIES);

  for (const candidate of candidates) {
    const res = await fetchIconAsDataUrl(candidate, fetchImpl);
    if (res.ok) return res;
  }
  return { ok: false, error: 'No se encontró el icono de esa web.' };
}

module.exports = { fetchFavicon, iconCandidates };
