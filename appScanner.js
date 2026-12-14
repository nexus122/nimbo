const { app } = require('electron');
const { execFile } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');

const execFileAsync = util.promisify(execFile);

// Resuelve un unico .lnk (destino Y argumentos). Usamos PowerShell (WScript.Shell)
// y no shell.readShortcutLink() de Electron: esa API nativa crashea el proceso
// entero (fallo NOTREACHED de Chromium, no capturable con try/catch) ante
// ciertos accesos directos mal formados (p. ej. IconLocation vacio), y aqui el
// fichero lo elige el usuario, asi que puede ser cualquier cosa. En un proceso
// aparte, un acceso directo raro como mucho falla solo para si mismo.
async function resolveShortcutTarget(lnkPath) {
  const literal = `'${lnkPath.replace(/'/g, "''")}'`;
  const script = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$sh = New-Object -ComObject WScript.Shell
$sc = $sh.CreateShortcut(${literal})
[PSCustomObject]@{ target = $sc.TargetPath; args = $sc.Arguments } | ConvertTo-Json -Compress
`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { encoding: 'utf8' }
    );
    const cleaned = stdout.replace(/^﻿/, '').trim();
    if (!cleaned) return null;
    const parsed = JSON.parse(cleaned);
    const target = (parsed.target || '').trim();
    return target ? { target, args: parsed.args || '' } : null;
  } catch (err) {
    console.error('[appScanner] no se pudo resolver el acceso directo:', err.message);
    return null;
  }
}

// Convierte una ruta suelta en un item de la rueda. Es el punto por el que
// pasan TODAS las formas de anadir un programa a mano (dialogo de archivos,
// arrastrar y soltar, pegar la ruta), asi que la validacion vive aqui una
// sola vez. Devuelve { app } o { error } con un mensaje para el usuario.
async function appFromPath(rawPath) {
  let target = String(rawPath || '').trim().replace(/^"(.*)"$/, '$1');
  if (!target) return { error: 'Ruta vacía.' };

  // El nombre sale del fichero que ha elegido el usuario, no del destino: un
  // acceso directo llamado "Google Chrome" apunta a "chrome.exe", y el nombre
  // bueno es el primero.
  const name = path.basename(target, path.extname(target));
  let args = '';

  if (target.toLowerCase().endsWith('.lnk')) {
    if (!fs.existsSync(target)) return { error: `No existe: ${target}` };
    const resolved = await resolveShortcutTarget(target);
    if (!resolved) return { error: 'No se ha podido leer ese acceso directo.' };
    target = resolved.target;
    args = resolved.args;
  }

  if (!target.toLowerCase().endsWith('.exe')) {
    return { error: 'Sólo se pueden añadir programas (.exe) o accesos directos (.lnk).' };
  }
  if (!fs.existsSync(target)) return { error: `No existe: ${target}` };

  let icon = '';
  try {
    icon = (await app.getFileIcon(target, { size: 'large' })).toDataURL();
  } catch (err) {
    console.log('[appScanner] getFileIcon fallo para', target, ':', err.message);
  }
  return { app: { name, execPath: target, icon, args } };
}

module.exports = { appFromPath };
