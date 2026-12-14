// Pasa cada plantilla de renderer/scriptHelp.js por el parser de PowerShell y
// dice cuales tienen errores de sintaxis. NO ejecuta nada.
//   node tools/check-script-templates.js [ruta/a/pwsh]
// Hace falta un PowerShell cualquiera (pwsh 7 en Linux/Mac vale: aunque el
// script use cosas solo de Windows, parsear no las resuelve).
const { spawnSync } = require('child_process');
const { SCRIPT_TEMPLATES } = require('../renderer/scriptHelp');

const bin = process.argv[2] || 'pwsh';
const PARSE = '$e = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:NIMBO_SNIPPET, [ref]$null, [ref]$e); $e | ForEach-Object { $_.Message }';

let bad = 0;
for (const { group, items } of SCRIPT_TEMPLATES) {
  for (const { label, code } of items) {
    const r = spawnSync(bin, ['-NoProfile', '-NonInteractive', '-Command', PARSE], {
      env: { ...process.env, NIMBO_SNIPPET: code },
      encoding: 'utf8',
    });
    if (r.error) {
      console.error(`No se pudo lanzar ${bin}: ${r.error.message}`);
      process.exit(2);
    }
    const errors = r.stdout.trim();
    if (errors) {
      bad++;
      console.log(`✗ ${group} / ${label}\n   ${errors.replace(/\n/g, '\n   ')}`);
    }
  }
}
console.log(bad === 0 ? 'Todas las plantillas parsean bien.' : `${bad} con errores.`);
process.exit(bad === 0 ? 0 : 1);
