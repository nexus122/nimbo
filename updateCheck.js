// Mira si hay una release de Nimbo mas nueva que la instalada. Separado de
// main.js, y sin importar electron, para probarlo con node a secas
// (test_updatecheck.js).
//
// Solo AVISA: no descarga ni instala nada. Un actualizador de verdad necesita
// firmar el instalador y una dependencia de runtime (electron-updater), y las
// dos cosas se salen de lo que este proyecto quiere ser. Abrir la pagina de la
// release y bajar el instalador a mano cuesta un clic.

const REPO = 'nexus122/nimbo';
const LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const TIMEOUT_MS = 8000;

// "v0.4.1" / "0.4.1" -> [0, 4, 1]; null si no tiene pinta de version. Una
// version con sufijo (0.5.0-beta.1) cuenta como no parseable a proposito:
// "latest" de GitHub no devuelve prereleases, y si alguna se colara no
// queremos avisar de ella como si fuera la estable.
function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// true solo si `latest` es estrictamente mayor que `current`. Ante cualquier
// duda (alguna de las dos no se entiende) devuelve false: un aviso falso
// molesta mas que uno que no llega.
function isNewer(current, latest) {
  const a = parseVersion(current);
  const b = parseVersion(latest);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (b[i] !== a[i]) return b[i] > a[i];
  }
  return false;
}

// Por que falla una peticion, en una frase que se pueda ensenar. El codigo del
// error de red (ENOTFOUND, ECONNRESET, UNABLE_TO_VERIFY_LEAF_SIGNATURE...) va
// entre parentesis porque es lo que permite distinguir un proxy o un antivirus
// que intercepta HTTPS de una red caida.
function describeFetchError(err) {
  if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) return 'GitHub tarda demasiado en responder.';
  // undici esconde la causa real en `cause`: el mensaje de fuera es siempre un
  // "fetch failed" que no dice nada. Si la causa no trae codigo, su mensaje
  // (p. ej. "bad port") es lo unico util que hay.
  const cause = err && err.cause;
  const code = (cause && (cause.code || cause.message)) || (err && (err.code || err.message)) || 'desconocido';
  return `No se pudo conectar con GitHub (${code}).`;
}

// Devuelve { ok: true, available, version, url } o { ok: false, reason }.
// Nunca lanza. La comprobacion automatica no ensena el motivo (sin red es lo
// normal y no hay que molestar); el boton manual si, que es lo que permite
// saber por que un aviso no llega.
async function checkForUpdate(currentVersion, { fetchImpl = fetch, url = LATEST_URL } = {}) {
  try {
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // La API de GitHub rechaza las peticiones sin User-Agent.
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Nimbo-update-check' },
    });
    if (!res.ok) {
      return { ok: false, reason: res.status === 403 ? 'GitHub ha limitado las consultas desde esta red (403). Prueba más tarde.' : `GitHub respondió ${res.status}.` };
    }
    const data = await res.json();
    if (!data || data.draft || data.prerelease || !parseVersion(data.tag_name)) {
      return { ok: false, reason: 'La última release de GitHub no tiene un número de versión que Nimbo entienda.' };
    }
    const version = data.tag_name.replace(/^v/, '');
    // La URL se fija a la de releases del repo en vez de fiarse de la que
    // venga en la respuesta: es lo que luego se abre en el navegador.
    return { ok: true, available: isNewer(currentVersion, version), version, url: `https://github.com/${REPO}/releases/tag/v${version}` };
  } catch (err) {
    return { ok: false, reason: describeFetchError(err) };
  }
}

module.exports = { parseVersion, isNewer, checkForUpdate, REPO };
