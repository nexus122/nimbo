// Ayuda para escribir scripts: plantillas listas para insertar y el formato
// de lo que devuelve "Probar". Sin DOM, para poder comprobarlo con node a
// secas (test_scripthelp.js). settings.js lo carga con un <script> antes que a
// si mismo, asi que aqui son globales.
//
// El texto de cada plantilla es PowerShell que ve y edita el usuario, por eso
// lleva tildes. Cada una abre con un comentario que dice que hace: el script
// insertado tiene que poder leerse sin salir a buscar documentacion.
//
// tools/check-script-templates.js las pasa por el parser de PowerShell para
// cazar errores de sintaxis sin ejecutar nada.

const DARK_KEY = "$k = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'";

const SCRIPT_TEMPLATES = [
  {
    group: 'Programas',
    items: [
      {
        label: 'Abrir un programa',
        code: "# Abrir un programa\nStart-Process 'C:\\Ruta\\programa.exe'",
      },
      {
        label: 'Abrir con argumentos',
        code: "# Abrir un programa con argumentos\nStart-Process 'C:\\Ruta\\programa.exe' -ArgumentList '--opcion valor'",
      },
      {
        label: 'Abrir como administrador',
        code: "# Abrir un programa como administrador (Windows pedirá confirmación)\nStart-Process 'C:\\Ruta\\programa.exe' -Verb RunAs",
      },
      {
        label: 'Abrir minimizado',
        code: "# Abrir un programa minimizado\nStart-Process 'C:\\Ruta\\programa.exe' -WindowStyle Minimized",
      },
      {
        label: 'Cerrar un programa',
        code: "# Cerrar un programa (el nombre del proceso, sin .exe)\nStop-Process -Name 'notepad' -ErrorAction SilentlyContinue",
      },
      {
        label: 'Cerrar un programa dejándole guardar',
        code: "# Pedirle a un programa que se cierre, para que pueda preguntar si guardas\nGet-Process -Name 'notepad' -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }",
      },
      {
        label: 'Forzar el cierre de un programa',
        code: "# Matar un programa sin preguntar (se pierde lo que no esté guardado)\nStop-Process -Name 'notepad' -Force -ErrorAction SilentlyContinue",
      },
      {
        label: 'Abrir solo si no está abierto',
        code: "# Abrir un programa solo si no está ya abierto\nif (-not (Get-Process -Name 'spotify' -ErrorAction SilentlyContinue)) {\n  Start-Process 'C:\\Ruta\\spotify.exe'\n}",
      },
      {
        label: 'Abrir o cerrar (alternar)',
        code: "# Si el programa está abierto lo cierra, y si no, lo abre\n$p = Get-Process -Name 'spotify' -ErrorAction SilentlyContinue\nif ($p) { $p | Stop-Process } else { Start-Process 'C:\\Ruta\\spotify.exe' }",
      },
      {
        label: 'Esperar unos segundos',
        code: '# Esperar antes del siguiente paso\nStart-Sleep -Seconds 2',
      },
      {
        label: 'Abrir varias cosas en cola',
        code: "# Abrir varias cosas, con una pausa entre cada una para no amontonar a Windows\nStart-Process 'C:\\Ruta\\programa1.exe'\nStart-Sleep -Milliseconds 800\nStart-Process 'C:\\Ruta\\programa2.exe'\nStart-Sleep -Milliseconds 800\nStart-Process 'https://ejemplo.com'",
      },
    ],
  },
  {
    group: 'Archivos y web',
    items: [
      { label: 'Abrir una web', code: "# Abrir una web en el navegador por defecto\nStart-Process 'https://ejemplo.com'" },
      { label: 'Abrir una carpeta', code: "# Abrir una carpeta en el Explorador\nStart-Process explorer.exe -ArgumentList 'D:\\Carpeta'" },
      { label: 'Abrir un archivo', code: "# Abrir un archivo con su programa por defecto\nStart-Process 'C:\\Ruta\\documento.pdf'" },
      { label: 'Abrir VS Code en una carpeta', code: "# Abrir VS Code en una carpeta\ncode 'C:\\Proyectos\\mi-proyecto'" },
      { label: 'Abrir Windows Terminal en una carpeta', code: "# Abrir Windows Terminal en una carpeta\nwt -d 'C:\\Proyectos'" },
    ],
  },
  {
    group: 'Sistema',
    items: [
      { label: 'Bloquear el equipo', code: '# Bloquear el equipo\nrundll32.exe user32.dll,LockWorkStation' },
      { label: 'Suspender', code: '# Suspender el equipo\nrundll32.exe powrprof.dll,SetSuspendState 0,1,0' },
      { label: 'Apagar (con 60 s para cancelar)', code: '# Apagar en 60 segundos. Para cancelarlo: shutdown /a\nshutdown /s /t 60' },
      { label: 'Reiniciar (con 60 s para cancelar)', code: '# Reiniciar en 60 segundos. Para cancelarlo: shutdown /a\nshutdown /r /t 60' },
      { label: 'Cancelar un apagado programado', code: '# Cancelar un apagado o reinicio que esté en cuenta atrás\nshutdown /a' },
      {
        label: 'Subir el volumen',
        code: '# Subir el volumen: cada pulsación sube 2 puntos, así que esto sube 10\n$shell = New-Object -ComObject WScript.Shell\n1..5 | ForEach-Object { $shell.SendKeys([char]175) }',
      },
      {
        label: 'Bajar el volumen',
        code: '# Bajar el volumen: cada pulsación baja 2 puntos, así que esto baja 10\n$shell = New-Object -ComObject WScript.Shell\n1..5 | ForEach-Object { $shell.SendKeys([char]174) }',
      },
      { label: 'Silenciar o quitar el silencio', code: '# Silenciar el sonido, o quitar el silencio si ya lo estaba\n(New-Object -ComObject WScript.Shell).SendKeys([char]173)' },
      { label: 'Captura de pantalla', code: "# Abrir la herramienta de recortes de Windows\nStart-Process 'ms-screenclip:'" },
      { label: 'Mostrar el escritorio', code: '# Mostrar el escritorio (otra vez, y vuelven las ventanas)\n(New-Object -ComObject Shell.Application).ToggleDesktop()' },
      { label: 'Minimizar todas las ventanas', code: '# Minimizar todas las ventanas\n(New-Object -ComObject Shell.Application).MinimizeAll()' },
      { label: 'Abrir Configuración', code: "# Abrir Configuración de Windows (ms-settings:bluetooth abre directamente el Bluetooth)\nStart-Process 'ms-settings:'" },
      { label: 'Abrir el Administrador de tareas', code: '# Abrir el Administrador de tareas\nStart-Process taskmgr' },
      { label: 'Plan de energía: alto rendimiento', code: '# Cambiar el plan de energía. Otros: SCHEME_BALANCED (equilibrado), SCHEME_MAX (ahorro)\npowercfg /setactive SCHEME_MIN' },
      {
        label: 'Modo oscuro de Windows',
        code: `# Pasar Windows a modo oscuro (apps y sistema)\n${DARK_KEY}\nSet-ItemProperty -Path $k -Name AppsUseLightTheme -Value 0\nSet-ItemProperty -Path $k -Name SystemUsesLightTheme -Value 0`,
      },
      {
        label: 'Alternar modo claro y oscuro',
        code: `# Si Windows está en modo claro lo pasa a oscuro, y al revés\n${DARK_KEY}\n$nuevo = if ((Get-ItemProperty -Path $k).AppsUseLightTheme -eq 1) { 0 } else { 1 }\nSet-ItemProperty -Path $k -Name AppsUseLightTheme -Value $nuevo\nSet-ItemProperty -Path $k -Name SystemUsesLightTheme -Value $nuevo`,
      },
      { label: 'Vaciar la papelera', code: '# Vaciar la papelera de reciclaje, sin preguntar\nClear-RecycleBin -Force -ErrorAction SilentlyContinue' },
      { label: 'Limpiar archivos temporales', code: '# Borrar los archivos temporales del usuario (los que estén en uso se saltan)\nRemove-Item "$env:TEMP\\*" -Recurse -Force -ErrorAction SilentlyContinue' },
    ],
  },
  {
    group: 'Portapapeles',
    items: [
      { label: 'Copiar un texto', code: "# Copiar un texto al portapapeles\nSet-Clipboard 'Texto que quieras copiar'" },
      { label: 'Copiar la fecha de hoy', code: "# Copiar la fecha de hoy (2026-12-31) al portapapeles\nGet-Date -Format 'yyyy-MM-dd' | Set-Clipboard" },
      { label: 'Copiar mi IP pública', code: "# Copiar tu IP pública al portapapeles\nInvoke-RestMethod 'https://api.ipify.org' | Set-Clipboard" },
    ],
  },
];

// Anade una plantilla al final de lo que ya hay escrito, separada por una
// linea en blanco, en vez de pisarlo: quien combina dos pasos no pierde el
// primero por pulsar la segunda plantilla.
function insertSnippet(current, snippet) {
  const text = (current || '').replace(/\s+$/, '');
  return text ? `${text}\n\n${snippet}` : snippet;
}

// La linea que representa al script en la lista de ajustes: la primera que
// hace algo, no el comentario con el que abren las plantillas.
function scriptSummary(command) {
  const lines = String(command || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => !l.startsWith('#')) || lines[0] || '';
}

// Pasa lo que devuelve "Probar" (ver scriptRunner.js) a un mensaje y un tipo
// para pintarlo. null = no hay nada que mostrar (el usuario cancelo).
function describeResult(res) {
  if (!res || res.cancelled) return null;
  if (res.error) return { kind: 'error', text: `No se pudo ejecutar PowerShell: ${res.error}` };
  // PowerShell 7 colorea sus errores con secuencias ANSI; en un cuadro de texto
  // se verian como basura. El de Windows (5.1) no las pone, pero cuesta nada.
  const plain = (t) => (t || '').replace(/\u001b\[[0-9;]*m/g, '').trim();
  const out = plain(res.stdout);
  const err = plain(res.stderr);
  if (res.timedOut) {
    const secs = Math.round((res.timeoutMs || 0) / 1000);
    return { kind: 'error', text: `Tardó más de ${secs} s y se detuvo la prueba.` + (err ? `\n${err}` : '') };
  }
  if (res.code === 0) {
    return { kind: 'ok', text: 'Terminó bien.' + (out ? `\n${out}` : '') + (err ? `\n${err}` : '') };
  }
  return { kind: 'error', text: `Falló (código ${res.code}).` + (err ? `\n${err}` : '') + (out ? `\n${out}` : '') };
}

if (typeof module !== 'undefined') module.exports = { SCRIPT_TEMPLATES, insertSnippet, scriptSummary, describeResult };
