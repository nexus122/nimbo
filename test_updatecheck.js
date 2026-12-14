// Check de updateCheck: `node test_updatecheck.js`
const assert = require('assert');
const http = require('http');
const { parseVersion, isNewer, checkForUpdate, REPO } = require('./updateCheck');

// --- parseVersion / isNewer ---
assert.deepStrictEqual(parseVersion('v0.4.1'), [0, 4, 1]);
assert.deepStrictEqual(parseVersion('1.12.30'), [1, 12, 30]);
for (const malo of ['', 'v1', '1.2', '1.2.3-beta.1', 'latest', null, undefined, 'v1.2.3.4']) {
  assert.strictEqual(parseVersion(malo), null, String(malo));
}

assert.strictEqual(isNewer('0.4.0', 'v0.4.1'), true);
assert.strictEqual(isNewer('0.4.0', 'v0.5.0'), true);
assert.strictEqual(isNewer('0.4.9', 'v1.0.0'), true);
assert.strictEqual(isNewer('0.4.0', 'v0.4.0'), false, 'la misma no avisa');
assert.strictEqual(isNewer('0.5.0', 'v0.4.9'), false, 'una mas vieja no avisa');
// comparar numeros y no texto: 0.10.0 es posterior a 0.9.0
assert.strictEqual(isNewer('0.9.0', 'v0.10.0'), true);
assert.strictEqual(isNewer('0.10.0', 'v0.9.0'), false);
// ante la duda, no avisar
assert.strictEqual(isNewer('0.4.0', 'beta'), false);
assert.strictEqual(isNewer('dev', 'v9.9.9'), false);
assert.strictEqual(isNewer(undefined, 'v9.9.9'), false);

// --- checkForUpdate contra un servidor local que imita a GitHub ---
let lastHeaders = null;
const server = http.createServer((req, res) => {
  lastHeaders = req.headers;
  const json = (obj) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(obj));
  if (req.url === '/nueva') return json({ tag_name: 'v0.5.0', html_url: 'https://evil.example/phishing' });
  if (req.url === '/igual') return json({ tag_name: 'v0.4.0' });
  if (req.url === '/prerelease') return json({ tag_name: 'v0.9.0', prerelease: true });
  if (req.url === '/borrador') return json({ tag_name: 'v0.9.0', draft: true });
  if (req.url === '/rara') return json({ tag_name: 'nightly' });
  if (req.url === '/no-json') return res.writeHead(200).end('<html>');
  if (req.url === '/limite') return res.writeHead(403).end('{}');
  res.writeHead(404).end();
});

server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const check = (path) => checkForUpdate('0.4.0', { url: base + path });
  try {
    let r = await check('/nueva');
    assert.deepStrictEqual(r, { ok: true, available: true, version: '0.5.0', url: `https://github.com/${REPO}/releases/tag/v0.5.0` });
    // la URL que se abrira es la del repo, no la que diga la respuesta
    assert.ok(!r.url.includes('evil'));
    assert.match(lastHeaders['user-agent'], /Nimbo/, 'GitHub exige User-Agent');

    r = await check('/igual');
    assert.deepStrictEqual(r, { ok: true, available: false, version: '0.4.0', url: `https://github.com/${REPO}/releases/tag/v0.4.0` });

    // cada fallo es { ok: false } con un motivo que se puede ensenar tal cual
    const falla = async (ruta, esperado) => {
      const r = await check(ruta);
      assert.strictEqual(r.ok, false, ruta);
      assert.match(r.reason, esperado, `${ruta}: ${r.reason}`);
    };
    await falla('/prerelease', /número de versión/);
    await falla('/borrador', /número de versión/);
    await falla('/rara', /número de versión/);
    await falla('/limite', /limitado.*403/);
    await falla('/no-existe', /respondió 404/);
    // un cuerpo que no es JSON no debe salir como una excepcion cruda
    const noJson = await check('/no-json');
    assert.strictEqual(noJson.ok, false);
    assert.ok(noJson.reason);

    // sin red / sin servidor / timeout: sin excepcion, y con el codigo del error
    // un puerto cerrado de verdad (el 1 y otros "peligrosos" los bloquea fetch por su cuenta)
    const cerrado = http.createServer();
    await new Promise((ok) => cerrado.listen(0, '127.0.0.1', ok));
    const puertoCerrado = cerrado.address().port;
    await new Promise((ok) => cerrado.close(ok));
    r = await checkForUpdate('0.4.0', { url: `http://127.0.0.1:${puertoCerrado}/` });
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /No se pudo conectar con GitHub \(ECONNREFUSED\)/, r.reason);
    // la causa sin codigo (p. ej. "bad port") tambien llega, no solo "fetch failed"
    r = await checkForUpdate('0.4.0', { fetchImpl: () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: new Error('bad port') })) });
    assert.match(r.reason, /bad port/);
    // el codigo que importa para un antivirus/proxy que intercepta HTTPS viene en `cause`
    const conCausa = Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } });
    r = await checkForUpdate('0.4.0', { fetchImpl: () => Promise.reject(conCausa) });
    assert.match(r.reason, /UNABLE_TO_VERIFY_LEAF_SIGNATURE/);
    r = await checkForUpdate('0.4.0', { fetchImpl: () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })) });
    assert.match(r.reason, /tarda demasiado/);
    r = await checkForUpdate('0.4.0', { fetchImpl: () => Promise.reject(new Error('sin red')) });
    assert.match(r.reason, /sin red/);

    console.log('test_updatecheck: ok');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
