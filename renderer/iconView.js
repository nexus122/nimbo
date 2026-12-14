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

if (typeof module !== 'undefined') module.exports = { iconView, setItemIcon };
