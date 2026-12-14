// Descarga una imagen de internet y la devuelve como data-URL, que es el
// formato en el que Nimbo guarda cualquier icono propio (ver iconView.js).
// Separado de main.js, y sin importar electron, para probarlo con node a secas
// (test_iconfetch.js).
//
// Se guarda la imagen y no la URL a proposito: si el enlace muere, cambia de
// imagen o no hay red al abrir la rueda, el icono tiene que seguir ahi.

const MAX_BYTES = 2 * 1024 * 1024;

// Muchos servidores sirven el favicon.ico como application/octet-stream o sin
// content-type. Si el tipo no dice nada util pero la URL acaba en una
// extension de imagen conocida, nos fiamos de la extension.
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', ico: 'image/x-icon', svg: 'image/svg+xml', webp: 'image/webp' };
function mimeFromUrl(url) {
  const ext = url.pathname.split('.').pop().toLowerCase();
  return MIME_BY_EXT[ext] || '';
}
const TIMEOUT_MS = 8000;

// Devuelve { ok: true, dataUrl } o { ok: false, error } con un mensaje que se
// puede mostrar tal cual al usuario. Nunca lanza.
async function fetchIconAsDataUrl(rawUrl, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Eso no parece una URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'La URL debe empezar por http:// o https://' };
  }

  let res;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  } catch (err) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return { ok: false, error: timedOut ? 'La web tarda demasiado en responder.' : 'No se pudo conectar con esa URL.' };
  }
  if (!res.ok) return { ok: false, error: `La web respondió ${res.status}.` };

  let mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!mime || mime === 'application/octet-stream') mime = mimeFromUrl(url) || mime;
  if (!mime.startsWith('image/')) return { ok: false, error: 'Esa URL no es una imagen.' };

  // Se avisa antes de bajar nada si ya dice que es grande; y se vuelve a
  // comprobar con lo recibido, porque content-length puede faltar o mentir.
  const declared = Number(res.headers.get('content-length'));
  if (declared > MAX_BYTES) return { ok: false, error: 'La imagen pesa demasiado (máximo 2 MB).' };
  let buffer;
  try {
    buffer = Buffer.from(await res.arrayBuffer());
  } catch {
    return { ok: false, error: 'Se cortó la descarga de la imagen.' };
  }
  if (buffer.length > MAX_BYTES) return { ok: false, error: 'La imagen pesa demasiado (máximo 2 MB).' };
  if (buffer.length === 0) return { ok: false, error: 'La imagen está vacía.' };

  return { ok: true, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` };
}

module.exports = { fetchIconAsDataUrl, MAX_BYTES };
