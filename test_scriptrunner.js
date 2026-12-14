// Check de scriptRunner: `node test_scriptrunner.js`
// Se prueba con node como si fuera PowerShell (bin + args inyectados), para
// que corra en cualquier sitio.
const assert = require('assert');
const { powershellArgs, powershellArgsUtf8, looksDestructive, runPowerShell } = require('./scriptRunner');

const asNode = { bin: process.execPath, args: (c) => ['-e', c] };

(async () => {
  // los flags que usa la rueda no se pueden perder
  assert.deepStrictEqual(powershellArgs('x'), ['-NoProfile', '-NonInteractive', '-Command', 'x']);
  assert.deepStrictEqual(powershellArgsUtf8('abc').slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command'], 'mismos flags');
  assert.match(powershellArgsUtf8('abc')[3], /OutputEncoding.*UTF8; abc$/);

  // looksDestructive: lo que tiene que avisar y lo que no
  const avisa = [
    'shutdown /s /t 60',
    'Stop-Computer',
    'Restart-Computer -Force',
    'rundll32.exe powrprof.dll,SetSuspendState 0,1,0',
    'rundll32.exe user32.dll,LockWorkStation',
    "Remove-Item 'C:\\x' -Recurse",
    'Clear-RecycleBin -Force',
    'SHUTDOWN /a',
  ];
  for (const c of avisa) assert.strictEqual(looksDestructive(c), true, c);
  const noAvisa = ["Start-Process 'x.exe'", 'Stop-Process -Name notepad', "Set-Clipboard 'solo texto'", '', undefined];
  for (const c of noAvisa) assert.strictEqual(looksDestructive(c), false, String(c));

  // salida normal
  let r = await runPowerShell("console.log('hola'); console.error('aviso')", asNode);
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.stdout.trim(), 'hola');
  assert.strictEqual(r.stderr.trim(), 'aviso');
  assert.strictEqual(r.timedOut, false);

  // fallo: el codigo de salida y el error llegan
  r = await runPowerShell("console.error('roto'); process.exit(3)", asNode);
  assert.strictEqual(r.code, 3);
  assert.strictEqual(r.stderr.trim(), 'roto');

  // tildes y emojis atraviesan la tuberia
  r = await runPowerShell("console.log('canción 🎮')", asNode);
  assert.strictEqual(r.stdout.trim(), 'canción 🎮');

  // un script que no acaba se corta
  const t0 = Date.now();
  r = await runPowerShell('setInterval(() => {}, 1000)', { ...asNode, timeoutMs: 300 });
  assert.strictEqual(r.timedOut, true);
  assert.ok(Date.now() - t0 < 5000, 'tiene que cortar pronto');

  // la salida se recorta en vez de llenar la memoria
  r = await runPowerShell("console.log('x'.repeat(100000))", asNode);
  assert.ok(r.stdout.length <= 4000, `salida de ${r.stdout.length}`);

  // ejecutable inexistente: error limpio, no excepcion
  r = await runPowerShell('x', { bin: 'no-existe-este-binario', args: (c) => [c] });
  assert.ok(r.error && r.code === undefined, JSON.stringify(r));

  console.log('test_scriptrunner: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
