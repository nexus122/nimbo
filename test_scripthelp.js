// Check de scriptHelp: `node test_scripthelp.js`
// La sintaxis de PowerShell de las plantillas la comprueba aparte
// tools/check-script-templates.js, que necesita un pwsh.
const assert = require('assert');
const { SCRIPT_TEMPLATES, insertSnippet, scriptSummary, describeResult } = require('./renderer/scriptHelp');

// --- plantillas: forma y limpieza ---
assert.ok(SCRIPT_TEMPLATES.length >= 4, 'hay categorias');
const labels = new Set();
for (const { group, items } of SCRIPT_TEMPLATES) {
  assert.ok(group && items.length > 0, `categoria vacia: ${group}`);
  for (const { label, code } of items) {
    assert.ok(label && code, `plantilla incompleta en ${group}`);
    assert.ok(!labels.has(label), `etiqueta repetida: ${label}`);
    labels.add(label);
    // el selector las identifica por posicion, y un tabulador o un salto de
    // Windows en el codigo se colaria en el script del usuario
    assert.ok(!/\t|\r/.test(code), `${label}: tabuladores o \\r`);
    assert.ok(code.startsWith('# '), `${label}: tiene que abrir con un comentario que explique que hace`);
    assert.ok(code.split('\n').length >= 2, `${label}: solo el comentario, sin comando`);
    // comillas y llaves cuadran: red barata para lo que se escribe a mano
    // (la comprobacion de verdad es el parser de PowerShell)
    const body = code.split('\n').filter((l) => !l.startsWith('#')).join('\n');
    assert.strictEqual((body.match(/'/g) || []).length % 2, 0, `${label}: comillas simples sin cerrar`);
    assert.strictEqual((body.match(/{/g) || []).length, (body.match(/}/g) || []).length, `${label}: llaves`);
    assert.strictEqual((body.match(/\(/g) || []).length, (body.match(/\)/g) || []).length, `${label}: parentesis`);
  }
}
// lo que el README promete
for (const necesaria of ['Abrir un programa', 'Cerrar un programa', 'Abrir una web', 'Bloquear el equipo', 'Abrir varias cosas en cola']) {
  assert.ok(labels.has(necesaria), `falta la plantilla "${necesaria}"`);
}

// --- insertSnippet ---
assert.strictEqual(insertSnippet('', 'A'), 'A');
assert.strictEqual(insertSnippet('   \n', 'A'), 'A', 'solo espacios cuenta como vacio');
assert.strictEqual(insertSnippet('uno', 'dos'), 'uno\n\ndos');
assert.strictEqual(insertSnippet('uno\n\n', 'dos'), 'uno\n\ndos', 'no acumula lineas en blanco');
assert.strictEqual(insertSnippet(undefined, 'A'), 'A');

// --- scriptSummary: la primera linea que hace algo ---
assert.strictEqual(scriptSummary("# Abrir\nStart-Process 'x'"), "Start-Process 'x'");
assert.strictEqual(scriptSummary('\n\n  Get-Date  \nmas'), 'Get-Date');
assert.strictEqual(scriptSummary('# solo comentario'), '# solo comentario');
assert.strictEqual(scriptSummary(''), '');
assert.strictEqual(scriptSummary(undefined), '');

// --- describeResult ---
assert.strictEqual(describeResult(null), null);
assert.strictEqual(describeResult({ cancelled: true }), null);
assert.deepStrictEqual(describeResult({ error: 'ENOENT' }), { kind: 'error', text: 'No se pudo ejecutar PowerShell: ENOENT' });
assert.deepStrictEqual(describeResult({ code: 0, stdout: '', stderr: '' }), { kind: 'ok', text: 'Terminó bien.' });
assert.deepStrictEqual(describeResult({ code: 0, stdout: 'hola\n', stderr: '' }), { kind: 'ok', text: 'Terminó bien.\nhola' });
assert.deepStrictEqual(describeResult({ code: 1, stdout: '', stderr: 'rota\n' }), { kind: 'error', text: 'Falló (código 1).\nrota' });
assert.strictEqual(describeResult({ timedOut: true, timeoutMs: 20000, code: null }).text, 'Tardó más de 20 s y se detuvo la prueba.');
// el color ANSI de pwsh 7 no se cuela en el cuadro de texto
assert.strictEqual(describeResult({ code: 1, stderr: '\u001b[31;1mrota\u001b[0m' }).text, 'Falló (código 1).\nrota');

console.log('test_scripthelp: ok');
