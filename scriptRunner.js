// Como se lanza un script de PowerShell. Separado de main.js, y sin importar
// electron, para probarlo con node a secas (test_scriptrunner.js).

const { spawn } = require('child_process');

const POWERSHELL = 'powershell.exe';

// Los flags viven aqui y los usan tanto "run-script" (la rueda) como "Probar"
// (ajustes): si cada uno tuviera los suyos, un script podria funcionar en el
// editor y no en la rueda, o al reves.
//  -NonInteractive: un script que pregunta algo fallaria en vez de quedarse
//  esperando para siempre en un proceso sin ventana.
function powershellArgs(command) {
  return ['-NoProfile', '-NonInteractive', '-Command', command];
}

// Lo que "Probar" ejecuta de verdad, asi que antes de hacerlo se avisa si el
// script parece apagar, reiniciar, bloquear o borrar. Es una red para no
// llevarse un susto probando una plantilla, no un filtro de seguridad: el
// script es del propio usuario y puede escribir lo que quiera.
const DESTRUCTIVE = /\b(Stop-Computer|Restart-Computer|shutdown(\.exe)?|SetSuspendState|LockWorkStation|Remove-Item|Clear-RecycleBin)\b/i;
function looksDestructive(command) {
  return DESTRUCTIVE.test(String(command || ''));
}

const DEFAULT_TIMEOUT_MS = 20000;
const MAX_OUTPUT = 4000;

// Ejecuta el comando y espera a que acabe, para poder ensenar su salida.
// Devuelve { code, stdout, stderr, timedOut, timeoutMs } o { error } si ni
// siquiera se pudo lanzar. Nunca lanza.
//
// El tope de tiempo mata solo a PowerShell: lo que el script haya abierto con
// Start-Process es otro proceso y sigue vivo, que es lo que se espera de
// probar "abrir un programa".
function runPowerShell(command, { bin = POWERSHELL, args = powershellArgs, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args(command), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (err) {
      resolve({ error: err.message });
      return;
    }

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    // Sin tope, un script que no acaba dejaria la ventana de ajustes
    // esperando; y sin recortar, uno que escupe sin parar llenaria la memoria.
    const take = (current, chunk) => (current.length >= MAX_OUTPUT ? current : (current + chunk).slice(0, MAX_OUTPUT));
    child.stdout.on('data', (d) => (stdout = take(stdout, d.toString('utf8'))));
    child.stderr.on('data', (d) => (stderr = take(stderr, d.toString('utf8'))));

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ error: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut, timeoutMs });
    });
  });
}

// Para "Probar": igual que lo que lanza la rueda, mas la salida en UTF-8. Sin
// eso, PowerShell escribe en la pagina de codigos de la consola (850 en
// Windows en espanol) y las tildes de un mensaje de error llegan rotas.
function powershellArgsUtf8(command) {
  return powershellArgs('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' + command);
}

module.exports = { POWERSHELL, powershellArgs, powershellArgsUtf8, looksDestructive, runPowerShell, DEFAULT_TIMEOUT_MS };
