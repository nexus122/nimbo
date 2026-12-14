// Regenera renderer/emojiData.js desde la lista oficial de Unicode:
//   node tools/gen-emojis.js
// No forma parte del arranque ni de la compilacion: el resultado se sube al
// repo, asi que Nimbo sigue sin dependencias ni red para pintar la paleta.
//
// Se descartan a proposito:
//  - Banderas: Windows las pinta como dos letras (AR, ES...), no como bandera.
//  - Variantes de tono de piel: multiplican la lista por cinco y el selector
//    de icono no las necesita.
//  - Todo lo posterior a MAX_VERSION: un emoji que el Segoe UI Emoji del
//    usuario no conoce sale como un cuadrado vacio, peor que no ofrecerlo.
//    Subir este numero es lo unico que hay que tocar para ofrecer mas.
const fs = require('fs');
const path = require('path');

const URL = 'https://unicode.org/Public/emoji/latest/emoji-test.txt';
const MAX_VERSION = 14.0;
const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/u;

const GROUPS = {
  'Smileys & Emotion': { name: 'Caras', icon: '😀' },
  'People & Body': { name: 'Personas', icon: '👋' },
  'Animals & Nature': { name: 'Naturaleza', icon: '🐶' },
  'Food & Drink': { name: 'Comida', icon: '🍔' },
  'Travel & Places': { name: 'Viajes', icon: '🚗' },
  Activities: { name: 'Actividades', icon: '⚽' },
  Objects: { name: 'Objetos', icon: '💡' },
  Symbols: { name: 'Simbolos', icon: '❤️' },
};

function parse(text) {
  const byGroup = new Map();
  let group = null;
  for (const line of text.split('\n')) {
    const g = line.match(/^# group: (.+)$/);
    if (g) {
      group = g[1].trim();
      continue;
    }
    if (!group || !GROUPS[group] || line.startsWith('#') || !line.trim()) continue;
    // 1F600 ; fully-qualified # 😀 E1.0 grinning face
    const m = line.match(/;\s*(\S+)\s*# (\S+) E(\d+\.\d+) /);
    if (!m || m[1] !== 'fully-qualified') continue;
    if (parseFloat(m[3]) > MAX_VERSION || SKIN_TONE.test(m[2])) continue;
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(m[2]);
  }
  return Object.keys(GROUPS)
    .filter((k) => byGroup.has(k))
    .map((k) => ({ ...GROUPS[k], emojis: byGroup.get(k) }));
}

async function main() {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`${URL}: ${res.status}`);
  const groups = parse(await res.text());
  const body = groups
    .map((g) => `  { name: '${g.name}', icon: '${g.icon}', emojis: '${g.emojis.join(' ')}'.split(' ') },`)
    .join('\n');
  const out = `// GENERADO por tools/gen-emojis.js desde la lista oficial de Unicode. No editar a mano.
// Cada grupo: { name, icon (el de su pestana), emojis }.
const EMOJI_GROUPS = [
${body}
];

if (typeof module !== 'undefined') module.exports = { EMOJI_GROUPS };
`;
  fs.writeFileSync(path.join(__dirname, '..', 'renderer', 'emojiData.js'), out);
  console.log(groups.map((g) => `${g.name}: ${g.emojis.length}`).join('\n'));
  console.log('total:', groups.reduce((n, g) => n + g.emojis.length, 0));
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { parse };
