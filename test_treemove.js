const assert = require('assert');
const { moveTreeItem, containsList, launchCommand, duplicateItem } = require('./renderer/treeMove');

const MAX = 8;
const names = (list) => list.map((i) => i.name).join(',');

// Arbol de partida: a, F(x, y), b
function tree() {
  return [
    { id: '1', type: 'app', name: 'a' },
    { id: '2', type: 'folder', name: 'F', items: [{ id: '3', type: 'app', name: 'x' }, { id: '4', type: 'app', name: 'y' }] },
    { id: '5', type: 'app', name: 'b' },
  ];
}

// Reordenar hacia abajo en el mismo nivel: el indice del destino se corre al
// sacar el item, y es justo donde mas facil es equivocarse.
let t = tree();
assert.strictEqual(moveTreeItem(t, 0, t, t[2], 'after', MAX), null);
assert.strictEqual(names(t), 'F,b,a');

// Reordenar hacia arriba
t = tree();
assert.strictEqual(moveTreeItem(t, 2, t, t[0], 'before', MAX), null);
assert.strictEqual(names(t), 'b,a,F');

// Meter en una carpeta
t = tree();
assert.strictEqual(moveTreeItem(t, 0, t, t[1], 'inside', MAX), null);
assert.strictEqual(names(t), 'F,b');
assert.strictEqual(names(t[0].items), 'x,y,a');

// Sacar de una carpeta al nivel de arriba
t = tree();
assert.strictEqual(moveTreeItem(t[1].items, 0, t, t[0], 'after', MAX), null);
assert.strictEqual(names(t), 'a,x,F,b');
assert.strictEqual(names(t[2].items), 'y');

// Una carpeta dentro de una descendiente suya se rechaza sin tocar nada
t = tree();
const inner = { id: '6', type: 'folder', name: 'G', items: [] };
t[1].items.push(inner);
assert.match(moveTreeItem(t, 1, t[1].items, inner, 'inside', MAX), /dentro de sí misma/);
assert.match(moveTreeItem(t, 1, t[1].items, inner, 'before', MAX), /dentro de sí misma/);
assert.strictEqual(names(t), 'a,F,b');
assert.strictEqual(names(t[1].items), 'x,y,G');

// El tope solo aplica al cambiar de nivel: reordenar en un nivel lleno vale
t = tree();
assert.match(moveTreeItem(t, 0, t, t[1], 'inside', 2), /máximo/);
assert.strictEqual(names(t), 'a,F,b');
assert.strictEqual(moveTreeItem(t, 0, t, t[2], 'after', 2), null);
assert.strictEqual(names(t), 'F,b,a');

// Soltar sobre uno mismo no es un error, simplemente no hace nada
t = tree();
assert.strictEqual(moveTreeItem(t, 0, t, t[0], 'before', MAX), null);
assert.strictEqual(names(t), 'a,F,b');

// 'end': mover a otra lista entera (a otra rueda), sin item de destino
t = tree();
const otra = [{ id: '9', type: 'app', name: 'z' }];
assert.strictEqual(moveTreeItem(t, 1, otra, null, 'end', MAX), null);
assert.strictEqual(names(t), 'a,b');
assert.strictEqual(names(otra), 'z,F');
assert.match(moveTreeItem(t, 0, otra, null, 'end', 2), /máximo/);
assert.strictEqual(names(t), 'a,b');

// containsList: nietos incluidos
const outer = { type: 'folder', items: [{ type: 'folder', items: [] }] };
assert.strictEqual(containsList(outer, outer.items[0].items), true);
assert.strictEqual(containsList(outer, []), false);
assert.strictEqual(containsList({ type: 'app' }, []), false);

// launchCommand: la traduccion a PowerShell con la que config.js convierte las macros antiguas
assert.strictEqual(
  launchCommand({ type: 'app', execPath: 'C:\\Apps\\a.exe' }),
  "Start-Process -FilePath 'C:\\Apps\\a.exe'"
);
assert.strictEqual(
  launchCommand({ type: 'app', execPath: 'C:\\Apps\\a.exe', args: '--flag valor' }),
  "Start-Process -FilePath 'C:\\Apps\\a.exe' -ArgumentList '--flag valor'"
);
assert.strictEqual(launchCommand({ type: 'link', url: 'https://x.com' }), "Start-Process 'https://x.com'");
assert.strictEqual(launchCommand({ type: 'script', command: 'Get-Date' }), 'Get-Date');
// comillas simples dentro del valor no rompen el comando (se doblan, sintaxis de PowerShell)
assert.strictEqual(launchCommand({ type: 'link', url: "https://x.com/o'brien" }), "Start-Process 'https://x.com/o''brien'");

// duplicateItem: justo debajo, con ids nuevos y nombre de copia
let nid = 100;
const newId = () => String(++nid);
t = tree();
assert.strictEqual(duplicateItem(t, 0, MAX, newId), null);
assert.strictEqual(names(t), 'a,a (copia),F,b');
assert.notStrictEqual(t[1].id, t[0].id);
assert.strictEqual(t[0].name, 'a', 'el original no cambia de nombre');
// una carpeta se copia entera, con ids nuevos tambien por dentro y sin compartir el array
t = tree();
assert.strictEqual(duplicateItem(t, 1, MAX, newId), null);
assert.strictEqual(names(t), 'a,F,F (copia),b');
assert.strictEqual(names(t[2].items), 'x,y');
assert.ok(t[2].items.every((c, i) => c.id !== t[1].items[i].id), 'ids de dentro nuevos');
assert.notStrictEqual(t[2].items, t[1].items);
t[2].items.pop();
assert.strictEqual(t[1].items.length, 2, 'cambiar la copia no toca el original');
// la copia no hereda el atajo (ni la carpeta copiada, el de lo que lleva dentro)
t = [{ id: '1', type: 'app', name: 'a', shortcut: 'Control+Alt+A' }, { id: '2', type: 'folder', name: 'F', items: [{ id: '3', type: 'app', name: 'x', shortcut: 'Control+Alt+X' }] }];
assert.strictEqual(duplicateItem(t, 0, MAX, newId), null);
assert.strictEqual(t[1].shortcut, undefined);
assert.strictEqual(t[0].shortcut, 'Control+Alt+A', 'el original conserva el suyo');
assert.strictEqual(duplicateItem(t, 2, MAX, newId), null);
assert.strictEqual(t[3].items[0].shortcut, undefined);
assert.strictEqual(t[2].items[0].shortcut, 'Control+Alt+X');
// nivel lleno: no copia
t = tree();
assert.match(duplicateItem(t, 0, 3, newId), /máximo/);
assert.strictEqual(t.length, 3);

console.log('test_treemove: OK');
