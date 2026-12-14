// Check minimo de fetchIconAsDataUrl contra un servidor local: `node test_iconfetch.js`
const assert = require('assert');
const http = require('http');
const { fetchIconAsDataUrl, MAX_BYTES } = require('./iconFetch');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const server = http.createServer((req, res) => {
  if (req.url === '/ok.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
  if (req.url === '/svg') return res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8' }).end('<svg/>');
  if (req.url === '/redirect') return res.writeHead(302, { location: '/ok.png' }).end();
  if (req.url === '/html') return res.writeHead(200, { 'content-type': 'text/html' }).end('<p>hola</p>');
  if (req.url === '/grande') return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.alloc(MAX_BYTES + 1));
  if (req.url === '/vacia') return res.writeHead(200, { 'content-type': 'image/png' }).end();
  if (req.url === '/favicon.ico') return res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(PNG);
  if (req.url === '/sin-tipo.png') return res.writeHead(200).end(PNG);
  if (req.url === '/binario') return res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(PNG);
  if (req.url === '/lenta') return; // no responde nunca
  res.writeHead(404).end();
});

server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetchIconAsDataUrl(`${base}/ok.png`);
    assert.deepStrictEqual(r, { ok: true, dataUrl: `data:image/png;base64,${PNG.toString('base64')}` });

    // el charset del content-type no debe colarse en el data-URL
    r = await fetchIconAsDataUrl(`${base}/svg`);
    assert.ok(r.ok && r.dataUrl.startsWith('data:image/svg+xml;base64,'), 'svg con charset');

    r = await fetchIconAsDataUrl(`${base}/redirect`);
    assert.ok(r.ok, 'sigue redirecciones');

    // octet-stream o sin tipo, pero con extension de imagen: vale por la extension
    r = await fetchIconAsDataUrl(`${base}/favicon.ico`);
    assert.ok(r.ok && r.dataUrl.startsWith('data:image/x-icon;base64,'), 'ico servido como octet-stream');
    r = await fetchIconAsDataUrl(`${base}/sin-tipo.png`);
    assert.ok(r.ok && r.dataUrl.startsWith('data:image/png;base64,'), 'sin content-type');
    // ...y sin extension no se adivina nada
    r = await fetchIconAsDataUrl(`${base}/binario`);
    assert.deepStrictEqual(r, { ok: false, error: 'Esa URL no es una imagen.' });

    r = await fetchIconAsDataUrl(`${base}/html`);
    assert.deepStrictEqual(r, { ok: false, error: 'Esa URL no es una imagen.' });

    r = await fetchIconAsDataUrl(`${base}/grande`);
    assert.strictEqual(r.ok, false);
    assert.match(r.error, /demasiado/);

    r = await fetchIconAsDataUrl(`${base}/vacia`);
    assert.strictEqual(r.ok, false);

    r = await fetchIconAsDataUrl(`${base}/no-existe`);
    assert.deepStrictEqual(r, { ok: false, error: 'La web respondió 404.' });

    r = await fetchIconAsDataUrl('esto no es una url');
    assert.strictEqual(r.ok, false);
    r = await fetchIconAsDataUrl('file:///etc/passwd');
    assert.match(r.error, /http/, 'solo http(s)');
    r = await fetchIconAsDataUrl('ftp://x.com/a.png');
    assert.match(r.error, /http/);

    // sin servidor al otro lado: error limpio, no excepcion
    r = await fetchIconAsDataUrl('http://127.0.0.1:1/x.png');
    assert.strictEqual(r.ok, false);

    // el timeout se simula inyectando un fetch que aborta
    r = await fetchIconAsDataUrl(`${base}/lenta`, () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })));
    assert.match(r.error, /tarda/);

    console.log('test_iconfetch: ok');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
