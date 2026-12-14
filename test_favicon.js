// Check de faviconFetch: `node test_favicon.js`
const assert = require('assert');
const http = require('http');
const { fetchFavicon, iconCandidates } = require('./faviconFetch');

// --- iconCandidates: puro, sin red ---
const B = 'https://ejemplo.com/a/b/';
const html = `
  <html><head>
  <link rel="stylesheet" href="/x.css">
  <link rel="mask-icon" href="/mask.svg">
  <link rel="icon" href="/pequeno.png" sizes="16x16">
  <link rel="shortcut icon" href='/favicon-32.png' sizes="32x32">
  <link href=relativo/grande.png rel=icon sizes="192x192">
  <link rel="apple-touch-icon" href="/touch.png">
  <link rel="icon" type="image/svg+xml" href="/logo.svg">
  <link rel="icon" href="data:image/png;base64,AAAA">
  <link rel="icon">
  </head></html>`;
assert.deepStrictEqual(iconCandidates(html, B), [
  'https://ejemplo.com/touch.png', // apple-touch-icon: gana aunque haya uno de 192
  'https://ejemplo.com/a/b/relativo/grande.png', // relativo a la pagina, sin comillas
  'https://ejemplo.com/logo.svg', // svg sin sizes: se trata como grande
  'https://ejemplo.com/favicon-32.png', // "shortcut icon" cuenta como icon
  'https://ejemplo.com/pequeno.png',
  'https://ejemplo.com/favicon.ico', // el de siempre, de ultimo recurso
]);
assert.deepStrictEqual(iconCandidates('', 'https://x.org/pag'), ['https://x.org/favicon.ico'], 'sin html: solo el de siempre');
assert.deepStrictEqual(iconCandidates(undefined, 'https://x.org/'), ['https://x.org/favicon.ico']);
assert.deepStrictEqual(
  iconCandidates('<link rel="icon" href="/favicon.ico">', 'https://x.org/'),
  ['https://x.org/favicon.ico'],
  'sin duplicar el de siempre'
);

// --- contra un servidor local ---
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.url);
  const page = (body) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<html><head>${body}</head></html>`);
  switch (req.url) {
    case '/declara':
      return page('<link rel="icon" href="/img/icono.png">');
    case '/img/icono.png':
      return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
    case '/rota':
      return page('<link rel="apple-touch-icon" href="/no-existe.png"><link rel="icon" href="/img/icono.png">');
    case '/sin-links':
      return page('<title>nada</title>');
    case '/favicon.ico':
      return res.writeHead(200, { 'content-type': 'image/x-icon' }).end(PNG);
    case '/redir':
      return res.writeHead(302, { location: '/sub/pagina' }).end();
    case '/sub/pagina':
      return page('<link rel="icon" href="icono-relativo.png">');
    case '/sub/icono-relativo.png':
      return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
    case '/no-html':
      return res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    default:
      return res.writeHead(404).end();
  }
});

server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const png = `data:image/png;base64,${PNG.toString('base64')}`;
  try {
    let r = await fetchFavicon(`${base}/declara`);
    assert.deepStrictEqual(r, { ok: true, dataUrl: png }, 'el que declara la pagina');

    // un candidato que falla no corta la busqueda: pasa al siguiente
    r = await fetchFavicon(`${base}/rota`);
    assert.deepStrictEqual(r, { ok: true, dataUrl: png });

    // la pagina no declara nada: favicon.ico
    hits.length = 0;
    r = await fetchFavicon(`${base}/sin-links`);
    assert.strictEqual(r.ok, true);
    assert.ok(hits.includes('/favicon.ico'));
    assert.strictEqual(r.dataUrl.startsWith('data:image/x-icon;base64,'), true);

    // los iconos relativos se resuelven contra donde se llego tras redirigir
    r = await fetchFavicon(`${base}/redir`);
    assert.deepStrictEqual(r, { ok: true, dataUrl: png });

    // la pagina no es HTML: se salta, y aun asi queda favicon.ico
    r = await fetchFavicon(`${base}/no-html`);
    assert.strictEqual(r.ok, true);

    // ni pagina, ni icono, ni nada: error legible
    const vacio = http.createServer((req, res) => res.writeHead(404).end());
    await new Promise((ok) => vacio.listen(0, '127.0.0.1', ok));
    r = await fetchFavicon(`http://127.0.0.1:${vacio.address().port}/x`);
    assert.deepStrictEqual(r, { ok: false, error: 'No se encontró el icono de esa web.' });
    vacio.close();

    // entradas que no son una web
    assert.strictEqual((await fetchFavicon('no es una url')).ok, false);
    r = await fetchFavicon('D:\\Cosas');
    assert.strictEqual(r.ok, false);
    r = await fetchFavicon('file:///etc/passwd');
    assert.match(r.error, /web/);
    r = await fetchFavicon('http://127.0.0.1:1/');
    assert.strictEqual(r.ok, false, 'sin servidor al otro lado: error limpio');

    console.log('test_favicon: ok');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
