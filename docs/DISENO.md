# Diseño de PiCode

## ✨ Experiencia del chat y primer arranque

El chat indica cuándo se está generando una imagen y muestra el resultado de las herramientas compatibles. Las vistas previas se guardan en una ubicación temporal, se retiran al cerrar PiCode o tras 24 horas y permiten abrir la imagen desde el chat.

> *"Quiero que cualquier generación de imagen sea con el diseño que hicimos"* — 2026-11-26

**Cualquier herramienta que genere imágenes usa ese diseño**, sin depender del proveedor, del modelo ni del nombre de la herramienta (`extensions/picode/src/generated-images.ts`):

- **Imagen dentro de la respuesta**: vale para cualquier herramienta, también el modo código de pi (`codemode`) y los MCP desconocidos.
- **Fichero guardado** nombrado en el texto, aunque lleve palabras alrededor (NaN: «Image saved to C:\…\x.jpg (source URL: …)»), en una lista, con espacios en el nombre o como `file://`.
- **Enlace**: se descarga solo por `https`, con un máximo de 20 s y 8 MB, y solo si es una imagen de verdad. Si la herramienta guardó también el fichero, se usa el fichero.
- Para ficheros y enlaces, la herramienta tiene que ser de crear imágenes: por su nombre (`generate_image`, `flux`, `dall-e`, `text_to_image`, `imagen`…), o porque junta algo de imagen con algo de crear.
- **No** tienen vista previa las herramientas que miran imágenes que ya existían: leer un fichero, capturas del navegador, listados o búsquedas.
- La misma imagen devuelta dos veces sale una vez, y como mucho cuatro por herramienta.

> *"Revisa que siempre se vea la imagen generada en su thumbnail por que cambio de sesión y deja de verse."* — 2026-11-28

**Al volver a una conversación, sus imágenes vuelven** con la misma tarjeta, al final de la respuesta de su turno (`sessionReplay` en `sessions-provider.ts`). Se rehacen desde lo que la herramienta respondió y quedó en el transcript: la imagen de dentro de la respuesta y los ficheros guardados que sigan en el disco. Los enlaces no se descargan al reabrir, para que abrir una conversación no espere a la red.

> *"haz que cuando hagas click en la imagen se abra su preview en un popup y puedas hacer varias cosas como aquí (ediciónes de imagenes de tamaño, etc)."* — 2026-11-28

**Pulsar una imagen del chat abre su vista previa en una ventana** sobre el editor oscurecido (`picodeImageViewer.ts`, comando `picode.chat.openImage`; el clic se engancha en `chatMarkdownContentPart.ts`). Ctrl+clic sigue abriendo el fichero en el editor.

- **Ver**: zoom con la rueda, los botones o `+`/`-`; `0` ajusta a la ventana y `1` muestra el tamaño real (también con doble clic). Si la imagen no cabe, se arrastra para moverla. Con varias imágenes en la conversación se pasa de una a otra con las flechas.
- **Editar**: girar (`R`, `Shift+R`), voltear (`H`, `V`), recortar arrastrando un recuadro (`C`, Enter para aplicar) y cambiar el tamaño (`S`) con ancho y alto, proporciones bloqueables y atajos de 25 %, 50 %, 75 % y 200 %. Deshacer (`Ctrl+Z`) y *Volver al original*.
- **Llevársela**: copiar (`Ctrl+C`), *Guardar como…* (`Ctrl+S`; PNG, JPEG o WebP según el nombre), *Añadir al chat* (adjunta la imagen, editada o no, al chat abierto para pedirle cambios a pi), abrir en el editor y mostrar en la carpeta.
- El original nunca se toca: los cambios solo salen al copiar, guardar o adjuntar.
- La aritmética (zoom, ajuste, tamaño, recorte, formato al guardar) vive aparte en `picodeImageViewerData.ts`, con sus pruebas.

> *"me gustaría que como aquí cuando el plan se desarrolla en la vista agéntica se muestre en un archivo a parte y no en mitad del chat."* · *"y que ese plan se guarde o algo no? para poder volver a revisarlo"* — 2026-11-30

**📋 Modo plan, como en Claude Code.** El interruptor *Plan* del cuadro del chat (junto al nivel de razonamiento) o `/plan` lo enciende para ese chat; `/plan <tarea>` lo enciende y planifica la tarea. Mientras está encendido:

- pi **no cambia nada**: `edit` y `write` se rechazan y `bash` solo deja pasar órdenes de lectura (`ls`, `cat`, `grep`, `git status`, `git diff`…). La lista sigue la del ejemplo de plan de pi.
- Cuando el plan está listo, pi llama a `present_plan`. El plan **se guarda** con su conversación en el perfil de PiCode (`<perfil>/plans/<id de sesión>/`; con un pi externo, en el almacén del editor; nunca en `~/.pi`) y **se abre como documento aparte**: en *Agent*, al lado del chat. En el chat solo queda una tarjeta corta con *Open plan*.
- El chat pregunta *Approve and start* / *Keep planning*. Aprobar apaga el modo y pi empieza en el mismo turno; seguir lo deja encendido y el plan siguiente sustituye al guardado (uno por conversación).
- También vale contestar con tus palabras («claro», «cambia el paso 2»): pi lee la respuesta y, si es un sí, sale del modo plan (`exit_plan_mode`, que solo funciona justo después de esa respuesta) y empieza.
- **El plan es de su sesión:** se guarda como `<perfil>/plans/<id de sesión>/<título>.md`, así la pestaña lleva el título del plan. Solo se ve mientras su sesión está delante: al cambiar a otra se cierra y al volver se reabre. Si cierras tú la pestaña, no vuelve sola.
- Para volver a revisarlo: *Open plan* en la tarjeta del chat, o clic derecho en la sesión → *Open Plan*.

Dónde vive: `extensions/picode/src/plan-mode.ts` (la extensión que lleva cada chat, con sus pruebas), `plan-mode-ui.ts` (dónde se guarda y cómo se abre) y `picodeChatPlanChip.ts` (el interruptor).

> *"pero no quiero una viso predeterminado quiero algo con mejor diseño algo que avise al usuario que se ha saltado esa opción del setup y para que el chat funcione necesita un proveedor y elegir modelo"* — 2026-12-03

**🚀 Preparar el chat, en el propio chat.** Si falta un proveedor o un modelo, una tarjeta flota justo encima del cuadro de escribir (en *Agent* y en *Editor*; `picodeSetupNudge.ts`). Si se saltó el asistente lo dice (*You skipped this part of the setup*; el asistente deja `skipped: true` en `onboarding.json`). Lleva dos pasos, *Connect a provider* y *Choose a model*, que se marcan solos en cuanto se cumplen, se hagan desde donde se hagan; *Open the full setup* abre el asistente. Ocupa el ancho de la caja del chat y no se puede cerrar: sigue ahí hasta que los dos pasos están hechos (*«hasta que no tengas un proveedor + modelo que siempre salga explicando que te queda»*, 2026-12-10). Con los dos pasos hechos dice *All set!* un momento y se va. Sin animaciones con *Reduce motion*.

> *"Quiero que el picode de bienvenida de sesión sea animado"* · *"y podría saludar?"* · *"mejora el saludo"* — 2026-12-03

**👋 El robot del saludo está vivo.** En el chat vacío, la marca de PiCode aparece de un salto, flota, parpadea y su antena late. Al aparecer, y cada vez que le pasas el ratón por encima, saluda: coge impulso, levanta el brazo derecho y mueve la mano desde el codo, con los ojos en `^ ^`, el cuerpo inclinado, un saltito de la antena y dos rayitas junto a la mano. En reposo el dibujo es el de siempre. Con *Reduce motion* (o el ajuste del sistema) se queda quieto. Solo en el chat: la página *Welcome* usa la marca sin animar. Dónde vive: `buildPicodeProductLogo({ animated: true })` en `picodeProductLogo.ts` (las piezas), `chatViewWelcome.css` (el movimiento) y `chatViewWelcomeController.ts` (cuándo saluda).

**✨ Los iconos de *Settings* se mueven, cada uno con su escena.** Cada icono del menú lateral está dibujado por piezas y, al pasar el ratón, hace un gesto corto y una sola vez, propio de lo que representa: en *General* los circulitos se deslizan por sus barras, en *Themes* el pincel moja cada hueco de la paleta y le da color, en *Files* la hoja de delante pasa y deja ver la de detrás, el robot de *Chat and agent* parpadea, el cursor de *Terminal* escribe y parpadea, los discos de *Memory* se encienden uno tras otro, la flecha de *Updates* cae, el ojo mira a los lados y parpadea, las teclas se pulsan en orden, el corazón late con su onda, la flecha de *Import* entra en la caja, la persona de *Account* asiente, las flechas de *Cloud sync* giran, el enchufe conecta con una chispa, el escudo vuelve a dibujar su marca, la aguja de *Status* barre, la pantalla de *Providers and models* escribe sus líneas, los dos robots de *Agents* saltan por turnos, la estrella de *Gentle AI* gira y centellea, la bombilla de *Skills* se enciende, los pilotos de *MCP servers* parpadean, la tapa de *Packages* se abre, la llave de *Tools* aprieta, las barras de *Usage limits* crecen y las líneas de *All settings* entran. *Editor* conserva su icono y se estira.

**🧩 Lo mismo arriba, a la derecha y en la columna de sesiones.** Los botones de la barra de arriba, las pestañas de la barra derecha (y del lateral en *Editor*) y la columna de sesiones usan los mismos dibujos: el robot del interruptor parpadea y el `</>` abre sus corchetes (también al cambiar de diseño), las barras laterales y el panel de abajo entran deslizándose si están abiertos o asoman si están cerrados, *Personalizar diseño* recoloca sus zonas, la lupa busca, la rama se vuelve a dibujar, el triángulo de *Problemas* tiembla, la salida sube sus líneas, el bicho corretea, la pieza de *Extensiones* encaja, en *New session* el bocadillo se dibuja y le sale un **+** dentro, el **+** de *Projects* se encoge y rebota, los libros de *Artefactos* se mueven, el engranaje gira, la carpeta enseña una hoja, *Actualizar* da la vuelta y el embudo de *Filtrar* deja caer una gota. En *Status* y en el chat también: el monitor de *Este equipo* escribe sus líneas, las dos mitades de *Cambios* se separan, el enchufe conecta, la base de datos enciende sus discos, el pulso se dibuja; en el saludo del chat la lupa, el bicho y los cambios; en la barra de escribir el **+**, la estrella del modelo, las casillas de *Plan* se marcan, el reloj da la vuelta, el micrófono recoge ondas y la flecha de enviar sale por arriba; y el engranaje de la cuenta gira. En *Editor*, lo mismo: la barra de la izquierda, los botones del chat (nuevo, ajustes, «…», maximizar, cerrar), las flechas de atrás y adelante y los botones del explorador (nuevo archivo, nueva carpeta, plegar); la marca de PiCode de esa barra no se redibuja, salta entera, y la foto de la cuenta asiente. Los logos de los servidores MCP no se tocan: son marcas. Dónde vive: todos los dibujos en `picodeIcons.ts`, el movimiento en `media/picodeIcons.css`; `picodeIconSwap.ts` los pone en lugar del icono del editor (el botón sigue siendo el mismo: su texto de ayuda y su clic no cambian); en las pestañas de explorador, búsqueda, control de código, depuración y extensiones, que PiCode pinta con una máscara y no con un icono del editor, quita la máscara y el dibujo toma el color que la barra da a esa pestaña y el menú de *Settings* los pinta él mismo (`picodeSettingsNav.ts`).

**🎛️ *Playful animations* las apaga.** En *Settings › Accessibility*, debajo de *Reduce motion*: apagado, el robot del saludo y los iconos de *Settings* se quedan quietos, para quien prefiere calma o ahorrar algo de energía. *Reduce motion* sigue apagándolo todo, esto incluido. Por dentro: el ajuste `picode.playfulAnimations` pone `picode-still` en el `body` de cada ventana (`picodePlayfulMotion.ts`) y las hojas de estilo no animan bajo esa clase.

**📅 Enviar más tarde**, con el icono de su cabecera en su propia caja y textos más cercanos (*Keep going*, *A fresh chat each time*, *All set! pi will get it…*).

El asistente ofrece los proveedores desde el principio y prepara Pi en segundo plano. Si se elige Agent, el primer arranque muestra la marca mientras se prepara esa vista. Al cambiar entre Agent y Editor, la vista actual permanece visible hasta que la nueva está preparada y ambas se funden. La opción de reducir movimiento elimina el fundido.

> Cómo ha de ser el producto, hasta donde sabemos hoy. Las frases del dueño viven en
> `AGENTS.md`; su visión completa, en `docs/VISION.md`. Este documento dice **cómo se junta
> todo**. Los `patch` que aparecen en documentos históricos ya no existen: el árbol vive en
> el árbol.

## 💡 Qué es PiCode, en una frase

Un **VS Code compilado desde su fuente** donde **pi es el agente nativo**, no una extensión
añadida. Sin Copilot en ningún sitio, y con todo integrado como si el editor siempre
hubiera sido así.

## 🧱 Las capas

```text
  Fuente de VS Code 1.135.0   (host/upstream/stable.json — el pin de procedencia)
        │
        │  el árbol propio:   ← los cambios de VSCodium y los nuestros, ya dentro
        │
        │  + product.json ← el producto (nombre, icono, galería, ajustes, versión)
        ▼
  PiCode  ────────────────────────────────────────────────┐
        │                                                  │
        │  EL NÚCLEO                                       │  LA CONFIGURACIÓN
        │  · Chat y Agente (las superficies)               │  · El perfil propio
        │  · Ajustes, nodo PiCode                          │    (nada fuera)
        │  · El host de agentes (proceso con Node)         │  · Proveedores y claves
        │                                                  │  · Habilidades y paquetes
        │  EL CONECTOR  (extensions/picode)  ┤  · Sesiones
        │  · Puente a pi: proveedores, SDK, modelos        │
        └──────────────────────────────────────────────────┘
```

### 1. La fuente propia y el delta de producto

El árbol de VS Code **ya no se clona ni se parchea en cada build**: desde el 2026-09-27
el árbol **es la fuente de PiCode**, versionada en este repositorio, con los cambios
de VSCodium y los propios ya dentro. El build no descarga ni aplica parches; compila ese
árbol.

El producto vive en `product.json`, en la raíz del repositorio: nombre, icono, carpeta de
datos propia, galería y el **número** que leen las extensiones, todo versionado.
`build/distribution/` aporta los ajustes de primer arranque, el pi fijado y la marca.

**Procedencia y número no son lo mismo.** El pin `host/upstream/stable.json` registra de qué VS
Code desciende el árbol (1.135.0); el número declarado (`set.version`, por delante del pin) se sube
para que las extensiones que piden `engines.vscode: ^1.144.0` sigan instalándose. Es una
decisión medida, no un rebase: ver ADR-016.

**Por qué así y no un binario ajeno:** cualquiera puede auditar y recompilar. El instalador
sigue siendo el camino para quien solo quiere *usarlo*.

### 2. El núcleo: las superficies son del editor

Lo que el usuario ve es **Chat y Agente**, y **sus ajustes**. No hay panel de PiCode, ni
pestaña, ni página de ajustes propia. Los ajustes de pi viven en el nodo **PiCode** de Ajustes (antes «Chat»).

### 3. El Host: pi

pi es el agente que ejecuta. Tiene **su propio bucle** —sus herramientas de fichero, terminal,
búsqueda y memoria— y su catálogo de proveedores de modelos.

Vive **dentro del núcleo**, partido en dos por una razón técnica que conviene no olvidar:

| Dónde | Qué hace | Por qué ahí |
| --- | --- | --- |
| `src/vs/platform/agentHost/node/pi/` | El host de agentes: abrir una sesión de pi y traducir lo que dice y hace a lo que el editor entiende | Es el **proceso del núcleo que sí tiene Node**, y es el mismo sitio donde VS Code pone sus otros agentes |
| `extensions/picode/` | El **conector**: catálogo de proveedores, modelos, claves, perfil | Es una **extensión del núcleo** — se compila con el editor y viaja en el binario. Aquí está Node, y aquí van los puentes |

> **Estado (2026-10-16):** hoy el pilotaje de pi corre en el conector (`agent.ts`, en proceso); el host de `agentHost/node/pi/` está preparado pero sin enchufar (`HARNESS.md`, Parte 1 §5; `TAREAS.md` #3). Lo que describe esta sección es el destino.

**Esto no es una extensión al lado del editor.** Todo lo que hay bajo `extensions/`
*es* el editor: son `git`, `github-authentication`, `markdown-language-features`… y el
conector es uno más. **No dibuja nada**: ni chat, ni modales, ni ajustes propios. Si algo
necesita superficie, la superficie va al núcleo.

### 4. El Harness: la capa de paquetes de pi

Nada se reimplementa: pi carga **paquetes** desde su perfil, y esos paquetes aportan
habilidades, subagentes, cadenas y temas.

PiCode lo que hace es **enseñarlo**: sus habilidades y sus agentes aparecen en el editor
porque el **propio host de agentes los descubre en disco**, no porque una extensión los lea.

### 5. La configuración: el perfil propio

**Todo** —ajustes de pi, credenciales, modelos, paquetes, habilidades, MCPs y sesiones— vive en
**el perfil de PiCode**. Nada se lee ni se escribe fuera.

**La memoria es la excepción, y es a propósito.** Vive en `~/.engram`, junto a la de cualquier
otro agente de la máquina: es del usuario, no del producto. El perfil no la guarda; el perfil
sabe *dónde está*. Se reutiliza si existe y se crea si no; nunca se mueve ni se pisa. Su coste
está aceptado y apuntado: **no viaja** con el perfil el día que exista la nube
([ADR-022](DECISIONS.md), [`ENGRAM.md`](ENGRAM.md)).

Y esto no es solo aislamiento: es **la unidad que se sube y se baja** el día que se venda la
nube. Un perfil compartido con la máquina no se puede subir ni sobreescribir desde un
producto.

### 6. Los proveedores de modelos

**No hay modelo fijo y no hay que construir el sistema**: pi ya trae **41 proveedores**, ocho
con cuenta (Claude Pro/Max, ChatGPT, Copilot, xAI, Meta, Kimi, OpenRouter, Radius) y el resto
por clave.

El trabajo es **enseñarlo**: que los modelos salgan en la ventana de modelos del editor, y que
conectar uno se haga **desde el Chat** — con cuenta o con clave. Sin permisos especiales: la
puerta del editor para registrar modelos es **estable**.

### 7. El Host externo (opcional)

Por defecto se usa el pi de dentro. Si el usuario quiere, puede:

- **conectarse a un pi que vive fuera** para usar **sus datos y su configuración donde están**
  (por su protocolo: RPC, WebSocket o el que exponga), o
- **traerse su configuración** al perfil de PiCode, como **oportunidad que se ofrece**.

**Lo único absoluto es la dirección: nada se escribe en el pi externo.**

### 8. Lo que se vende

El programa es **gratis y completo**. Lo que se vende es **guardar toda la configuración en la
nube** —la de PiCode y la de pi— como **una sola cosa**, que es exactamente
el perfil propio.

## 📐 Las reglas de diseño

1. **No hay superficie propia de PiCode.** Chat, Agente y sus ajustes.
2. **Nada se escribe fuera del perfil de PiCode** — salvo la memoria del usuario (`~/.engram`),
   que se comparte a propósito con otros agentes y nunca se mueve ni se pisa.
3. **No se reimplementa lo que pi ya trae.** Se enseña.
4. **Un dato aparece una vez.** Si se puede leer en tres sitios, sobran dos.
5. **Lo que exige acción es un botón.** "Reinicia pi" no es información.
6. **El conector no dibuja.** Si necesita interfaz, la interfaz es del núcleo.
7. **Nada se marca como hecho sin verlo funcionar.** El registro de este repositorio tiene
   tres casos de lo contrario.
8. **Estados de carga: skeleton, no vacío ni mentira.** Lo que espera a pi, a engram, a git o a la
   nube enseña la forma de lo que va a llegar (`picodeSkeleton.ts`), no una zona en blanco ni un
   «Nada en marcha» que aún no se sabe. Reglas: solo si no hay nada guardado que pintar (si lo hay,
   se pinta); con la forma y el alto de la fila real, para que nada salte; invisible los primeros
   150 ms; sin texto (la zona se marca ocupada para los lectores de pantalla); el brillo solo con
   el movimiento activo; y una espera que no acaba (20 s) deja de pintarse, nunca queda girando.
   Dónde ya está: columna *Status* (MCP, tareas, memoria, rama, cambios), lista de conversaciones y
   cuenta de la columna de sesiones, anillo de consumo, *Artifacts* y *Usage limits*.
   Pendiente: historial al abrir una conversación (el chat no avisa de que carga), selector de
   modelo, *MCP servers* y *Packages* de *Settings*, *What's New*.

## 🚶 El recorrido del usuario

1. **Instala PiCode y abre.** No hay que configurar nada para empezar.
2. **El asistente de primer arranque** pregunta qué hacer: usar el pi de dentro (lo normal),
   conectarse a un pi externo, o traerse la configuración que ya tenía.
3. **Conecta un proveedor** desde el Chat: elige ChatGPT, Claude, DeepSeek… y lo conecta con
   su cuenta o con una clave.
4. **Habla con `@pi` en el Chat**, que es el del editor. Con sus herramientas, su memoria y
   sus habilidades.
5. **Todo queda en su perfil**, listo para subirse cuando exista la nube.

## 🗣️ Las palabras

Todo lo que el usuario lee está **en inglés** en el código, y PiCode lleva sus propias traducciones a
**13 idiomas** en cuatro sitios: el editor (mezcladas sobre el paquete de idioma instalado), la
ventana de primer arranque, y —en el conector— el bundle de frases y los títulos del manifiesto. Los
paquetes de idioma del mercado solo traducen el VS Code de serie: sin esto, todo lo nuestro se
quedaría en inglés aunque el editor esté en chino.

Dos ficheros se **generan** desde el código (`source.json` y `bundle.l10n.json`); los ficheros de
idioma los escribe `build/l10n.mjs merge` desde trozos ya traducidos, y `check` cuenta las claves,
compara los `{0}` y para CI cuando un idioma va a medias. El detalle, la herramienta y las reglas al
escribir texto nuevo: [`IDIOMAS.md`](IDIOMAS.md).

## 🚫 Qué NO es PiCode

- Un panel propio, una pestaña propia, unos ajustes propios.
- Una extensión al lado del editor.
- Escribir en el pi de la máquina.
- Reimplementar proveedores, OAuth, habilidades o el orquestador.
- Recortar funciones para vender la nube.

## 🤖 Los dos diseños: Agent y Editor

`picode.appearance.layout` elige cómo se reparte la ventana. *Editor* es el VS Code de siempre y
el valor de serie. *Agent* recoloca las mismas piezas del editor, sin abrir otra ventana (VS Code
trae una «Agents Window» aparte, `src/vs/sessions`, que no usamos):

| Zona | En Agent |
| --- | --- |
| Izquierda | La columna de sesiones (`picodeAgentSessionsView.ts`): filas *New session*, *Search* (ventana centrada, `picodeAgentSearch.ts`) y *Customization* (la página de ajustes del chat); el nombre del proyecto con refrescar y filtrar; las sesiones por fecha y, al pie, el botón de cuenta del editor (avatar, email y plan) y el engranaje; en la barra lateral secundaria |
| Centro | El chat, sin su lista de sesiones dentro (el panel inferior, acoplado a la izquierda) |
| Junto al chat | Un fichero abierto se pone a su derecha; sin ficheros, el editor se esconde y el chat ocupa el sitio |
| Derecha | La barra lateral principal, con sus vistas como pestañas arriba. **Status** (`picodeStatusView.ts`, el panel de `picodeAgentOverviewView.ts`) es la primera: entorno (equipo, carpeta, rama), contexto usado por la conversación, MCPs (los servidores MCP de pi, con *Sign in* si lo piden), cambios (líneas añadidas y quitadas sin guardar en git, `+N −M` como en Claude Code, con el número de ficheros al pasar el ratón y *Review*; pulsar la fila o *Review* abre una pestaña con todos los ficheros cambiados y su diff desplegable, cada uno con su propio `+N −M` en la cabecera (la vista de cambios múltiple del editor, `diffEditorItemTemplate.ts`), como la lista de cambios de Claude Code; al abrirla la barra derecha se estrecha a una columna (320 px) con Status como pestaña abierta, y al cerrarla vuelve al ancho que tenía si nadie la movió mientras; abrir o cerrar un fichero solo reparte el sitio entre el chat y el fichero: las columnas de los lados solo toman su ancho inicial al entrar en Agent; lo cuenta el conector con `git diff --numstat HEAD` más las líneas de los ficheros nuevos, `diff-stat.ts`) y **Tasks** y **Memory**: lo mismo que enseñan los bloques Tareas y Memoria del panel de PiCode, que en Agent no sale (sus vistas llevan `config.picode.appearance.layout != agent`). Tasks lista lo que está en marcha (un agente abre su transcripción; un trabajo, su salida) y *Finished* despliega lo acabado; Memory da el recuento con versión y última escritura, las carpetas abiertas con sus memorias, *Search memories…* (los resultados salen ahí mismo y se abren con un clic), *Check memory* y *Update* si hay motor nuevo. Los datos los da el conector con `picode.tasks.data` y `picode.memory.summary`. Es **o columna o pestaña, nunca las dos**: con la barra ancha (600 px o más) es su propia columna a la izquierda de la barra y su icono sale de la fila de arriba (la clave de contexto `picodeStatusColumnShown` oculta la vista; si la pestaña de Status estaba abierta, la barra pasa al explorador). Con la barra más estrecha la columna se va y Status vuelve como primer icono de la fila; si Status era la pestaña abierta antes de ensanchar, al estrechar vuelve a abrirse (salvo que mientras se eligiera otra a mano). Al entrar en Agent los iconos de la barra se ordenan: Status, explorador, búsqueda, control de código, terminal, problemas, salida, consola de depuración, depurar, extensiones, y el resto detrás (`orderReviewTabs` en `picodeLayoutStyle.ts`, que reescribe el orden guardado de la barra). La primera vez, problemas, salida y consola de depuración salen de la fila (siguen con sus atajos y con clic derecho en la fila); si el usuario las vuelve a poner, se quedan. Al abrir se pinta al momento: entorno, cambios y tareas los sabe el editor, y los MCPs y el `+N −M` salen de lo último que se vio en ese proyecto (`picode.status.lastSeen`, guardado con el espacio de trabajo) hasta que pi arranca y los refresca. Luego archivos, búsqueda, cambios, terminal, problemas, salida… |
| Fuera | Barra de iconos y barra de estado |

**Cómo está hecho** (`src/vs/workbench/contrib/picode/browser/picodeLayoutStyle.ts`): con los
ajustes propios del editor — `workbench.experimental.modernUI`, `workbench.sideBar.location: right`
(la secundaria pasa a la izquierda), `workbench.activityBar.location: top` y
`workbench.statusBar.visible: false` —, la posición del panel a la izquierda y moviendo
contenedores de vistas: el chat al panel; terminal, problemas, salida y consola de depuración a la
barra derecha; las sesiones a la secundaria.

**Cada ventana tiene su diseño** (2026-11-30): con dos PiCode abiertos, uno puede estar en *Agent*
y otro en *Editor*. Lo de *Agent* vive solo en esa ventana y nunca toca lo que ven las demás:

- La elección se guarda por espacio de trabajo (`picode.layout.window`) y se fija en memoria antes
  de dibujar la ventana (`PicodeWindowLayoutContribution`, fase *BlockStartup*). El ajuste de
  usuario `picode.appearance.layout` solo dice con qué diseño abre una ventana sin elección propia:
  el último que se eligió o el del asistente.
- Los cuatro ajustes del editor van como valores en memoria de esa ventana; los del usuario no se
  tocan. Las versiones anteriores los escribían en los ajustes del usuario: al arrancar se devuelven
  una vez los que se guardaron (`picode.layout.editorSettings`).
- Los contenedores de vistas se mueven con `setWindowViewContainerLocation`, un añadido de PiCode a
  `viewDescriptorService.ts`: su sitio se guarda por espacio de trabajo
  (`picode.views.windowContainerLocations`), no entra en `views.customizations` (el registro que
  comparten todas las ventanas) y no se deshace cuando otra ventana cambia ese registro.
- Todo lo que cambia el diseño pasa por `setPicodeWindowLayout`: el interruptor, la paleta, *What's
  New* y la fila *Layout* de Ajustes.
- Dos ventanas con **la misma carpeta** comparten diseño, porque lo que se recuerda va por carpeta.

La posición del panel se guarda por espacio de trabajo y *Editor* la devuelve. Retoques al núcleo, marcados con
`PiCode`: en Agent el chat no pinta su propia lista de sesiones (`chatViewPane.ts`), el editor y
el panel pueden esconderse a la vez (`layout.ts`) y la barra lateral se parte en dos columnas
cuando es ancha (`sidebarPart.ts`, `sidebarSideColumn.ts`), con el panel de estado dentro de una
vista propia para que siga habiendo dónde elegirlo aunque la parte derecha se encoja.

**La primera vez** que un espacio de trabajo entra en Agent (`picode.layout.agentArranged`, se borra al
volver a Editor) las columnas se ordenan una sola vez: sesiones a la izquierda, la barra derecha
estrecha (320 px) y con solo *Status* abierto, y el chat y la página de Bienvenida a partes iguales
con lo que queda. Los arranques siguientes no tocan nada: se queda lo que el usuario dejó. La fila de
iconos de la columna de sesiones no se pinta (solo tiene una vista). La página de Bienvenida se abre
sola hasta que el usuario la cierra una vez (`picode.welcome.dismissed`, `startupPage.ts`); cerrar la
ventana no cuenta como cerrarla.

**Pendiente para igualar a la vista de agente de Claude Code:**

- Una pestaña de navegador en la barra derecha (el navegador integrado hoy se abre como editor).
- Revisar los cambios del agente en la barra derecha, con aceptar / descartar por fichero.
- Las tareas y el plan del agente como pestaña de esa barra.
- Una barra superior con el título de la sesión en lugar del buscador.
- Los proyectos como grupos de la lista de sesiones.
- En *Changes*, las líneas añadidas y quitadas (hoy solo el número de ficheros) y un botón para crear el PR.

**Volver a lo de fábrica:** el comando *PiCode: Reset Layout to Default* deja cada pieza donde VS Code
la pone (chat al lado, terminal y problemas abajo, barra de iconos y de estado visibles, barra
lateral a la izquierda), pase lo que pase con lo que el diseño Agent recordaba.

## 🤝 Los agentes, los trabajos y lo que pi hace solo, en el chat

> *"Habría también que revisar cuando lanza un nuevo agente o tarea que se vea mejor"* · *"quiero un buen diseño para que el usuario pueda verlo bien"* — 2026-12-01

- **Una tarjeta por respuesta para sus agentes.** La primera vez que pi lanza un agente en una respuesta, el chat pinta una tarjeta: arriba cuántos hay y cómo van (*1 finished · 2 running · 1 min*) y *Open in Tasks*; debajo una fila por agente con su tarea, su papel (`worker`, `explore`…), lo que hace ahora en palabras (*Editing files*) o cómo acabó (*Finished in 66 steps*), y el tiempo. Las llamadas de gentle-pi (`subagent_run`, `subagent_wait`…) ya no salen como filas sueltas.
  - Por dentro: el conector escribe en la respuesta un bloque ` ```picode-agents ` con solo el chat y el momento; las filas las lee el editor en vivo (`picode.agents.cardRows`) y se repinta cuando los agentes cambian. Cuando todos terminan, el conector guarda la tarjeta para que un chat reabierto la siga viendo (`agent-cards.ts`, `picodeChatAgentCards.ts`).
  - **Lo que hizo cada agente** (su página, al abrir una fila): el razonamiento sale abierto, en el mismo ámbar suave del chat y con su raya al lado; cada herramienta se pliega bajo su nombre (`bash`, *tool*…) con el comando y la salida dentro, sobre verde claro si salió bien y rojo claro si falló (`agent-transcript.ts`, 2026-12-07).
- **Lo que pi hace solo, como una línea, no como un mensaje tuyo.** Un turno que pi lanza al terminar un trabajo en segundo plano ya no sale como burbuja a la derecha: es una línea fina centrada (*Continued on its own after "Build" finished*). Debajo, el trabajo que lo provocó en una línea (*Done*, *Failed*… con *Show output*), sus pasos plegados en *Finished in N steps* y dicho en palabras (*Ran npm test*, *Read job-5.log*), y lo que escribió.
- **La lista de sesiones dice qué conversación está ocupada.** Con agentes o un turno propio en marcha, la fila lleva el indicador de carga y *2 agents working* o *Working on its own*.
- **Lo que no se inventa:** gentle-pi no publica el resultado de cada agente, así que la fila terminada dice cuántos pasos dio, no un resumen. No hay barra de progreso porque los agentes no publican su avance. Los títulos del plegable de razonamiento («Waiting for child») los escribe el modelo, no PiCode.

## El buscador (2026-12-17)

> *"Quiero un buscador para todo, no solo sesiones"*

- Una sola ventana centrada (`picodeAgentSearch.ts`) para *Agent* y *Editor*; es también el
  *Historial* del chat de *Editor*.
- Tres columnas: las categorías a la izquierda, los resultados en el centro y a la derecha la
  vista previa del elegido. Con la ventana estrecha se va la vista previa.
- Categorías: *Todo*, *Te esperan*, *Sesiones*, *Archivos*, *En los archivos*, *Comandos*,
  *Ajustes* y *Memoria* (Tab cambia de categoría). *En los archivos* y *Memoria* buscan desde
  dos letras. De dónde sale cada una: `picodeSearchSources.ts`.
- El robot con la lupa vive al pie de las categorías y va más rápido mientras busca. Quieto con
  *Reduce motion* o sin *Animaciones divertidas*.
