<p align="center">
  <img src="assets/icon.png" width="96" alt="Nimbo">
</p>

<h1 align="center">Nimbo</h1>

Un menú radial para Windows: pulsas un atajo de teclado, aparece una rueda con
tus programas alrededor del cursor, eliges uno y desaparece. Sin ventana
principal, sin barra: vive en la bandeja del sistema y sólo se asoma cuando lo
llamas.

[![versión](https://img.shields.io/github/v/release/nexus122/nimbo?label=versi%C3%B3n)](https://github.com/nexus122/nimbo/releases/latest)

<p align="center">
  <img src="assets/demo.gif" width="440" alt="La rueda con la seleccion recorriendo el anillo">
</p>

---

## Qué hace

- **Varias ruedas, un atajo cada una.** Una para el trabajo, otra para juegos,
  otra para lo que quieras. Cada una con su propia combinación de teclas.
- **Cuatro tipos de elemento:** programas instalados, enlaces web, carpetas
  (que se pueden anidar, para agrupar sin llenar la rueda) y scripts.
- **Scripts:** un comando de PowerShell que escribes tú, para todo lo que un
  clic simple no cubre: abrir varias cosas en cola, cerrar un programa, bloquear
  el equipo, cambiar el volumen... El editor trae **plantillas** (programas,
  archivos y web, sistema, portapapeles) para empezar sin saber PowerShell, y un
  botón **Probar** que lo ejecuta y te enseña el resultado sin salir de ahí. Si
  el script parece apagar, reiniciar, bloquear o borrar, Probar te pregunta
  antes. Las **macros** de versiones anteriores se convierten solas en scripts
  al arrancar (con copia del config original en `config.antes-de-macros.json`).
- **Atajo directo por elemento.** Un programa, enlace o script puede tener su
  propia combinación de teclas (el botón ⌨ de su fila) y se lanza desde cualquier
  sitio, sin abrir la rueda. Se comporta igual que al elegirlo en la rueda
  (un programa con «Cerrar si abierto» se cierra si ya estaba abierto). Nimbo
  avisa si la combinación ya la usa otra rueda u otro elemento, o si la tiene
  cogida otra aplicación. Supr mientras capturas la quita.
- **Icono de la web en los enlaces.** Al añadir un enlace, Nimbo busca solo el
  icono de esa web (lo lee de su propia página, sin servicios de terceros). Para
  uno que ya tenías: clic en su icono → «Usar el icono de la web».
- **Duplicar** cualquier elemento (una carpeta se copia entera), y
  **exportar / importar ruedas** a un archivo, para tener copia o pasárselas a
  alguien. Al importar, la rueda entra sin atajo y se aplica con Guardar todo; si
  trae scripts de PowerShell, Nimbo te avisa antes: se ejecutan en tu equipo.
- **Buscar escribiendo.** Con la rueda abierta, escribe una letra y aparece un
  buscador que mira en *toda* la rueda, carpetas incluidas, no solo en el nivel
  que ves: «vsc» encuentra Visual Studio Code, «juegos» lista lo que hay en esa
  carpeta. Flechas o Tab para moverte, Enter para abrir, Esc para volver al
  anillo. Los números siguen abriendo el elemento de esa posición (dentro de la
  búsqueda se escriben, para buscar «7zip»).
- **Se maneja con teclado.** Flechas para moverte por el anillo, `1`-`9` para
  ir directo a un elemento, `Enter` para abrir, `Esc` para salir o retroceder.
- **Toggle:** si el programa ya está abierto, volver a pulsarlo lo cierra.
  Configurable por elemento.
- **Tres formas de añadir un programa:** arrastrarlo a la ventana, elegirlo
  con el explorador, o pegar su ruta.
- **Temas:** Grafito, Papel, Malva, o el que use Windows en cada momento.
- **Cuatro tamaños de rueda**, de S a XL, para que no se quede pequeña en 4K.
- **Reordenar y renombrar** cualquier elemento: la posición en el círculo es
  también la tecla 1-9 que lo abre, así que el orden importa.
- **Respeta los argumentos** del acceso directo (un navegador con un perfil
  concreto, un juego con su launcher).
- **Iconos personalizables** en cualquier elemento, programas incluidos: un emoji
  de la paleta completa, una imagen de tu disco o la URL de una imagen de
  internet (se descarga y se guarda, no hace falta bajarla a mano). En un
  programa, "Usar por defecto" recupera el icono de su `.exe`.
- **Arranque con Windows** opcional, desde el menú de la bandeja.
- **Aviso de versión nueva.** Al arrancar y una vez al día, Nimbo mira si hay una
  release más nueva en GitHub y te avisa con un globo (una vez por versión) y una
  entrada en el menú de la bandeja que abre la página de descarga. Solo avisa: no
  descarga ni instala nada. Se apaga desde la bandeja («Avisar de versiones
  nuevas»); por defecto está encendido. El comprobador automático solo mira al
  arrancar y cada 24 h, y calla si falla; **«Buscar actualizaciones ahora»**, en
  el mismo menú, comprueba al momento y **siempre contesta**: hay versión nueva,
  estás al día, o por qué no se pudo comprobar (el código del error, para
  distinguir una red caída de un proxy o antivirus que intercepta HTTPS). El menú
  también muestra la versión que está corriendo.

## Instalación

**[⬇ Descargar el instalador de la última versión](https://github.com/nexus122/nimbo/releases/latest)**, ejecutarlo y listo.

### Desde el código

Requiere [Node.js](https://nodejs.org/) 18 o superior.

```bash
git clone <este-repo>
cd nimbo
npm install
npm start
```

Al arrancar no verás ninguna ventana: busca el icono en la bandeja del sistema
(junto al reloj). Ahí tienes **Configurar...**, **Iniciar con Windows** y
**Salir**.

## Compilar

```bash
npm run pack     # aplicacion suelta en dist/win-unpacked/ (recomendado)
npm run dist     # ademas, instalador NSIS en dist/
```

`npm run pack` deja **`dist/win-unpacked/Nimbo.exe`**, que ya es una
aplicación completa y portable: se puede ejecutar o anclar tal cual, sin
instalar nada.

> **Cierra la aplicación antes de compilar.** `electron-builder` reescribe
> `dist/win-unpacked/` entero, y si el `.exe` está en uso Windows le impide
> sustituir los ficheros: la build muere a medias y deja el paquete
> inservible — le faltan los `.pak` de Chromium, que es donde vive hasta la
> hoja de estilos por defecto, así que la aplicación arranca mostrando HTML
> crudo. Los dos scripts lo comprueban antes de empezar
> (`check-not-running.js`) y se niegan a arrancar si te lo dejas abierto. Si
> ya te ha pasado: borra `dist/win-unpacked/` y vuelve a compilar.

### El fallo de los symlinks de `winCodeSign`

`electron-builder` baja sus herramientas para Windows (entre ellas `rcedit`,
que es quien incrusta el icono y la version en el `.exe`) dentro de un `.7z`
que **tambien** trae enlaces simbolicos de macOS. Windows no deja crearlos sin
privilegios, `7za` devuelve error y electron-builder aborta:

```
ERROR: Cannot create symbolic link ... winCodeSign\...\libcrypto.dylib
```

Afecta a `pack` igual que a `dist`, y lo peligroso es que **no siempre se nota**:
`dist/win-unpacked/` puede quedar completo y arrancar, pero con el icono y los
metadatos de Electron en vez de los de Nimbo. Compruebalo asi:

```powershell
(Get-Item dist\win-unpacked\Nimbo.exe).VersionInfo.ProductName   # Nimbo, no Electron
```

Los dos enlaces que fallan son de macOS y aqui no sirven para nada, asi que
basta con extraer el paquete a mano ignorandolos, con el nombre exacto que
electron-builder busca en su cache:

```bash
CACHE="$LOCALAPPDATA/electron-builder/Cache/winCodeSign"
./node_modules/7zip-bin/win/x64/7za.exe x -y "$CACHE"/*.7z -o"$CACHE/winCodeSign-2.6.0"
```

Con esa carpeta ya en su sitio no vuelve a descargar, y las builds salen
limpias. Las alternativas, si prefieres conceder el privilegio: activar el
**Modo de desarrollador** (Configuracion -> Sistema -> Para desarrolladores) o
lanzar la build desde una terminal **como administrador**.

Ojo con la cache si has sufrido esto: cada intento fallido deja una carpeta
huerfana y su `.7z` de 5,6 MB en `winCodeSign/`. Se acumulan rapido (llegaron a
225 MB aqui); se pueden borrar todas menos `winCodeSign-2.6.0`.

### Publicar una versión

`.github/workflows/release.yml` compila y publica sola al empujar un tag:

```bash
npm version 0.3.0 --no-git-tag-version   # o edita package.json a mano
git commit -am "Version 0.3.0" && git push
git tag v0.3.0 && git push origin v0.3.0
```

Corre los tests, comprueba que el tag coincide con `package.json`, compila el
NSIS en Windows y crea la release con el instalador y las notas generadas de
los commits. Si el tag y la versión no cuadran, falla antes de publicar nada.

Para actualizar: ejecutar el instalador nuevo encima del anterior. No hace
falta desinstalar y la configuración (`%APPDATA%\Nimbo\config.json`) no se
toca; cierra Nimbo desde la bandeja antes de instalar.

## Uso

### La rueda

El atajo por defecto de la rueda "Principal" es <kbd>Ctrl</kbd> +
<kbd>Shift</kbd> + <kbd>Space</kbd>. Vuelve a pulsarlo para cerrarla, o haz
click fuera.

| Tecla | Qué hace |
|---|---|
| <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> | Mover la selección por el anillo (da la vuelta) |
| <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> | Igual, hacia delante y hacia atrás |
| <kbd>1</kbd> … <kbd>9</kbd> | Abrir directamente ese elemento (el número va en la etiqueta) |
| <kbd>Enter</kbd> / <kbd>Espacio</kbd> | Abrir el seleccionado |
| <kbd>Esc</kbd> / <kbd>Retroceso</kbd> | Salir de una carpeta, o cerrar la rueda |

El botón del centro es <kbd>⚙</kbd> en el nivel raíz (abre la configuración) y
<kbd>⬅</kbd> dentro de una carpeta.

### La configuración

Desde la bandeja → **Configurar...**, o pulsando el centro de la rueda.

- **Ruedas** (columna izquierda): crear, seleccionar y ver el atajo de cada una.
- **Atajo:** click en el botón y pulsa la combinación. Necesita al menos un
  modificador (Ctrl, Alt, Shift o Win). Si la combinación ya la usa otra rueda
  o cualquier otra aplicación del sistema, te lo dice y no la asigna.
- **Añadir programa / enlace / carpeta.** Máximo **8 elementos por nivel** — la
  rueda tiene un tamaño fijo y a partir de ahí las etiquetas se solapan. Si
  necesitas más, agrupa en carpetas. Un enlace acepta también una ruta del
  equipo (`D:\Proyectos`, `\\servidor\comun`): la abre el explorador.

### Añadir un programa

Pulsando **+ Añadir programa** se abre un panel con tres caminos, y ninguno
escanea nada (hubo un buscador entre los instalados, pero tardaba varios segundos
con la ventana bloqueada y casi nunca hacía falta):

| Cómo | Cuándo conviene |
|---|---|
| **Arrastrar y soltar** sobre la ventana | Lo más rápido: arrastra el `.exe` o su acceso directo desde el escritorio, el menú Inicio o el explorador. Admite varios a la vez. |
| **🗂 Examinar...** | Cuando sabes dónde está pero no lo tienes a mano para arrastrar. |
| **Pegar la ruta** en el campo del panel y pulsar Intro | Cuando ya tienes la ruta copiada. Acepta comillas alrededor, que es como la copia el explorador. Si falla, el motivo sale en el propio panel y la ruta se queda para corregirla. |

Se aceptan `.exe` y `.lnk`. De un acceso directo se resuelve el programa al que
apunta, pero se conserva **el nombre del acceso directo** (arrastras "Google
Chrome", no quieres que acabe llamándose "chrome").

Lo que sueltes cae en el nivel que estés editando si el panel está abierto, o
en la raíz de la rueda seleccionada si no.
- **"Cerrar si abierto":** por elemento, decide si volver a lanzarlo cierra el
  programa en vez de abrir otra instancia.
- **Tema** y **tamaño de la rueda** (abajo a la izquierda): se aplican y se
  guardan al instante, no esperan al botón de Guardar. El tamaño se ve la
  próxima vez que abras la rueda.
- **▲▼ para reordenar** y **✏️ para renombrar**, en cada fila. El número de la
  izquierda es la tecla que abre ese elemento en la rueda.
- **Arrastrar una fila** hace lo mismo y algo más: soltándola sobre la mitad
  superior o inferior de otra se coloca antes o después, y soltándola **en el
  centro de una carpeta** se mete dentro. Sacar algo de una carpeta es
  soltarlo sobre una fila del nivel de arriba. Y soltándola **sobre otra rueda
  de la columna izquierda** se la lleva a esa rueda, al final.
- **▾ para plegar** una carpeta, y **Plegar todo** arriba del árbol para todas
  a la vez. Es solo para mirar: no se guarda.
- Un programa **tachado y en rojo** es uno cuyo `.exe` ya no está (lo has
  desinstalado o movido). En la rueda no haría nada; se comprueba al abrir
  esta ventana.
- El resto de cambios **no se guardan solos**: pulsa **Guardar todo** o
  **Ctrl+S**. Si cierras la ventana con cambios pendientes, te avisa.

La configuración vive en:

```
%APPDATA%\Nimbo\config.json
```

## Temas

Cuatro opciones: **Grafito** (pizarra fría con acento latón), **Papel** (blanco
frío con tinta teal), **Malva** (berenjena con coral) y **Automático**, que
sigue el modo claro/oscuro de Windows sin necesidad de reiniciar.

Todos los colores viven en `renderer/theme.css` como variables CSS, y las
comparten la rueda y la ventana de ajustes. Añadir un tema es añadir un bloque
`[data-theme='...']` ahí y una entrada en la lista `THEMES` de `settings.js`;
no hay ningún color escrito a mano fuera de ese fichero.

Para verlos los tres a la vez sin abrir la aplicación, abre
`preview/themes.html` en el navegador (doble clic, no hace falta servidor). Es
la rueda real con datos de mentira: sirve para juzgar paletas y para probar el
sector de luz con las flechas.

## Estructura

```
main.js            Proceso principal: ventanas, atajos globales, bandeja, IPC
preload.js         Puente aislado renderer ↔ main (window.nimbo)
appScanner.js      Alta de programas sueltos: valida la ruta y resuelve accesos directos
processUtils.js    Detectar y cerrar procesos ya en marcha
updateCheck.js     Mirar si hay una release más nueva (solo avisa; testeable)
faviconFetch.js    Buscar el icono de una web y devolverlo como data-URL (testeable)
wheelsIO.js        Exportar e importar ruedas: leer, limpiar y renumerar el archivo (testeable)
scriptRunner.js    Lanzar PowerShell y probar un script con tope de tiempo (testeable)
iconFetch.js       Descargar una imagen por URL y devolverla como data-URL (testeable)
tools/gen-emojis.js  Regenera renderer/emojiData.js desde la lista oficial de Unicode
tools/check-script-templates.js  Pasa las plantillas de script por el parser de PowerShell
assets/
  logo.svg              La marca sobre transparente (bandeja)
  icon.svg / icon.png   Icono de aplicacion, con fondo (ventanas e instalador)
  tray.png              El de la bandeja, transparente
  wordmark.svg          NIMBO monolineal; la O es el propio simbolo
renderer/
  theme.css             Paletas: todas las variables de color, para las dos ventanas
  radial.html/css/js    La rueda
  settings.html/js      La ventana de configuración
  treeMove.js           Mover items en el árbol de ajustes (puro, testeable)
  iconView.js           Qué icono se pinta y cómo se interpreta el campo del selector
  emojiData.js          La paleta de emojis (generada, no editar a mano)
  search.js             Búsqueda dentro de la rueda: puntuar y ordenar resultados (puro, testeable)
  shortcuts.js          Qué atajos hay en uso y de quién (ruedas y elementos; puro, testeable)
  scriptHelp.js         Plantillas de script y formato del resultado de Probar (puro, testeable)
preview/themes.html   Las tres paletas lado a lado, sin arrancar la app
preview/logo.html     La marca a sus tamanos reales, incluido el de 16 px
test_radial.js        Check de la navegación del anillo
test_appscanner.js    Check del alta de programas
test_treemove.js      Check de reordenar y meter/sacar de carpetas
test_iconview.js      Check de qué icono se pinta y de lo que se escribe en el selector
test_iconfetch.js     Check de la descarga de iconos por URL, contra un servidor local
test_search.js        Check de la búsqueda: puntuación, carpetas, varias palabras, pila de niveles
test_shortcuts.js     Check de los atajos en uso, choques y duplicados
test_updatecheck.js   Check del aviso de versión nueva, contra un servidor local
test_main.js          Humo de main.js con un electron de mentira: carga, bandeja y aviso de versión
test_favicon.js       Check de la búsqueda de favicons, contra un servidor local
test_wheelsio.js      Check de exportar/importar ruedas y de limpiar un archivo ajeno
test_scripthelp.js    Check de las plantillas y del resultado de Probar
test_scriptrunner.js  Check de cómo se lanza PowerShell, el tope de tiempo y el aviso previo
test_preload.js       Check de que main.js y preload.js exponen los mismos canales
```

## Notas de implementación

Cosas que parecen raras y no lo son. Están comentadas en el código, pero
conviene saberlas antes de "simplificarlas":

- **`disable-features=CalculateNativeWinOcclusion`.** La detección nativa de
  ventanas ocultas de Chromium choca con ventanas transparentes y
  always-on-top en Windows 10/11 y provoca un crash nativo.
- **Los `.lnk` se resuelven con PowerShell, no con `shell.readShortcutLink()`.**
  Esa API de Electron tumba el proceso entero (fallo `NOTREACHED` de Chromium,
  no capturable con `try/catch`) ante accesos directos mal formados. En un
  proceso aparte, un shortcut roto como mucho se falla a sí mismo.
- **Cierre forzado sólo para procesos sin ventana.** Un programa con ventana
  puede tener cambios sin guardar, así que se le pide un cierre normal. Los de
  bandeja (sin `MainWindowHandle`) no tienen ese riesgo.
- **El autoarranque en desarrollo se escribe a mano en el registro.**
  `app.setLoginItemSettings()` no entrecomilla las rutas, y eso rompe el
  arranque en cualquier cuenta de Windows cuyo nombre de usuario tenga un
  espacio.
- **`window.prompt()` no existe en Electron** (`confirm()` sí), de ahí el
  diálogo propio.
- **`electronDist` apunta al Electron de `node_modules`.** Por defecto
  `electron-builder` se descarga su propia copia del mismo binario que `npm
  install` ya bajo; apuntarlo al local ahorra la descarga y evita que la build
  dependa de que las releases de GitHub respondan.
- **No hay forma de listar los atajos globales ocupados en Windows.** Lo único
  posible es intentar registrar uno y ver si entra; eso hace `check-shortcut`.
- **El config se escribe a un temporal y se renombra encima.** `rename` es
  atómico en el mismo volumen: un corte a media escritura deja el config
  anterior intacto en vez de un JSON truncado. Y si el fichero existe pero no
  se puede leer, se aparta a `config.corrupto-<marca>.json` en vez de
  machacarse — un error transitorio (un antivirus mirándolo) no debe costarte
  todas tus ruedas.
- **La rueda se agranda escalando el diseño de 480 px entero**, no recalculando
  radios y tamaños de fuente. Una sola fuente de verdad: nada puede quedar a
  una escala distinta del resto.

## Limitaciones conocidas

- La rueda sale centrada en el monitor, no bajo el cursor. Es deliberado: evita
  los casos raros al invocarla cerca de un borde.
- **Si `config.json` no se puede leer** (antivirus, permisos, bloqueo), Nimbo
  arranca con la configuración por defecto y **no deja guardar** hasta que se
  reinicie: tus ruedas siguen intactas en el fichero y guardar las vacías se
  las llevaría por delante.
- **`Get-Process` no ve la ruta de los procesos elevados.** Está comprobado que
  `Get-CimInstance Win32_Process` tampoco los ve desde una sesión sin elevar
  (mismos procesos ilegibles por ambas vías), así que no hay forma de
  confirmarlos por ruta sin elevar Nimbo entero. En ese caso se cierran por
  nombre de ejecutable, con la misma regla que el resto (forzado solo si no
  tienen ventana), y si Windows rechaza el cierre se avisa por globo de la
  bandeja en vez de fallar en silencio.
- **Una sola instancia.** Si intentas abrir Nimbo con Nimbo ya en marcha, la
  segunda se cierra y la primera abre la configuración. En desarrollo esto
  significa que `npm start` se cierra solo si tienes la versión instalada
  abierta: comparten config y atajos, no pueden convivir.
- Sólo Windows. Los accesos directos, el autoarranque y el cierre de
  procesos dependen del registro, `taskkill` y el menú Inicio.

## Licencia

[MIT](LICENSE). Haz lo que quieras con esto: usarlo, modificarlo, distribuirlo
o venderlo, siempre que mantengas el aviso de copyright. Sin garantia de
ningun tipo.
