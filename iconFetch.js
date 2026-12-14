// Descarga una imagen de internet y la devuelve como data-URL, que es el
// formato en el que Nimbo guarda cualquier icono propio (ver iconView.js).
// Separado de main.js, y sin importar electron, para probarlo con node a secas
// (test_iconfetch.js).
//
// Se guarda la imagen y no la URL a proposito: si el enlace muere, cambia de
// imagen o no hay red al abrir la rueda, el icono tiene que seguir ahi.

const MAX_BYTES = 2 * 1024 * 1024;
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

  const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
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
