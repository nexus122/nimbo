// Que icono se dibuja para un item de la rueda. Vive fuera de radial.js y
// settings.js, y sin tocar el DOM, para que los dos pinten lo mismo y para
// probarlo con node a secas (test_iconview.js). Cada renderer lo carga con un
// <script> antes que a si mismo, asi que aqui es una funcion global.

const DEFAULT_EMOJI = { folder: '📁', macro: '⚡', script: '📜', link: '🔗' };

// Devuelve { kind: 'image' | 'emoji', value }.
//
// Un programa tiene DOS campos a proposito: `icon` es el que extrae Nimbo del
// .exe al anadirlo y no se toca nunca; `customIcon` es lo que elige el
// usuario encima. Asi "Usar por defecto" solo borra `customIcon` y el icono
// original sigue ahi, sin tener que volver a leerlo del ejecutable (que puede
// haberse movido). Carpetas, macros, scripts y enlaces no tienen icono
// original, y siguen guardando su eleccion en `icon` como siempre.
function iconView(item) {
  const chosen = item.type === 'app' ? item.customIcon : item.icon;
  if (chosen) {
    return chosen.startsWith('data:') ? { kind: 'image', value: chosen } : { kind: 'emoji', value: chosen };
  }
  if (item.type === 'app') return { kind: 'image', value: item.icon || '' };
  return { kind: 'emoji', value: DEFAULT_EMOJI[item.type] || DEFAULT_EMOJI.link };
}

// Aplica la eleccion del selector ('reset', emoji o data-URL) al campo que
// toca segun el tipo.
function setItemIcon(item, result) {
  const field = item.type === 'app' ? 'customIcon' : 'icon';
  item[field] = result === 'reset' ? null : result;
}

// Lo que el usuario escribe en el campo del selector: una URL de imagen o un
// emoji. Devuelve { kind: 'url' | 'emoji', value }, { kind: 'error', message }
// o null si esta vacio. Solo clasifica: bajar la imagen es cosa del proceso
// principal (iconFetch.js), que es quien tiene red sin restricciones de CSP.
const MAX_EMOJI_LENGTH = 16; // un emoji con ZWJ (familia, bandera con tono) llega a 11 unidades

function parseIconInput(text) {
  const t = (text || '').trim();
  if (!t) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return { kind: 'url', value: t };
  // Sin esquema pero con pinta de dominio (imgur.com/x.png): lo mas probable es
  // un enlace pegado sin http://, no un emoji de 12 letras.
  if (/^[\w-]+(\.[\w-]+)+\/\S*$/.test(t)) return { kind: 'url', value: 'https://' + t };
  if (t.length > MAX_EMOJI_LENGTH) return { kind: 'error', message: 'Escribe un emoji o una URL que empiece por http:// o https://' };
  return { kind: 'emoji', value: t };
}

if (typeof module !== 'undefined') module.exports = { iconView, setItemIcon, parseIconInput };
