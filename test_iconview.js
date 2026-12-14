// Check minimo de iconView/setItemIcon: `node test_iconview.js`
const assert = require('assert');
const { iconView, setItemIcon, parseIconInput } = require('./renderer/iconView');

const EXE = 'data:image/png;base64,EXE';
const IMG = 'data:image/png;base64,PROPIA';

// programa sin personalizar: el icono extraido del exe
assert.deepStrictEqual(iconView({ type: 'app', icon: EXE }), { kind: 'image', value: EXE });
// programa sin ningun icono: imagen vacia, como antes
assert.deepStrictEqual(iconView({ type: 'app' }), { kind: 'image', value: '' });
// programa con imagen propia: gana a la del exe
assert.deepStrictEqual(iconView({ type: 'app', icon: EXE, customIcon: IMG }), { kind: 'image', value: IMG });
// programa con emoji
assert.deepStrictEqual(iconView({ type: 'app', icon: EXE, customIcon: '🎮' }), { kind: 'emoji', value: '🎮' });

// los demas tipos siguen como estaban: su eleccion vive en `icon`
assert.deepStrictEqual(iconView({ type: 'folder' }), { kind: 'emoji', value: '📁' });
assert.deepStrictEqual(iconView({ type: 'link', icon: '⭐' }), { kind: 'emoji', value: '⭐' });
assert.deepStrictEqual(iconView({ type: 'script', icon: IMG }), { kind: 'image', value: IMG });
// un customIcon suelto en una carpeta no cuenta
assert.deepStrictEqual(iconView({ type: 'folder', customIcon: '🎮' }), { kind: 'emoji', value: '📁' });

// setItemIcon: en un programa no pisa el icono del exe, y reset lo recupera
const app = { type: 'app', icon: EXE };
setItemIcon(app, '🎮');
assert.strictEqual(app.icon, EXE);
assert.strictEqual(app.customIcon, '🎮');
setItemIcon(app, 'reset');
assert.strictEqual(app.customIcon, null);
assert.deepStrictEqual(iconView(app), { kind: 'image', value: EXE });

// en una carpeta escribe en `icon`, como siempre
const folder = { type: 'folder' };
setItemIcon(folder, IMG);
assert.strictEqual(folder.icon, IMG);
assert.strictEqual(folder.customIcon, undefined);
setItemIcon(folder, 'reset');
assert.strictEqual(folder.icon, null);

// parseIconInput: vacio, emoji, URL con y sin esquema, y basura larga
assert.strictEqual(parseIconInput(''), null);
assert.strictEqual(parseIconInput('   '), null);
assert.strictEqual(parseIconInput(undefined), null);
assert.deepStrictEqual(parseIconInput(' 🎮 '), { kind: 'emoji', value: '🎮' });
assert.deepStrictEqual(parseIconInput('👨‍👩‍👧‍👦'), { kind: 'emoji', value: '👨‍👩‍👧‍👦' });
assert.deepStrictEqual(parseIconInput('https://x.com/a.png'), { kind: 'url', value: 'https://x.com/a.png' });
assert.deepStrictEqual(parseIconInput('HTTP://x.com/a.png'), { kind: 'url', value: 'HTTP://x.com/a.png' });
assert.deepStrictEqual(parseIconInput('imgur.com/abc.png'), { kind: 'url', value: 'https://imgur.com/abc.png' });
// un esquema raro llega como url: ya lo rechaza iconFetch con su mensaje
assert.strictEqual(parseIconInput('file:///etc/passwd').kind, 'url');
assert.strictEqual(parseIconInput('esto es demasiado largo para ser un emoji').kind, 'error');

console.log('test_iconview: ok');
