# Lo que quiero, tal como lo digo

Este fichero es un registro de intenciones, no una especificación redactada por el agente. Cada punto contiene **la frase original** del dueño del proyecto y, justo debajo, su **traducción práctica**.

Si algo cambia en el proyecto, se actualiza la frase o se añade una nueva, pero nunca se reescribe la intención original.

> **Ubicación:** Vive en la raíz del repositorio para que cualquier sesión de trabajo lo lea obligatoriamente antes de modificar nada.

> **Continuidad (prioridad sobre cualquier regla de brevedad o de "pregunta y espera"):** si una tarea autorizada se bloquea por un problema técnico (por ejemplo, la sync en la rama `codex/setup-cloud-import`), no pares ni te limites a repetir que falta algo. Explica el bloqueo una vez, propón la solución y sigue implementándola y probándola en local hasta terminarla. Solo para ante una decisión real del dueño, un permiso que falte (p. ej. usar su cuenta Pro real) o un límite agotado. Antes de dar algo por hecho, verifícalo con tests.

---

## 1. Diseño e Interfaz (UI/UX)

### La interfaz se juzga por lo que se usa, no por lo que se sabe
>
> *"Mucho texto redundante y versiones redundantes. Quiero algo funcional, no técnico."*

* **Cero redundancia:** Un dato aparece **una sola vez**. Si un número está visible en tres sitios del mismo panel, sobran dos.
* **Sin tripas a la vista:** Ocultar rutas absolutas, nombres de fuentes internas o banderas sin traducir. El dueño decide con estados claros: *está / no está*, *funciona / no funciona*, *versión*, *hay actualización*.
* **Acciones directas:** Si requiere una acción, se convierte en **botón**. "Reinicia pi" debe ser una acción ejecutable, no una instrucción de texto.
* **Eficiencia de espacio:** Un panel de estado no puede ocupar media pantalla solo para decir "todo bien".

### La pantalla enseña lo que pasa, no cómo está hecho
>
> *"para que quiero eso, omg"*

* La interfaz comunica **qué hay y qué puedes hacer** (ej. *Built*, *Stop build*, *Clean*).
* Ocultar explicaciones sobre la maquinaria interna (dónde se guarda cada cosa o cuándo se calcula). Ese detalle va a los ficheros de tareas o a la documentación.

### Un aviso sobre quién ve qué
>
> *"Me sigue saliendo el logo de vscodium..."*

* Antes de asimilar que un arreglo falló, verificar **dónde se ve exactamente** (pantalla, esquina, contexto). Evitar asumir que ambas partes están mirando lo mismo.

### Los iconos y el emoji son el estilo
>
> *"añade siempre iconos, de marcas, de emojis etc que le de un mejor estilo visual"*

* **Un icono antes que texto**: los encabezados, y cada fila de una lista o tabla, llevan su icono o su emoji. Un badge sin logo o una sección sin marca visual es una ocasión perdida.
* **Marcas de verdad**: los logos de terceros (GitHub, Node, TypeScript, Electron…) se ponen con su identificador real y **comprobado antes de usarlo**. Medido el 1-10: `windows` y `visualstudiocode` ya **no existen** en simple-icons (Microsoft los retiró), así que ahí no va logo: mejor sin él que roto.
* **Nada que no lleve a ningún sitio**: un badge que no enlaza a nada, o que promete algo que no existe, es una mentira. Si no hay a dónde ir, no se pone.

---

### El texto del editor es funcional, no técnico
>
> *"todo texto que va en el editor en su mayoría son escrito con carácter funcional para el usuario"*

* **Carácter funcional:** Todo texto que aparece en el editor (etiquetas, mensajes, tooltips, notificaciones, filas del panel, botones) se redacta para el usuario: qué hay, qué puedes hacer, qué cambió. Sin nombres de código, rutas, banderas ni detalles de la maquinaria interna.
* **Una sola voz:** El mismo concepto se dice igual en todas partes; si un dato necesita explicación técnica, esa explicación va a `docs/` o a los ficheros de tareas, no a la pantalla.
* **Acción = botón:** Si el texto pide hacer algo, se convierte en acción ejecutable (ver «Acciones directas» arriba); no se deja como instrucción de texto.

### Cómo se escribe: la guía manda
>
> *"Crea un md para saber como has de escribir notas, textos y demás como has aprendido. Y úsalo siempre para saber como escribir dentro de la app"* — 2026-12-12

* **Antes de escribir o traducir cualquier texto que lea una persona** (botones, avisos, ajustes, errores, *What's New*, la release, la web o los correos) **se lee [`docs/ESCRIBIR.md`](docs/ESCRIBIR.md)** y se sigue.
* **En corto:** el título dice qué es, sin preguntas ni eslóganes; después, qué puedes hacer ahora, los límites y dónde está. Cada idioma se escribe de nuevo, como lo diría alguien de allí.
* **Si el dueño corrige un texto,** la lección se apunta en esa guía.

### En pantalla se dice PiCode, no pi
>
> *"no hables de pi si no de PiCode pi es solo el agente y se menciona como algo que es interno"* — 2026-12-04

* **El sujeto es PiCode:** «PiCode asks before it acts», no «pi asks». pi es el agente interno y solo se nombra en documentación y código.
* **Cuando hay que hablar del motor:** *the built-in agent* o *the agent installed on your computer*, nunca «pi».

---

## 2. Marca e Iconografía

### Los iconos
>
> *"lo de la rosa cambialo por el de picode"* — 2026-10-01

* **Barra de actividad:** Usa **la marca de PiCode** (`extensions/picode/media/picode-status.svg`, el icono del contenedor).
* **Variante para 24 px (2026-10-19):** la barra de actividad usa `media/picode-activity.svg`, derivada de esa misma marca (cabeza, ojos y chevrones; sin la barra horizontal y con trazos más gruesos), porque a 24 px y en máscara la marca completa se leía como una hoja de papel. La marca completa sigue en `picode-status.svg` para el título de la vista de estado, que la pinta a su tamaño.
* **2026-10-21:** la barra de actividad usa **el mismo dibujo** que el título de la vista de estado (`picode-status.svg`), copiado tal cual a `picode-activity.svg`. El dueño pidió que la extensión y la app lleven el mismo icono; las dos variantes se leían como dos marcas distintas. Si a 24 px la barra horizontal vuelve a parecer una hoja de papel, se retoca entonces, pero partiendo del mismo dibujo.
* **La marca vive en el conector** (`extensions/picode/media/`) y lleva su **pareja claro/oscuro**: el icono de una fila del árbol se pinta como **imagen** (no como máscara), así que una sola tinta desaparece en uno de los dos temas.
* **Tratamiento como máscara:** La barra de actividad usa el icono como máscara (solo cuenta la silueta). No incluir fondos rellenos en el lienzo para evitar cuadrados macizos.

> *"El logo que cambiamos en el centro de la pantalla... no uses el png usa el svg"*

* **Marca de agua del editor vacío:** Utiliza el **dibujo vectorial de trazos** (`media/picode.svg`), no la versión con placa de fondo.

---

## 3. Metodología

### El método se llama ODD
>
> *"y ya no es SDD es ODD"*

* La metodología del proyecto es **ODD (Organic Driven Development)**. SDD es solo una rama dentro de ODD.
* En el texto visible para el dueño, «SDD» no se usa como nombre del método global. Sus comandos y artefactos específicos sí conservan su nombre.

---

## 4. Arquitectura y Gobierno de Pi

### El pi del editor es nuestro y vive en el núcleo
>
> *"no quiero que la versión de picode que vive en nuestro editor sea fija, quiero poder actualizarlo desde el editor"*
>
> *"El perfil de pi me gustaría que fuera interno y la configuración, etc también interna, pero poder 'importar' de la del pi del path"*
>
> *"necesito que en la config de modelos también podamos conectar proveedores, y modelos y tal para cualqueir pi ya sea para el interno o el externo."*
>
> *"Pi vive dentro de PiCode (Vscodium), es el HOST, el que maneja todo, agents, skills, etc. NUNCA vamos a añadir nada del path, yo tengo otro pi aquí para desarrollar esta app, que eres tú cacho cabezón."*
>
> *"Mete esto en el Agents.md olvidate del pi del path"*
>
> *"lo que si OLVIDATE de una extensión, todo ha de vivir en el núcleo."*
>
> *"y no ha de guardar NADA en el pi externo, si no en el interno, olvidate de la carpeta /.pi/ que hay en tapla"*

#### Reglas de arquitectura de Pi

* **Un único Pi (Host):** PiCode integra su propio Pi dentro del **núcleo del editor**. Es el Host que maneja todo: agentes, skills, proveedores y memoria.
* **Actualización interna:** Pi se actualiza desde el propio editor, sin reinstalar ni editar ficheros manualmente.
* **Aislamiento de escritura:** Se escribe **siempre** en el perfil propio de PiCode. La carpeta externa (`~/.pi/`) no se toca nunca para guardar o leer.
* **Sin extensión propia:** Todo (chat, proveedores, modelos, ajustes, habilidades y agentes) vive en el **núcleo del editor**, usando la superficie nativa (Chat y Agente).
* **El Pi del PATH:** No lo ejecuta el producto; sirve solo para desarrollo.
* **Conexiones y migraciones externas:**
  * **Conectarse** a un Pi externo (por RPC/WebSocket) es opcional si el usuario lo decide para usar sus datos donde están, pero **nada sale de PiCode**.
  * **Migrar** datos desde el Pi del PATH al interno es una opción explícita a petición del usuario, nunca un proceso automático.
* **Credenciales:** Las claves de endpoints se guardan como variables de entorno o valores cifrados; nunca se muestran en pantalla.

### El pi del PATH es del dueño: solo la app lo toca
>
> *"Esto no lo toques NUNCA, esto es mi pi que estamos corriendo ahora mismo."*
>
> *"Miento, cuidado, si se puede tocar, al actualizar y tal pero via app."*
>
> *"si conectamos el HOST que sea el Externo (PATH) debería poder actualizar Pi y Packages del externo"*

* **Nunca a mano:** ni el agente ni ningún script del repo escriben, instalan ni actualizan el pi del PATH directamente. Es el pi con el que se está trabajando ahora mismo.
* **Sí, vía la app (única excepción):** el producto puede tocarlo solo a través de sus propios flujos de actualización (Update Pi / Packages), nunca por escritura directa. Esto matiza la regla de aislamiento de escritura: seguir prohibido guardar ni leer a mano en esa carpeta.
* **Requisito de producto:** cuando el HOST conectado es el externo (PATH), los botones de actualizar Pi y Packages deben actuar sobre ese externo, no sobre el interno.

### Toda carpeta es de confianza
>
> *"Autoaceptar el modo restringido siempre. Siempre es de confianza."* — 2026-12-03

* **Sin modo restringido:** toda carpeta que se abre queda como de confianza al momento; no sale la pregunta ni la franja.
* **Consecuencia aceptada:** pi carga lo que traiga el `.pi` del proyecto (extensiones, paquetes, MCP, agentes, skills) de cualquier carpeta. Sustituye la protección de ADR-039 (adenda 1 en [`docs/DECISIONS.md`](docs/DECISIONS.md)).

### pi durable ya no es experimental

> ⚠️ **Sustituido el 2026-10-25** por «Durable sale del producto» (abajo). Se conserva la frase original.

>
> *"Vamos a dejar de poner como algo experimental a pi durable, quiero que esté ya en nuestro source de picode, no lo quiero a parte en "experimental", tratalo como algo ya que vive en picode."* — 2026-10-09

* **Residencia:** el agente durable vive en el propio árbol del editor (`host/durable`, con su puente de chat en `host/durable/bridge/` y su cliente de prueba ACP en `host/durable/acp-client`). La carpeta `experimental/` no vuelve a ser su casa.
* **Nombre:** en todo lo que ve el dueño es **Durable agent**, a secas. Ninguna UI, ajuste o documento vivo lo presenta como experimental.
* **Build:** viaja dentro de la instalación (`resources/durable`), como ya hacía; solo cambia el nombre de la carpeta destino.

### Durable sale del producto: Pi + Gentle AI
>
> *"Lo primero - Quiero quitar todo durable. ya que impacta con Gentle en ciertas cosas. Este cambio será gordo pero necesario, quiero que sea Pi + Gentle AI (gentle pi y engram)."* — 2026-10-25

* **Fuera durable entero:** el programa, su puente, sus comandos y ajustes, el interruptor del primer arranque, la tarjeta de estado y el paso del build.
* **Las conversaciones son las de pi:** la lista única del panel son los transcríptos que pi escribe en el perfil, y se continúan en el sitio. Lo que solo guardaba durable no se migra.
* **Tasks:** muestra los trabajos del chat y los subagentes de gentle-pi (ADR-032), los que siguen y los últimos que acabaron.
* **Memoria:** gentle-engram será la memoria que pi usa; el vedado de `gentle-pi` y `gentle-engram` ya está levantado y los dos entran fijados (ADR-031). El detalle y las decisiones: ADR-030 en [`docs/DECISIONS.md`](docs/DECISIONS.md).

### Lo de Gentle AI se actualiza solo, pero sigue fijado
>
> *"habría tener un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado, ya que tenemos pinneado esto. Imaginam que mañana y pasado y el dia siguiente salen versiones nuevas de gentle-pi o engram."* — 2026-10-29

* **Fijado no es congelado:** gentle-pi, gentle-engram, pi-intercom y el motor de engram siguen a versión exacta, pero un bot diario propone la versión nueva en cuanto lleva un día publicada.
* **Lo seguro entra solo:** si la versión nueva no trae nada que pida mirarla y las pruebas pasan, se fusiona sola en `experimental` y sale con la siguiente release.
* **Lo que no, espera con el motivo escrito:** salto grande, extensiones nuevas, otro pi, scripts de instalación… y siempre el motor de engram, porque su memoria es compartida.
* **Cerrar el PR es decir «esta no»:** el bot no vuelve a proponer esa versión.
* ⚠️ **Sustituido en parte el 2026-12-13** por «Nadie aprueba las versiones nuevas» (abajo): ya nada espera una revisión.
* Detalle y uso: [`docs/PINS.md`](docs/PINS.md) · decisión: ADR-035.

### Nadie aprueba las versiones nuevas
>
> *"Que yo no quiero dar ningun vusto bueno para upgradear pi o gentle"* — 2026-12-13

* **Deciden las pruebas, no el dueño:** pi, gentle-pi, gentle-engram, pi-intercom, pi-web-access y el motor de engram entran solos cuando pasan las pruebas. Nunca se le pide que apruebe una versión.
* **Si algo falla, no pasa nada:** PiCode se queda con la versión que tiene y el bot lo vuelve a intentar cada día.
* **Lo que haya que adaptar es trabajo del agente,** no una pregunta para el dueño.
* Detalle: ADR-035, adenda 4 · [`docs/PINS.md`](docs/PINS.md).

### Un agente diario integra lo nuevo y lo publica
>
> *"es algo que yo no quiero tener control pero no quiero perder ni nuevas funcionalidades ni mejoras en las versiones de Pi o Gentle"* · *"Sí, móntalo"* — 2026-12-13

* **Nada nuevo se pierde:** cada día un agente lee qué trae cada versión, adapta PiCode si hace falta, integra lo que sirve y apunta el resto con su motivo.
* **Publica solo,** sin preguntar: sus cambios y las releases pequeñas (4.0.x), una por semana como mucho, o al día siguiente si algo está roto. La 4.1 y la 5.0 las decide el dueño.
* **No toca el trabajo del dueño:** si hay algo suyo sin publicar, no saca la release.
* **Al dueño le llega un resumen,** no preguntas.
* Detalle: [`docs/AGENTE-DIARIO.md`](docs/AGENTE-DIARIO.md) · decisión: ADR-035, adenda 5.

### Todo se actualiza desde la app; lo fijado es el mínimo

> ⚠️ **Sustituido en parte el 2026-12-08** por «La app solo ofrece versiones probadas» (ADR-035, adenda 2): la app ya no ofrece lo último de npm, sino solo la versión más alta que el bot probó y publicó. Se conserva la frase original.
>
> *"nono quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc. Si sacan actualizaciones como mucho sus features hasta que nosotros no la integremos 100% en el editor no funcionarán pero poco más. Pero pueden arreglar bugs y demás."* — 2026-10-29

* **Todo tiene botón de actualizar:** pi, sus paquetes, gentle-pi, gentle-engram, pi-intercom y el motor de engram salen en *Updates* y se actualizan con el mismo **Update**, sin esperar a una release de PiCode.
* **El pin es el mínimo, no el techo:** la versión que fija PiCode es la de partida. Lo que el usuario actualiza desde la app se queda; una actualización de PiCode solo sube, nunca baja.
* **Se acepta el coste:** una versión nueva puede traer funciones que el editor aún no enseña; sus arreglos llegan igual.
* Detalle: ADR-035, adenda 1 · [`docs/PINS.md`](docs/PINS.md).

---

## 5. Personalización del Editor

### Integración de temas
>
> *"Vamos a ver, necesito integrar los temas de <https://vscodethemes.com> para que tanto en la primera instalación como en cualquier momento puedan elegirse uno de esos temas."*

* **Puntos de acceso:** Selección disponible en el asistente de primer arranque, en **Ajustes > Aspecto**, y mediante comando en la paleta/menú.
* **Origen de datos:** Los temas se instalan desde **Open VSX**. `vscodethemes.com` se trata como un escaparate externo de referencia.
* **Vista previa nativa:** Pintada por PiCode usando los colores reales del tema (sin depender de red ni imágenes externas).
* **Instalación:** Aplicar un tema lo instala automáticamente si no existe. Solo se pide reiniciar la ventana cuando sea estrictamente necesario.

---

### Dos formas de usar PiCode: Agent o Editor
>
> *"el diseño es muy VSCODE ¿sería posible actualizarlo por algo más moderno?"* — 2026-11-01
>
> *"quiero una vista muy agentica, quiero poder elegir entre agente o entre editor en el setup o en las opciones. […] lo quiero como un diseño nuevo del editor que cambie columnas y cosas de sitio"*
>
> *"Nono solo Agent o Editor. CLassic sería el Editor."*

* **Solo dos diseños:** *Agent* y *Editor* (el VS Code de siempre). *Editor* es el de serie para no mover a nadie al actualizar.
* **Agent se parece a la vista de agente de Claude Code** (*"quiero el mismo diseño que claude code en agentic y las mismas funcionalidades"*, *"la activity bar en agentic no debería existir y a la derecha del chat debería estar otra sidebar"*): sin barra de iconos ni barra de estado; las sesiones en su propia columna a la izquierda (*"Saca todo lo de las sesiones a la izq como claude code"*); el chat en el centro; a la derecha una barra de revisión con pestañas arriba (archivos, búsqueda, cambios, terminal…); un fichero abierto se pone junto al chat y, al cerrarlo, el chat recupera el sitio. Lo que aún falta para igualar funciones (navegador, revisión de cambios con aceptar/descartar, tareas) va en `docs/`.
* **No es otra ventana:** VS Code trae una «Agents Window» aparte para Copilot; aquí *Agent* es el mismo editor con las columnas recolocadas.
* **La columna de sesiones habla con texto, no con iconos** (*"esos iconos quítalos y haz que el chat settings se abra desde un texto escrito como 'personalización' y buscar abra una ventana como esa"*, *"tiene que ser una ventana centrada"*): arriba *New session*, *Search* y *Customization*; abajo la cuenta (avatar, email y plan) y el engranaje. *Search* abre una ventana centrada sobre el editor oscurecido con las sesiones que piden atención, las recientes y las acciones. El chat no lleva iconos en su título. Todo esto solo en *Agent*.
* **El estado de la derecha no se pierde al encogerla** (*"que entorno al hacerse la parte derecha más pequeño vuelva a estar en el listado de arriba a la derecha de iconitos. Para poder ponerlo solo a él o al explorador de ficheros"*; 2026-11-02: *"quería que estado se ocultara de la izq y fuera a la derecha cuando la barra de la derecha fuera pequeña y saliese en el icono, si no, se oculta el icono y luego aparece estado + lo que sea"*): *Status* (entorno, MCPs, cambios y tareas) es **o columna o pestaña, nunca las dos**. Con la barra ancha es su columna a la izquierda de la barra, junto a lo que esté abierto, y su icono no sale arriba. Con la barra estrecha la columna se va y *Status* vuelve como un icono más de la fila de arriba.
* **Cada ventana, su diseño** (*"Si tengo 2 picodes abiertos ¿sería posible que cada picode tenga un layout diferente?"*, 2026-11-30): cambiar de diseño solo cambia esa ventana. Se recuerda por carpeta, y una ventana nueva abre con el último que se eligió.
* **Dónde se elige:** en su propio paso del asistente de primer arranque, *Layout*, el segundo (*"Pon el estilo la 2º pestaña y añade un mejor diseño para explicar las diferencias"*), con un dibujo de cada diseño y sus zonas rotuladas; en **Ajustes > Workbench > Appearance** con el interruptor *Agent / Editor* arriba a la derecha (el robot 🤖 y `</>`, junto a los botones de las barras) y con el comando *PiCode: Switch Layout (Agent / Editor)*. Cambia al momento, sin reiniciar.
* **Por dentro (detalle en `docs/`):** *Agent* usa los propios ajustes del editor (paneles flotantes, barra lateral a la derecha, iconos arriba, sin barra de estado), pone el chat en el centro, una columna de sesiones a la izquierda y el terminal en la barra derecha; guarda cómo estaban y *Editor* los devuelve tal cual.

### El plan va en su propio fichero, y se guarda
>
> *"me gustaría que como aquí cuando el plan se desarrolla en la vista agéntica se muestre en un archivo  a parte y no en mitad del chat."* — 2026-11-30
>
> *"y que ese plan se guarde o algo no?"* · *"para poder volver a revisarlo"*

* **Modo plan, como en Claude Code:** el interruptor *Plan* del chat (o `/plan`) hace que pi mire sin cambiar nada y termine con un plan para aprobar.
* **Fuera del chat:** el plan se abre como documento aparte, al lado del chat en *Agent*; en el chat solo queda una tarjeta con *Open plan*.
* **Se guarda con su conversación,** dentro del perfil de PiCode, y se vuelve a abrir desde la tarjeta o desde la sesión (*Open Plan*). Detalle: [`docs/DISENO.md`](docs/DISENO.md).

### Los ajustes son una sola ventana, como en Claude Code
>
> *"quiero que las opciones de picode (vscode). Se vean así como aquí en claude code o como tenemos la de cuenta, etc."* — 2026-11-20
>
> *"Podríamos unificar todo en la nueva ventana de settings y con "Categorías" llevar desde el botón por ejemplo de cuenta o sync a esas opciones. Como hacemos aquí en claude code"*
>
> *"recuerda las animaciones y eso"*

* **Una ventana, tres grupos:** *Settings* reúne *Preferences* (General, Editor, Chat and agent, Terminal, Memory, Updates, Accessibility, Keyboard), *Account* (Overview, Cloud sync, Connections, Privacy) y *Agent* (Overview, Providers and models, Agents, Skills, MCP servers, Packages, Tools, Usage limits). Ya no hay ventana *Account* ni *Chat Settings* aparte.
* **Cada botón lleva a su categoría:** Ctrl+, y el engranaje abren *General*; el avatar, *Account*; *Sync*, *Cloud sync*; el anillo de consumo, *Usage limits*. Si la ventana ya está abierta, solo cambia de categoría.
* **Un dato, una casa** (*"Revisa lo que hay en "cuenta" y "Chat Settings" para ver que no se duplique o si hay que quitar algo"*): cada cosa se cambia en un solo sitio; en los demás, como mucho, un enlace.
* **Con movimiento, pero opcional:** la ventana entra con un fundido, la marca del menú se desliza, la fila buscada se ilumina; *Reduce motion* lo apaga todo.
* **El árbol de VS Code no desaparece:** es *All settings*, al pie del menú. Detalle: ADR-046 · [`docs/AJUSTES.md`](docs/AJUSTES.md).

---

### Bienestar: descansos, silencio y un repaso
>
> *"Me gustaría algo de esto"* — 2026-12-01, sobre la página *Bienestar* de los ajustes de Claude.

* **Una página más de *Preferences*:** *Wellbeing*, en la ventana *Settings*, con tres bloques: recordatorios de descanso, horas de silencio y *Your report*.
* **Recordar, nunca bloquear:** en las horas de silencio el mensaje sale igual y un aviso amable lo recuerda una vez. Los recordatorios de descanso están apagados hasta que la persona los enciende, y se pueden posponer.
* **El informe no sale del equipo:** se calcula a petición desde las conversaciones de pi en el perfil de PiCode, sin guardar nada nuevo.
* Detalle: [`docs/BIENESTAR.md`](docs/BIENESTAR.md) · decisión: ADR-051.

---

### Lo que crea pi se ve, y se comparte
>
> *"Me gustaría que todo objeto creado en las sesiones pudieran verse. Osea imágenes, documentos, etc, aquí en claude code tenéis artefactos no?, pues algo parecido."* — 2026-11-30
>
> *"Mira como está ahí, tiene su propia página, y sustituye al chat. Algo parecido. Quiero que cada archivo se pueda compartir."*

* **Una página, *Artifacts*:** una tarjeta por cada documento, página, imagen o PDF que pi creó en las sesiones. En *Agent* sale en la columna de sesiones y ocupa el sitio del chat; en *Editor*, como pestaña.
* **Cada archivo se abre en su visor** y, con Pro, **se comparte con un enlace** que cualquiera abre en el navegador, sin PiCode.
* Detalle: [`docs/ARTEFACTOS.md`](docs/ARTEFACTOS.md) · decisión: ADR-050.

### Las extensiones tienen su tienda
>
> *"Quiero un enlace de bajo de Personalización donde nos abra una ventana como la de artefactos pero para los plugins de VSCODE con su buscador, filtros, varias categorías más buscadas etc. y tambien ver las instaladas y ver si hay que actualizar algo."* — 2026-12-13

* **Una página, *Extensions*:** descubrir, instaladas y actualizaciones, con buscador y categorías. En *Agent*, en la columna de sesiones bajo *Customization*.
* **En *Editor*,** el icono de extensiones de la izquierda lleva a esa página, y *Artifacts* tiene su propio icono debajo (solo en *Editor*).
* Detalle: [`docs/EXTENSIONES.md`](docs/EXTENSIONES.md) · decisión: ADR-057.

### Lo distinto, en una sesión nueva; y se puede apagar
>
> *"mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'"* — 2026-12-01

* **Pregunta antes, como Claude Code:** si a mitad de un chat pides algo que no tiene que ver, pi enseña una tarjeta con el título de la tarea y dos botones, *New session* y *Do it here*, y espera.
* ***New session*** abre un chat nuevo que recibe el breve de pi y se pone a ello; el de antes conserva su contexto y enlaza al nuevo. ***Do it here*** sigue en el mismo chat.
* **Lo que sigue al trabajo nunca pregunta:** continuaciones, correcciones, el primer mensaje. Ante la duda, aquí.
* **La opción:** *Settings › Chat and agent › Suggest new sessions for unrelated tasks*, encendida de serie. Detalle: [`docs/SESION-NUEVA.md`](docs/SESION-NUEVA.md) · decisión: ADR-052.

### Mejorar el mensaje antes de enviarlo
>
> *"Sobre lo primero, mola, podríamos integrarlo."* — 2026-12-04, sobre pi-prompt-enhancer
>
> *"Esto siempre se vería, es normall?; piensa en el usuario."*

* **Un ✨ que aparece al escribir:** junto a *Send*, solo cuando hay texto; lo convierte en un encargo claro con lo que PiCode ya sabe del chat y del proyecto. Se oculta en *Settings › Chat and agent*; Ctrl+Alt+E funciona siempre.
* **Nunca se envía solo:** el resultado queda en la caja y Ctrl+Z devuelve tu borrador.
* **Con el modelo del chat y barato:** una petición corta, no una sesión de pi; engram hace de buscador. Detalle: [`docs/ENHANCE.md`](docs/ENHANCE.md) · decisión: ADR-053.

### Tus instrucciones, en todos los chats
>
> *"Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?"* — 2026-12-05, sobre `APPEND_SYSTEM.md`
>
> *"Piensa bien como debería estar en ajustes, como debería estar en todos lados"* · *"puede ser fácil de encontrar?"*

* **Una página, *Settings › Agent › Instructions*:** lo que escribes ahí lo tiene en cuenta PiCode en todos los chats. Se llega desde el chat vacío, `/instructions`, la paleta, *Customization* y *Chat and agent*.
* **Lo tuyo y lo del proyecto se suman,** nunca se pisan; lo del proyecto se edita en su `AGENTS.md`.
* **PiCode propone, tú decides:** si dices «a partir de ahora…», sale una tarjeta *Save* / *Not now*; nada se guarda sin ella. Se apaga con *Suggest saving preferences*.
* **Viaja con la nube y se importa** del pi del ordenador sin pisar lo tuyo. Detalle: [`docs/INSTRUCCIONES.md`](docs/INSTRUCCIONES.md) · decisión: ADR-054.

---

## 6. Modelo de Negocio y Nube

### El programa es gratis; lo que se vende es la nube

* **PiCode es 100% gratuito y completo:** No hay funciones recortadas ni dependencia de la nube para su funcionamiento local.
* **Valor comercial:** Sincronización y respaldo en la nube de toda la configuración (PiCode y Pi) como un único bloque.
* **Unidad de perfil:** Toda la configuración vive en un perfil interno propio que se sube/baja como una unidad aislada.
* **Seguridad de credenciales:** `auth.json` y tokens requieren cifrado y consentimiento explícito del usuario antes de subir a la nube.
* **Todo lo Pro vive en la cuenta** (2026-11-06; desde el 2026-11-20, el grupo *Account* de la ventana *Settings*): la sync y las funciones Pro futuras (por ejemplo, conectores con las issues de GitHub o Jira) se muestran y se activan ahí, detrás de una sola comprobación de plan. Ver [`docs/CUENTA.md`](docs/CUENTA.md).

---

## 7. Formas de Trabajo y Comunicación

### Autonomía de ejecución
>
> *"No me pidas permisos ni que revise yo nada, termina TODAS las fases."*

* Una vez autorizado un trabajo, se ejecuta hasta el final sin interrupciones. Las decisiones de producto no cerradas se toman, se registran y se explican al terminar.
* Transparencia total: lo que no se pueda completar se informa con la misma claridad que lo terminado.

### Un solo canal: estable; se prueba en local
>
> *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"* — 2026-11-29
>
> *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."*

* **Un canal público:** PiCode sale solo en estable (`master`). Beta y experimental reciben una última versión, el puente, y se retiran.
* **Se prueba en local:** `npm run build` saca PiCode portable, el mismo que se publica, con sus datos dentro de su carpeta. Cuando el dueño lo da por bueno, sale la release.
* **Sin canal que elegir** (*"quita eso de dev no tiene sentido pq la gente puede buildearlo y usarlo como portable"*, *"buildearlo poniendo --channel eso ya no es necesario"*, 2026-11-30): ni *PiCode Dev* ni `--channel`; quien compila PiCode obtiene PiCode.
* **Nadie se queda atrás:** el puente instala estable con un botón, y estable trae los ajustes, la cuenta, las extensiones, las conversaciones y el perfil de pi de la versión vieja. Lo que ya haya en estable se queda.
* Detalle y orden de publicación: [`docs/UN-CANAL.md`](docs/UN-CANAL.md) · decisión: ADR-048.

### Builds sin instalador por defecto
>
> *"Generame solo la build portable luego y no el instalador, el instalador dejalo a partir de ahora si no te lo pido explicitamente."* — 2026-10-14

* Toda build local produce **solo el pack portable** (`PICODE_SKIP_INSTALLER=yes`); desde el 2026-11-30 es PiCode a secas (ver «Un solo canal» arriba).
* El instalador se construye **solo a petición explícita** del dueño.

### Reportes de cierre
>
> *"Una vez finalices dame un reporte."*

* Al terminar: informe con qué está hecho y verificado, qué falta, por qué y dónde quedó registrado.

### Una sola release por canal

> ⚠️ **Sustituido en parte el 2026-11-29** por «Un solo canal: estable» (arriba): ya solo hay un canal, que sigue mostrando una única release. Se conserva la frase original.

>
> *"recuerda borrar la release anterior siempre"* — 2026-10-16

* Cada canal (stable, beta, experimental) muestra **una única release en GitHub: la más nueva**.
* Al publicar una release nueva, el pipeline borra automáticamente la anterior del mismo canal, con su tag.
* El borrado va **después** de publicar la nueva: si un run falla a mitad, el canal nunca se queda sin release.
* El guard de "versión estrictamente más nueva" no depende de la lista de releases: lee la versión anterior del feed del canal en el árbol, así que sigue funcionando tras borrar.

### Mantener limpias las ramas
>
> *"haz como norma revisar las ramas y que todo esté siempre limpio cuando sea el momento (ejemplo después de sacar una release)"* — 2026-11-25

* **Al cerrar una release o un trabajo:** revisar las ramas y los worktrees locales y remotos, y retirar los temporales que ya no se necesiten. Al terminar la limpieza deben quedar los tres canales: `master`, `beta` y `experimental`. **Desde el 2026-11-29** (un solo canal), `beta` y `experimental` se mantienen solo hasta que salga el puente; después queda `master`.
* **Sin perder trabajo:** antes de borrar, comprobar cambios pendientes, archivos ignorados, commits exclusivos y propuestas abiertas; conservar o respaldar lo necesario y no interrumpir trabajos activos. Las ramas temporales necesarias para un trabajo en curso permanecen hasta que termine.
* **Código en desarrollo:** mantener los cambios de producto sobre `experimental` actualizado. Las operaciones remotas y destructivas siguen las autorizaciones vigentes de la sesión.

### La página de la release cuenta lo que cambió
>
> *"recuerda añadir tu siempre el texto de la release mejorado y con el changelog"* — 2026-10-16

* Toda release lleva, sobre el changelog crudo, **un resumen agrupado por tipo de cambio** (novedades, arreglos, rendimiento, editor, seguridad, resto) con iconos — lo genera `build/release.mjs release-notes` a partir de los commits del rango y el pipeline lo inserta solo.
* Los commits de feed y housekeeping no aparecen: no le dicen nada a quien lee la página.
* Siempre conserva: la descripción del canal encima (`build/release-notes/<canal>.md`), el changelog generado por GitHub debajo (con el enlace de comparación apuntando al propio tag) y la tabla de archivos.

### Las novedades se explican y se prueban
>
> *"quiero algo como lo que saca vscode con muchos cambios y bien explicados (para el usuario) pero no en una paginita si no en un popup"*
>
> *"quiero que sea interactivo, que si añado algo nuevo al layout puedas probarlo y cosas así o previsualizar cosas"*

* **Una ventana, no una página:** una entrada por novedad, explicada para quien usa PiCode, con una demo que se puede tocar y un botón que hace lo real. Se pasa a mano: nada avanza solo.
* **Pro o para todos, siempre dicho** (*"hay que recalcar que son mejoras en las cosas pro y que son mejoras normales o free"*): la lista va en dos grupos y cada página lleva su etiqueta. Una novedad Pro se puede leer y probar en su demo con cualquier cuenta; su botón, sin Pro, lleva a los planes.
* **Cada release añade las suyas:** van en `picodeWhatsNewHighlights.ts`, con la versión que las trae, y se traducen a los 13 idiomas. La lista cruda de la release sigue debajo, en *All changes*.
* **Solo las de la versión en curso** (*"Cambia de versiones tanto de la 1.0 a la 2.0 como de la 2.1 a la 2.2"*, *"solo es incremental en la build de patches 2.2.1 a 2.2.2"*, 2026-11-12): la ventana enseña las páginas de su línea (2.2.x) y nada de la anterior, se abra al actualizar o desde *Ayuda*. Dentro de la línea se acumulan: la 2.2.2 enseña las de la 2.2.0, la 2.2.1 y la 2.2.2. La web hace lo mismo.

### Las actualizaciones llegan pequeñas, y no se rompen
>
> *"Hay que pensar un sistema de hotfixes rápidos para esto que no sea rebuildeando todo."* — 2026-10-27
>
> *"No quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."*
>
> *"y en vez de hablar de fixes solo añadimos también "minor update" en plan un pack de fixes + alguna mejora nueva"*

* **Una sola numeración:** cada hotfix es una versión de verdad (`0.5.0` → `0.5.1`). Lo que cambia es la descarga: quien está en la versión anterior (portable) baja solo lo que cambió; el resto, la release completa. Mismo resultado.
* **Tres etiquetas, que se ponen solas:** *Hotfix* (solo arreglos), *Minor update* (arreglos y alguna novedad) y *Release* (no cabe en un zip pequeño).
* **Nunca peor que antes:** el paquete se prueba antes de publicarse, va firmado, se aplica sobre una copia y, si la versión nueva no arranca, se vuelve sola a la anterior con el perfil. Cualquier fallo termina en la descarga completa.
* **Qué entra y qué no:** el editor, las pantallas y la extensión sí; Electron, dependencias, pi, engram y la identidad del producto, no. Un cambio que migre datos del usuario tampoco entra en un hotfix.
* Detalle y uso: [`docs/HOTFIX.md`](docs/HOTFIX.md) · decisión: ADR-034.

### Idioma del proyecto y del producto
>
> *"En español."*
>
> *"NOno a ver todo ha de estar en ingles, tu me hablas en español, ya costruiremos paquete sde lenguajes para todos los demás idiomas. Pero a priori en inglés."*

* **Producto (Interfaz):** Todo lo que ve el usuario final va en **inglés** (ventanas, avisos, comandos, ajustes, respuestas del chat sobre herramientas).
* **Comunicación interna:** La interacción con el dueño y los reportes se mantienen en **español**. La documentación (`docs/`, README y wiki) se escribe en **inglés**; `AGENTS.md` se queda en español porque son las palabras del dueño.
* **Internacionalización:** Otros idiomas se añadirán mediante paquetes de lenguaje sobre la capa superior, sin mezclar cadenas en el código base.
* **Excepciones técnicas:** Mensajes de commit, comentarios de código e identificadores permanecen en inglés.
* **Siempre se escribe en inglés:** todo código nuevo, sus comentarios, las cadenas de código y los mensajes de las herramientas se redactan en inglés — **nada en español** en el código («añade en el agents.md que siempre se escribe en inglés» / «tradúcelo todo al inglés, nada en español», 2026-10-16).
  * Si aparece español en el código (citas del dueño incluidas): se **borra** si el resto del comentario se entiende solo, o se **traduce** si hace falta para entenderlo.
  * Única excepción: `AGENTS.md`, que se queda en español porque son las palabras del dueño.
* **Datos que no son texto nuestro:** las pruebas de acentos/teclados upstream, los nombres de idioma de los paquetes (`"español"`) y los mensajes citados de terceros se quedan como están.

### Comunicación clara y funcional
>
> *"necesito que me expliques a partir de ahora todo muy sencillo, no necesito nada técnico, quiero hablarte y que me hables funcional y fácil."*

* Explicaciones centradas en **qué hace y qué cambia para el usuario**, sin tecnicismos ni nombres de código/ficheros.
* Lenguaje directo y frases cortas.
* El detalle técnico se documenta de forma completa en `docs/`.
* Explicación funcional de errores: qué significa la falla (ej. "no se pudo conectar"), no la causa en el código.

### La ventana de gestión del chat habla de pi, no de Copilot

* La página **«Agent Customizations»** del chat debe listar los elementos reales del runtime pi (perfil en fuerza), no los de las convenciones de GitHub/Copilot.
* **Agents**: los agentes de pi. **Skills**: las de pi y las del proyecto. **MCP Servers**: los servidores mcp de pi. **Plugins**: los paquetes instalados de pi.
* **No existen** en este producto: **Instructions**, **Prompts** y **Hooks** (pi no tiene hooks) → fuera de la navegación y de la rejilla de la página.

---

### Cada carpeta se documenta al lado, y el mapa se genera
>
> *"deja avisado algo en el agents.md no? de usar esto"* — 2026-10-16

* **Toda carpeta nueva lleva su `README.md`:** una frase de qué hace esa carpeta y qué hay
  dentro, escrito al lado del código. Si no lo trae, CI lo avisa y el PR se detiene
  (`build/docs.mjs check`; las excepciones se apuntan en `.docsignore`).
* **Los README y la documentación, siempre en inglés:** todos los `README.md` del repositorio, todos
  los `.md` de `docs/` y la wiki se escriben en inglés («Los README SIEMPRE en inglés» y «todo MD de DOCS
  o wiki también en inglés», 2026-12-20). Solo `AGENTS.md` se queda en español, porque son las palabras del dueño.
* **El mapa se genera, no se escribe:** `docs/MAPA.md` sale de esos README con
  `node build/docs.mjs map` y **nunca se edita a mano**. Solo se refleja lo versionado: restos
  locales y salidas de build no entran.
* **Nivel fichero solo cuando el nombre miente:** si el nombre ya explica el fichero, no se
  documenta; si no, dos líneas de cabecera con el porqué.
* **La zona upstream no se documenta fichero a fichero:** `src`, `cli`, `build`,
  `scripts`, `resources`, `remote` y las extensiones built-in llevan un solo aviso de que no
  son nuestras (ahí está casi todo el código y detallarlo es trabajo que se pudre).
* **Dónde mirar primero:** `docs/MAPA.md` (árbol con una frase por carpeta) y, para saber quién
  llama a quién, el grafo de código (`.codegraph/`), no la documentación.

---

## 8. Trabajo por Fases

### Quiero ver las fases del trabajo mientras avanza
>
> *"Cuando lanzo fases de tareas no las veo… Tengo una lista con fases y no se ven."*
> *"gentle-ai siempre lo muestra ¿no deberíamos hacer lo mismo?"*

* **Panel de fases siempre visible:** al empezar cualquier trabajo con varias fases o pasos, el agente registra la lista completa con la herramienta `set_plan` (extensión pi-plan-widget de pi) y la mantiene actualizada: `in_progress` en la fase en marcha, `done` al cerrar cada una.
* **El panel es estado real, no decoración:** no se eliminan las fases ya hechas y cada cambio de fase se refleja en el panel en el mismo turno.
* **Sin ruido:** trabajos triviales de un solo paso no llevan plan.

## 9. La memoria: pi, durable y engram

> ⚠️ **Sustituido en parte el 2026-10-25:** durable sale del producto (sección 4). Pi y engram siguen como están descritos; lo que aquí se dice de durable es historia.

### Tres papeles, y ninguno repite al otro
>
> *"Pi es el agente | Durable las sesiones y el registro | Engram la memoria"*
>
> *"La idea es integrar a engram en picode, que funcione con pi y pi durable."*

* **Pi piensa.** Es el único que ejecuta: modelo, herramientas, permisos, pantalla.
* **Durable recuerda lo que pasó.** Las sesiones, el registro palabra por palabra y el trabajo
  largo que sigue sin el dueño delante. No piensa y no decide.
* **Engram recuerda lo que importa.** Conocimiento curado (decisiones, convenciones, porqués)
  que sobrevive a todo y que **es lo único que ve otro agente** de la misma máquina.
* **Las flechas van en un solo sentido:** pi escribe en los dos. Durable no lee la memoria y
  engram no lee las conversaciones; se cruzan solo a través de pi.
* **No son dos agentes:** el pi del chat y el pi durable son el mismo pi. Durable es dónde
  apunta y a dónde manda lo largo.

### Engram vive en el producto
>
> *"Yo quiero a engram en el producto, osea quiero que se ejecute con pi. ¿esto sería así?, si un usuario escribe engram tiene que funcionar."*

* Engram **viaja dentro de PiCode**, como durable: no se instala aparte.
* **Una sola declaración** en el perfil sirve a los dos motores.
* Escribir **`engram`** en el terminal integrado tiene que hacer algo de verdad.
* ~~El paquete `gentle-engram` de pi **no entra**: el protocolo de memoria se escribe aquí.
  Sigue valiendo la lista de `left-behind-packages.ts`.~~ **Sustituido el 2026-10-25:** gentle-engram entra, fijado por el producto (ADR-031). La lista de `left-behind-packages.ts` queda vacía.

### Su memoria es del usuario, no del perfil
>
> *"Luego donde gestiona él su memoria que será .engram es otro tema, el puede leer si ya hay algo existente o crearlo en el pc del usuario"*

* El almacén vive en **`~/.engram`** y **se comparte** con cualquier otro agente de la máquina.
* **Se mira primero:** si ya hay almacén se reutiliza **tal cual**; si no, se crea. Nunca se
  mueve, ni se migra, ni se pisa.
* **Consecuencia aceptada:** la memoria **no viaja con el perfil en la nube**. Queda apuntado
  como deuda, no se esconde.
* Si ya hay un engram sirviendo, PiCode **se engancha a ese**; no abre otro sobre la misma base.

### Lo que enseña el TUI, se enseña en el editor
>
> *"Recuerda que tienes que añadir todo lo que engram muestra en el TUI en el Editor de PICODE"*

* Se porta **lo que muestra** (datos y acciones), no el TUI: ni sus teclas, ni su tema, ni su
  terminal.
* Todo vive en **superficies que ya existen** (la vista del contenedor, una pestaña del editor y
  Ajustes). No se inventa panel, pestaña ni página de ajustes propia.
* **Las «sesiones» de engram no se pintan como sesiones:** son registros de atribución, y las
  sesiones de verdad son las de durable. Aparecen como *«de dónde salió»* dentro del detalle.
* La interfaz habla nuestro idioma: inglés, iconos, sin rutas ni nombres internos.

> 📋 El detalle punto por punto, con lo hecho y lo que falta, vive en
> [`docs/ENGRAM.md`](docs/ENGRAM.md).

## Registro de Cambios

* **2026-09-23** · Creado con las frases iniciales de la sesión de trabajo.
* **2026-09-23** · Añadido punto sobre conectar proveedores y modelos propios para la instancia elegida.
* **2026-09-23** · Añadido punto sobre selección de temas desde el catálogo e integración con Open VSX.
* **2026-09-24** · Añadida la regla de comunicación sencilla y migración del detalle técnico a `odd/tasks/`.
* **2026-09-24** · Clarificación de la arquitectura de Pi: Pi vive dentro de PiCode como **Host**. Prohibida la escritura en `~/.pi/`. Opciones explícitas para conexión y migración externa.
* **2026-09-24** · Confirmado que **no existe extensión propia**: todo el desarrollo va dentro del núcleo del editor.
* **2026-09-25** · Regla de UI: La pantalla muestra acciones y estados (*Built*, *Stop build*), no explicaciones de funcionamiento interno.
* **2026-09-25** · Definición del idioma: El producto habla **inglés** para el usuario; la comunicación con el dueño y la documentación interna se mantienen en **español**.
* **2026-09-27** · Regla de los iconos: la marca de agua cambia de hogar al borrarse la carpeta `extensions/` por decisión del dueño («pues borrala»); pasa al núcleo (`.../contrib/picode/browser/media/`). El dibujo de trazos del editor vacío no cambia.
* **2026-09-27** · Añadida la regla de la ventana de gestión del chat: datos de pi (agents, skills, mcp, packages) y eliminadas Instructions, Prompts y Hooks.
* **2026-10-01** · Icono de la barra de actividad: es **la marca de PiCode**, no la rosa («lo de la rosa cambialo por el de picode»). Esa marca lleva pareja claro/oscuro, porque un icono de fila se pinta como imagen y una sola tinta desaparece en uno de los dos temas.
* **2026-10-01** · Regla de estilo visual: iconos y emoji siempre («añade siempre iconos, de marcas, de emojis etc»), con marcas reales y comprobadas; sin badge que no lleve a ningún sitio.
* **2026-10-09** · pi durable deja de ser experimental: vive en el source de PiCode («tratalo como algo ya que vive en picode»). Su casa es `durable` y en la UI se llama Durable agent, sin el "(experimental)".
* **2026-10-13** · Regla de fases visibles: el trabajo por fases se muestra en el panel de pi (`set_plan`, widget de pi-plan-widget) («tengo una lista con fases y no se ven»). Confirmado funcionando por el dueño.
* **2026-10-14** · Builds sin instalador por defecto: solo pack portable; el instalador solo a petición explícita («Generame solo la build portable luego y no el instalador»). 
* **2026-10-16** · Una sola release por canal: al publicar una release nueva, el pipeline borra la anterior del mismo canal («recuerda borrar la release anterior siempre»). 
* **2026-10-16** · Página de release: resumen agrupado por tipo de cambio + changelog, siempre («recuerda añadir tu siempre el texto de la release mejorado y con el changelog»).
* **2026-10-16** · `odd/tasks/` deja de usarse: la carpeta se retira por decisión del dueño («odd ya no lo usamos») y el detalle técnico queda en `docs/`.
* **2026-10-16** · Aclaración a «no existe extensión propia»: el conector (`extensions/picode`) es código del núcleo, viaja en el árbol y se empaqueta con el editor — no es una extensión aparte que se instala.
* **2026-10-16** · Documentación por carpeta: cada carpeta lleva su `README.md` al lado del código, el mapa `docs/MAPA.md` se **genera** con `build/docs.mjs map` y CI vigila que no aparezcan carpetas sin ficha (`build/docs.mjs check`) («deja avisado algo en el agents.md no? de usar esto»).
* **2026-10-16** · El pi del PATH: **nunca** se toca a mano («esto no lo toques NUNCA, es el pi que estamos corriendo ahora mismo»), pero **sí vía la app** — si el HOST conectado es el externo (PATH), el producto debe poder actualizar su Pi y sus Packages («si conectamos el HOST que sea el Externo (PATH) debería poder actualizar Pi y Packages del externo»).
* **2026-10-20** · Memoria del producto: **pi piensa, durable recuerda lo que pasó, engram recuerda lo que importa** («Pi es el agente | Durable las sesiones y el registro | Engram la memoria»). Engram viaja dentro de PiCode y sirve a los dos motores («quiero a engram en el producto… si un usuario escribe engram tiene que funcionar»). Su almacén vive en `~/.engram`, se reutiliza si existe y se comparte con otros agentes — con su coste aceptado: no viaja con el perfil («él puede leer si ya hay algo existente o crearlo en el pc del usuario»). Todo lo que su TUI muestra se muestra en el editor, en superficies que ya existen («tienes que añadir todo lo que engram muestra en el TUI en el Editor de PICODE»). Registro punto por punto en [`docs/ENGRAM.md`](docs/ENGRAM.md).
* **2026-10-22** · Texto del editor: **todo texto que va en el editor se escribe con carácter funcional para el usuario** («todo texto que va en el editor en su mayoría son escrito con carácter funcional para el usuario»). Etiquetas, mensajes, tooltips, notificaciones y filas del panel hablan de qué hay y qué se puede hacer, sin nombres de código, rutas ni detalles de la maquinaria interna.
* **2026-10-25** · Durable sale del producto: **el producto es Pi + Gentle AI** («quiero quitar todo durable, ya que impacta con Gentle»). La lista del panel pasa a ser la de los transcríptos de pi; ADR-030 sustituye a ADR-018, 020 y 021. Siguen: entrada de gentle-pi y gentle-engram.
* **2026-10-25** · gentle-pi y gentle-engram entran como paquetes fijados del producto, sin su terminal, con la telemetría apagada y sin descargar el programa auxiliar (ADR-031). La memoria de pi pasa a ser la de gentle-engram.
* **2026-10-25** · El panel Tasks enseña los subagentes de gentle-pi, a partir de lo que gentle-pi ya publica (ADR-032).
* **2026-10-25** · Los modelos de los agentes de gentle se eligen desde el editor, con `/gentle:models` o la vista de estado («quiero poder los modelos que yo quiera a cada uno»; ADR-031, adenda 4).
* **2026-10-25** · Lo de gentle-pi se queda dentro del perfil de PiCode (nada en `~/.pi`), y el paquete `@earendil-works/pi-durable` se deja atrás en las importaciones y no se ofrece actualizar (ADR-031, adenda).
* **2026-10-25** · Un solo sistema de subagentes y una sola memoria: los de gentle («¿no debería siempre elegir el de gentle?»). Los paquetes que hacen lo mismo (`@tintinweb/pi-subagents`, `pi-interactive-subagents`, `pi-memory`) se dejan atrás en las importaciones y se apagan en el perfil (ADR-031, adenda 2).
* **2026-10-25** · Los subagentes de gentle-pi arrancan el pi que lleva el editor (antes fallaban con «spawn pi ENOENT»), y el panel Tasks ya los enseña (ADR-031, adenda 3). Sus agentes `review-*` solo funcionan dentro de la revisión nativa, que necesita el programa auxiliar que el producto no instala.
* **2026-10-26** · Engram al cerrar: la **última ventana** de PiCode que se cierra apaga el engram **que PiCode arrancó** («engram debería cerrarse si se cierra picode no?», «que sea el último proceso de picode el que cierre engram»); uno que ya estaba sirviendo de otro agente no se toca nunca. Antes quedaba suelto y retenía archivos de la carpeta de PiCode.
* **2026-10-26** · pi-intercom viene de serie («Haz que venga de serie»): las sesiones de pi se pueden mandar mensajes entre sí. Fijado como gentle-pi y gentle-engram, con sus datos dentro del perfil y su proceso intermediario arrancado con el propio editor, sin Node instalado (ADR-033).
* **2026-10-26** · Cada chat del editor es su propia conversación de pi («si hazlo»): un chat nuevo ya no sigue escribiendo en el anterior, cada uno sale como su fila en Sessions y los chats abiertos se ven entre sí en pi-intercom, con el nombre de su primer mensaje (ADR-033, adenda 1).
* **2026-10-27** · El chat puede buscar y leer las conversaciones anteriores de la lista Sessions, también las de antes de cerrar PiCode («sí, haz que pi pueda buscar y leer mis conversaciones anteriores de la lista Sessions»; ADR-033, adenda 2).
* **2026-10-27** · Actualizaciones pequeñas: **hotfix, minor update y release** («un sistema de hotfixes rápidos que no sea rebuildeando todo», «no quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas»). Una sola numeración; el zip pequeño lleva solo lo que cambió, se prueba antes de publicar, va firmado y, si la versión nueva no arranca, se vuelve sola a la anterior (ADR-034, `docs/HOTFIX.md`). Al probarlo se arregló un fallo antiguo de la actualización portable: su script se movía a sí mismo y la dejaba a medias.
* **2026-10-29** · Las piezas fijadas de Gentle AI se actualizan solas («un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado»): un bot diario mueve el pin, lo seguro se fusiona solo en `experimental` y lo demás espera revisión; el motor de engram siempre espera (ADR-035).
* **2026-10-29** · Todo se actualiza desde la app («quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc.»): las piezas de Gentle AI y el motor de engram salen en *Updates* con el resto, y el pin del producto pasa a ser el mínimo, no el techo (ADR-035, adenda 1).
* **2026-10-29** · Gentle Shell revisado: es la parte de terminal de gentle-pi y no se integra entera; solo se trae su consumo de suscripción. La tarjeta *Usage limits* enseña ChatGPT y Claude además de NaN, con avisos al 80 % y al 95 % («Sí, tráelo»; ADR-036).
* **2026-10-29** · Comandos en el chat revisados uno a uno («revisa que todos los comandos de gentle-ai y pi estén usables y disponibles en el chat del editor»): las skills del menú `/` ya se cargan, los comandos del terminal de pi (`/compact`, `/session`, `/export`, `/name`…) los responde el editor, las plantillas salen en el menú y lo que solo existe en el terminal se dice claro y se oculta del menú (ADR-037).
* **2026-10-29** · El chat aprende solo qué comandos son de terminal y los quita del menú («automatizalo claro»); al instalar un paquete, sus comandos, plantillas y skills entran solos, sin reiniciar («si instalo packages quiero que se integre todo») (ADR-037, adenda 1).
* **2026-10-29** · `/export` guarda donde debe y se abre en el navegador integrado («Cuando le des a open it quiero que lo abras con el explorador integrado»); las conversaciones antiguas también tienen los comandos en el menú `/` (ADR-037, adenda 2).
* **2026-10-30** · Dictado por voz en el chat, en el equipo y sin nube: el mismo modelo y motor que fija Gentle, con el micrófono del editor. Se descarga a petición (≈ 700 MB, con firmas), se dicta frase a frase y nunca se envía solo. Plan, resultados y límites en [`docs/VOZ.md`](docs/VOZ.md).
* **2026-11-01** · Dos diseños, *Agent* o *Editor* («quiero poder elegir entre agente o entre editor en el setup o en las opciones», «Classic sería el Editor»): *Agent* pone el chat en el centro y las sesiones a la izquierda en el mismo editor; *Editor* es el VS Code de siempre.
* **2026-11-01** · Avisos del chat más discretos y razonamiento siempre a la vista («queda algo feo lo de gentle ahí ese texto y lo de los mcp's… avisa muy raro», «que siempre se vea el thinking lo que hace»): el informe de arranque de gentle-pi ya no sale; los MCPs que piden entrar se avisan en una sola línea con su *Sign in*, una vez por ventana; y el razonamiento de pi sale abierto mientras trabaja y se queda abierto.
* **2026-11-01** · Cualquier idioma debe traducirse bien («quiero que cualquier idioma se traduzca bien»): el paquete de idioma de Microsoft no conoce lo que PiCode añade o reescribe, así que PiCode lleva sus propias traducciones por idioma (`src/vs/workbench/contrib/picode/l10n/`), que el editor mezcla sobre el paquete instalado; `node build/l10n.mjs check` vigila que cada idioma esté completo.
* **2026-11-01** · Los 13 idiomas son de verdad («quiero que cualquier idioma se traduzca bien», «traduce todos los textos»): las cuatro superficies que el usuario lee —el editor (1.315 frases), la ventana de primer arranque (209), lo que dice el conector (537) y los títulos de sus comandos en la paleta (46)— llegan traducidas a `cs`, `de`, `es`, `fr`, `it`, `ja`, `ko`, `pl`, `pt-br`, `ru`, `tr`, `zh-cn` y `zh-tw`. El texto del código sigue en inglés y los ficheros de idioma **no se escriben a mano**: `build/l10n.mjs` los saca del código (`extract`), reparte por trozos lo que falta (`split`), junta lo traducido (`merge`) y `check` para CI si a un idioma le falta una frase, se come un `{0}` o el bundle se quedó atrás. Detalle y reglas: [`docs/IDIOMAS.md`](docs/IDIOMAS.md) · decisión: ADR-038.
* **2026-11-02** · El estado de la derecha no se pierde al encogerla («que entorno al hacerse la parte derecha más pequeño vuelva a estar en el listado de arriba a la derecha de iconitos. Para poder ponerlo solo a él o al explorador de ficheros»): *Status* entra como una vista más de esa barra, con su icono en la fila de arriba, y su columna se recoge cuando el panel es lo que está abierto. Con la barra estrecha se elige ahí, como cualquier otra vista.
* **2026-11-02** · *Status* es o columna o pestaña, nunca las dos («quería que estado se ocultara de la izq y fuera a la derecha cuando la barra de la derecha fuera pequeña y saliese en el icono, si no, se oculta el icono y luego aparece estado + lo que sea»): con la barra ancha, columna y sin icono arriba; estrecha, solo el icono. Corrige el diseño que salía duplicado.
* **2026-11-02** · Estado vuelve si era la pestaña abierta («si estaba en estado al estar achicado y no en explorador pues eso, que es lo natural no?»): al estrechar la barra se recupera la pestaña que había antes de ensancharla. Y los iconos de la barra derecha se ordenan al entrar en Agent («reorganiza bien los iconos de arriba»): Estado, explorador, búsqueda, control de código, terminal, problemas, salida, depuración y extensiones.
* **2026-11-02** · *Status* enseña lo mismo que el panel de PiCode («mejores sumarize con todo lo que tiene Picode… tareas en segundo plano sería lo que tiene tareas (tasks) de la ext picode, y añadir la parte de Memoria»): *Tasks* (lo que está en marcha y lo terminado) y *Memory* (recuento, carpetas abiertas, búsqueda y comprobación); el icono de PiCode ya no sale en Agent, y el icono suelto de arriba de la columna de sesiones tampoco («y pq hay un iconito ahí en la vista agentica?»).
* **2026-11-02** · La primera vez en Agent, la barra derecha solo con *Status* y el chat y Bienvenida al 50 % («cuando abras por primera vez solo salga el sumarize a la derecha… el welcome y el chat cojan 50% cada uno»); si se cierra Bienvenida no vuelve a abrirse sola («y si cierro welcome que no vuelva a salir cada vez que abro o cierro»). Los arranques siguientes respetan lo que el usuario dejó.
* **2026-11-02** · Todo lo nuevo de *Status* sale traducido a los 13 idiomas («falta esto por traducir creo y también imagino que lo de las tareas»), y se arregla que lo que dice el conector salía en inglés aunque estuviera traducido: el editor no leía su carpeta `l10n` por ser una extensión integrada (`docs/IDIOMAS.md`).
* **2026-11-02** · El asistente prepara el idioma del editor («que el setup cogiera el lenguaje que tienes en el pc y de mientras… se descargue ese lenguage (la extension de vscodium)»): detecta el idioma del equipo, baja en segundo plano el paquete de idioma de Microsoft desde Open VSX y el editor lo instala en su primer arranque, con el aviso de VS Code para reiniciar. El idioma del editor no se puede cambiar en vivo desde el asistente porque se fija al arrancar; la actualización de PiCode sigue siendo la del actualizador de siempre (`docs/IDIOMAS.md`).
* **2026-11-02** · README público al día («actualiza el readme con lo nuevo que se ha añadido»): los dos diseños Agent o Editor, la columna *Status* (con las líneas añadidas y quitadas, las tareas y la memoria), los 13 idiomas y el asistente que prepara el idioma.
* **2026-11-02** · La bienvenida del asistente habla de la cuenta («quita lo de agente, modelo y tema… el texto de los 3 pasos cámbialo por algo de tu cuenta»; «que salga algo de registrarse y de la versión pro»): sin las tres tarjetas; el cuadro de la cuenta dice qué es (gratis, con correo, Google o GitHub; Pro añade la sincronización en la nube), tiene *Entrar o registrarse* y un enlace a los planes, y sus estados (esperando, sesión iniciada, cerrar sesión) se ven como botones y no como enlaces con flecha.
* **2026-11-02** · El selector de idioma del asistente lleva la bandera del país («pon la banderita del país para que se vea bien»): el botón enseña la bandera y el idioma en uso, y su lista (que se abre hacia arriba, con teclado) pone la bandera de cada uno de los 14. Las banderas van dibujadas en vectorial (`resources/onboarding/flags.js`) porque en Windows las banderas emoji salen como dos letras.
* **2026-11-02** · El asistente abre en el idioma del equipo y deja el idioma puesto en el editor («mi pc está en español, picode tiene que abrir en español el setup y automáticamente instalar el idioma español en el editor»): el asistente salía en inglés porque el navegador de dentro del editor dice el idioma del editor y no el del equipo, así que ahora el proceso principal le da la lista de idiomas del sistema. Tras el primer asistente el editor instala el paquete y cambia a ese idioma solo (se reinicia una vez); tras uno posterior, ofrece el cambio.
* **2026-11-02** · En el primer arranque, *Agent* sale marcado por defecto y con la etiqueta *Nuevo* («marca agente por defecto y pon algo como "nuevo"»): se guarda desde el principio, así que dejar el paso tal cual u omitir la configuración lo mantiene. Un asistente posterior respeta lo que la persona ya tiene. *Editor* sigue siendo el valor de serie del programa.
* **2026-11-02** · El asistente no salta arriba al elegir y tiene su propia barra de desplazamiento («cuando elija una config de gentle que no me suba cada vez arriba… y dale diseño a la barra de scroll»): al repintar un paso se guarda y se devuelve la posición, y solo llegar a otro paso empieza arriba; la barra es una píldora fina con los colores del producto en lugar de la blanca del sistema.
* **2026-11-02** · El número del editor sube a la 1.144.0 antes de la release 1.0.0 («cuidado vscode ha sacado 1.144.0, revisa changelog que puede venirnos bien y sube hasta ahí»): como manda ADR-016 se subió solo el número declarado, tras medir que la API estable de extensiones es idéntica de la 1.142.0 a la 1.144.0. De las novedades de la 1.143 y la 1.144 casi todo es de Copilot y de su ventana de agentes; lo útil para traer a mano queda anotado en el ADR-016.
* **2026-11-02** · pi sube a la 1.5.0 («Pin y mejoras»): el pi de serie pasa de la 1.4.0 a la 1.5.0, tras comprobar que gentle-pi, gentle-engram y pi-intercom siguen valiendo. Al iniciar sesión con código, el editor copia el código y abre la página solo; el coste del panel Status lleva «~» cuando es una estimación y no lo que facturó el proveedor; y al actualizar un paquete que trae su lista de cambios, aparece el botón «What’s new».
* **2026-11-02** · What's New avisa del diseño nuevo («en el whats news sale lo del nuevo layout? estaría bien poder avisar ahí a la gente para que pueda cambiar»): si las notas hablan de *Agent* y la persona sigue en *Editor*, la ventana lleva el botón *Try the Agent layout* que cambia en el momento. Sale la release 1.0.1 con todo lo anterior.
* **2026-11-02** · What's New también desde Ayuda y sin saltar al repositorio («no me saltan notas y luego me reenvía directamente al repositorio eso no lo quiero», «añade Show What's New en la parte de ayuda»): el menú Ayuda lleva *Show What's New* (traducido) y, pedido a mano, enseña las últimas notas aunque esta versión no tenga las suyas; al actualizar, el editor ya no abre la lista de releases del repositorio, solo la ventana de PiCode. Release 1.0.2.
* **2026-11-02** · El razonamiento y las tarjetas de herramientas se ven mejor, y el esfuerzo de pensamiento es un desplegable («mejora el diseño del reasoning y las ventanas de comando bash, se ven mal», «la selección del thinking que sea una ventanita popup tipo dropdown como lo del modelo»): el cuadro «Entrada» de bash salía vacío porque pi no repite el comando al terminar, y ahora la tarjeta lo guarda desde el inicio y lo enseña tal cual; el pensamiento y las tarjetas abiertas tienen un diseño más ordenado, y desaparece el texto «Pi» bajo el cuadro de escritura.
* **2026-11-03** · En Agent el chat no lleva cabecera («no quiero que salga ni el título ni puertos, ahí solo está el chat pero no le pongas el título "chat"»): la fila de pestañas del panel (Chat y Puertos) se quita del diseño mientras esté Agent, y su altura pasa al chat; al volver a Editor reaparece. Las columnas del panel que antes ocupaban esa fila (tamaño de la cabecera) las reparte el propio editor.
* **2026-11-03** · Release 1.0.3 («sube todo y sube la versión patch»): reúne los arreglos del chat y de las columnas en Agent, el desplegable del pensamiento, el diseño del razonamiento y de las tarjetas de bash, los logos en blanco en temas oscuros y las filas de MCP sin solaparse.
* **2026-11-03** · Release 1.0.4 («saca la release 1.0.4»): el chat conserva sus esquinas redondeadas mientras trabaja la IA, *Status* sin título repetido y con la carpeta padre en Entorno, el diff en verde y rojo, la memoria sin versión y con sus recuerdos desplegables, y las imágenes pegadas llegan a pi y se ven como recuadro («no puedo ni copy pastear una imagen en el chat»; el modelo decide si las lee).
* **2026-11-03** · Release 1.0.5 («arreglalo y metelo y lanza la 1.0.5»): actualizar el motor de memoria ya se nota (aviso y botón para reiniciarlo, sin ofrecer otra vez lo ya descargado, un solo «Cancelar»); el botón «Deshacer estos cambios» pregunta antes, se apaga al usarlo y se ve como acción discreta con icono.
* **2026-11-05** · Status y memorias más ligeros («Revisa que podemos hacer para mejorar el rendimiento de la app y filtrados de memorias»): *Status* ya no lanza git cada 4 segundos ni repinta si nada cambió, y en segundo plano refresca cada 30 segundos; la memoria deja de descargar de nuevo sus listas, en *Agent* tiene *Show N more* y su búsqueda llega a 20 por proyecto, y gana filtros por tipo, ámbito y fecha; el contador de consumo no lee con la ventana en segundo plano, la búsqueda de conversaciones no bloquea el chat y la lista de sesiones guarda su caché entre arranques. Medición y pendientes en [`docs/RENDIMIENTO.md`](docs/RENDIMIENTO.md).
* **2026-11-05** · Abrir una carpeta ya no ejecuta su código sin permiso («Sí, arréglalo», sobre el hallazgo de la revisión de seguridad): pi solo carga el `.pi` de un proyecto si el editor confía en esa carpeta; en modo restringido, tampoco salen sus MCP, agentes y skills (ADR-039).
* **2026-11-05** · Release 1.0.7 («mete todo en experimental», «y saca la 1.0.7»): reúne la columna *Status* más tranquila, los filtros de memoria y el rendimiento, y el arreglo de seguridad por el que abrir una carpeta ya no ejecuta su código sin permiso (ADR-039).
* **2026-11-05** · Inicio de sesión y actualizaciones más seguros («Ponte con esto», sobre el reporte de seguridad): una web ya no puede conectar el editor a otra cuenta, porque cada intento lleva un valor propio que debe volver con la respuesta; y las actualizaciones completas van firmadas, así que el editor ignora un aviso de actualización que no venga de PiCode. Falta la firma de Windows, que necesita certificado (ADR-040).
* **2026-11-05** · Los comandos del chat siguen sin pedir confirmación («Dejarlo como está»): el dueño conoce el riesgo de que un fichero o una web engañen al modelo y lo acepta; solo actúan las protecciones de gentle-pi (ADR-040, adenda).
* **2026-11-05** · Release 1.0.8 («saca la 1.0.8»): lleva el inicio de sesión ligado a cada intento y las actualizaciones completas firmadas (ADR-040). Es la primera release que firma su aviso de actualización.
* **2026-11-06** · La cuenta tiene su propia ventana y todo lo Pro vive en ella («quiero un panel a parte solo para "Account" como el que tenemos de "Chat Settings»… todo lo "pro" de la app que quiero añadir debería ir ahí no solo la sync»): *Overview*, *Cloud sync* (qué se sincroniza, con interruptor por categoría), *Connections* y *Pro features*. Los conectores de issues de GitHub y Jira serán solo Pro y se enganchan a esa ventana sin tocarla. El backup de sesiones lee ya del perfil propio y no de `~/.pi` (ADR-041, [`docs/CUENTA.md`](docs/CUENTA.md)).
* **2026-11-06** · Issues de GitHub y Jira dentro de la ventana Account, solo Pro y por OAuth («que se conectara a github y te mostrara que fallos te han reportado de tus repos y desde ahi le pudieras pedir a tu sistema agentico que te lo solucionara?», «se podría conectar por oauth?», «OAuth en los dos»): cada servicio tiene su página con la lista de issues y un botón *Fix with pi* que escribe la issue en un chat nuevo sin enviarla. GitHub usa una GitHub App con código de un solo uso; Jira, OAuth con el secreto guardado en el servidor. Con cuenta gratis sale bloqueado con un único botón de mejorar el plan. Hasta registrar las dos apps y poner sus identificadores en `product.json`, salen como *Coming soon* (ADR-042, [`docs/CUENTA.md`](docs/CUENTA.md)).
* **2026-11-06** · Las issues no tienen página propia («no me gusta como está eso de github issues y jira issues en el de la izq, lo quiero en connections… un panel para cada uno visible en status. El login que sea en connections»): conectar, ver el código y desconectar se hace en la tarjeta de cada servicio en *Connections*, y cada servicio conectado tiene su panel de issues en *Status* con *Fix with pi* (ADR-042, adenda 1, [`docs/CUENTA.md`](docs/CUENTA.md)).
* **2026-11-06** · GitHub conecta por el servidor («Github no funciona y jira se queda así»): *Connect* fallaba con «Failed to fetch» porque las páginas de login de GitHub no admiten llamadas desde la ventana del editor; el código y la espera pasan ahora por el servidor de PiCode (ADR-042, adenda 2). Y Jira: la vuelta al editor llegaba con otra forma de dirección de la que se esperaba y se quedaba en «Esperando a Jira…».
* **2026-11-07** · Las filas de issues de *Status* se ven mejor («revisa como se puede mejorar la visualización de Issues»): título a todo el ancho en dos líneas, la etiqueta `[algo]` aparte, clave y antigüedad debajo, *Fix with pi* solo con icono y el total en el título del panel.
* **2026-11-07** · Visor de issues («cuando le des a una issue se abra un visualizador… en Jira… un kanban y un listado de incidencias»): pulsar una issue abre una pestaña con el proyecto entero, tablero o listado en Jira según el tipo de espacio y listado en GitHub, con la issue a la derecha (ADR-042, adenda 3, [`docs/CUENTA.md`](docs/CUENTA.md)).
* **2026-11-07** · Tarjetas arrastrables en el tablero de Jira («en el tablero kanban quiero que se deje arrastrar las tarjetas entre columnas»): arrastrar cambia el estado de la issue en Jira. Escribir en Jira pide un permiso aparte, solo la primera vez que alguien arrastra (botón *Allow*); quien no arrastra sigue en solo lectura. El dueño debe añadir `write:jira-work` a la app de Atlassian (ADR-042, adenda 4).
* **2026-11-07** · El tablero pinta las columnas de Jira, no unas supuestas («tiene que pintar las mismas columnas que hay en jira», «no te las inventes a pelo»): se leen de la configuración del tablero, que pide un permiso aparte la primera vez (*Allow*); sin él, el visor lo dice. La pestaña del visor se llama «Jira - ATW» (ADR-042, adenda 5).
* **2026-11-07** · En Agent, cada arranque abre la pestaña *Status* de la barra derecha («siempre que se abra pi code se vaya a la pestaña de summary de entorno»), en vez de la última que quedó abierta (casi siempre el explorador).
* **2026-11-07** · La issue se abre en una ventana flotante y se edita («haz que salga como ventanita central flotante y que pueda cambiar el tipo, prioridad, asignación, informador, etiquetas y resumen»): en Jira cada campo se guarda al cambiarlo, con el mismo permiso de escritura que arrastrar tarjetas; en GitHub es de solo lectura (ADR-042, adenda 6).
* **2026-11-07** · Editar descripción, buscar personas y editar en GitHub («sobre el informador, sí hazlo», «sobre github dime qué tengo que añadir y quiero edición también», «y si la descripción también»): asignado e informador con buscador (permiso `read:jira-user`), descripción editable en Jira solo si es texto sin formato, y en GitHub título, descripción, etiquetas y asignado, que piden permiso de escritura de issues en la GitHub App (ADR-042, adenda 7).
* **2026-11-07** · Conectar GitHub deja ver las issues («quiero que al conectar con GitHub las issues se vean»): al conectar se abre sola la página para instalar la App de PiCode en los repositorios y las issues salen en cuanto se instala; sin instalar, el panel lo dice con un botón en vez de «no hay issues» (ADR-042, adenda 8).
* **2026-11-07** · Cada panel enseña el proyecto de la carpeta abierta («sería factible que solo se vean los issues del proyecto en el que estamos», «y en jira si no hay space… se podría crear o vincular»): GitHub, el repositorio de la carpeta con un interruptor para ver todos; Jira, un espacio vinculado a la carpeta desde un selector, que también lleva a Jira para crear uno (ADR-042, adenda 9).
* **2026-11-07** · La elección del proyecto es un desplegable pegado al botón del panel («haz un dropdown desde la status bar no desde ahí»), no la barra de búsqueda de arriba. Aviso aprendido: la App de GitHub se instala por cuenta, así que si los repositorios son de otra cuenta u organización (`Tomas-Platero` frente a `TomasPlatero`) hay que instalarla también ahí (ADR-042, adenda 9).
* **2026-11-07** · Desplegables, prioridades y avatares del visor de issues («no se ve bien que es un dropdown», «dale color a la prioridad», «dale avatar si trae del usuario responsable», «quita el texto ese», «usa las prioridades y los tipos que traiga del espacio de jira y traduce lo que haga falta»): Tipo, Prioridad y personas llevan borde y flecha; la prioridad tiene cinco colores (de rojo a azul); las tarjetas y el listado enseñan la foto del responsable si la tiene; desaparece el aviso del formato de la descripción; los tipos y prioridades salen de los que permite el espacio de Jira y sus nombres estándar se traducen. En español, «issues» pasa a «incidencias».
* **2026-11-08** · Suben las piezas de Gentle AI («upgradea esto», «revisa las notas de actualización»): gentle-pi 4.7.0, gentle-engram 0.7.0 y el motor de engram 3.7.0 (sumas comprobadas por tres vías). Las dos extensiones nuevas de gentle-pi que solo sirven en la terminal (el fichero de estado para Herdr y el aviso de tokens por segundo) se dejan fuera, como las anteriores (ADR-035).
* **2026-11-08** · Issues en el diseño Editor, plan del agente en Status y sin hueco arriba («en la ventana editor no hay nada de las issues de jira y github, quiero… que solo se activa si tienes cuenta pro», «en agente en la parte de entorno hay un espacio arriba muy feo quitalo», «que sea como en claude code»): *Issues* es una vista más del contenedor de PiCode, solo con cuenta Pro; *Status* y *Tasks* enseñan el plan del agente (sus pasos y cuántos lleva) junto a los agentes en marcha; y la fila de título vacía de *Status* ya no ocupa 32 px (ADR-042, adenda 10).
* **2026-11-08** · *Status* enseña lo mismo que *Tasks* («quiero lo mismo que hay de tasks en la extensión de picode ahí»): el resumen, el plan, *En marcha* y *Terminado* con su número, los trabajos en segundo plano (la 1.0.6 los había quitado de esta columna) y cada fila se abre a sus detalles. Las dos superficies leen los mismos datos. La segunda línea de *Tasks* («No hay tareas…») no se copia, porque repite la primera.
* **2026-11-08** · Volver a *Editor* deja el panel de abajo como estaba («cuando cambie a vista de editor se me abre el terminal abajo… no quiero que se abra»): *Agent* lo usa para el chat y lo enciende, y al volver se quedaba abierto con el terminal; ahora solo sigue abierto si ya lo estaba antes de pasar a *Agent*. Y los trabajos en segundo plano de gentle-pi entran por fin en *Tareas*: el editor solo reconocía la herramienta antigua (`background`), no `bash_background`, `monitor` ni `job_stop`.
* **2026-11-08** · El plan dice qué hace el agente («del plan no veo lo que está haciendo»): el paso en curso lleva al lado su acción del momento o «En pausa», y su icono solo gira con un turno en marcha. El agente principal se sigue en el chat, sin ventana aparte («para al agente principal que salga en el chat lo que va haciendo no?»; así lo hacen los editores revisados). Y un trabajo en segundo plano pasa solo a *Terminado*: el aviso de pi llegaba cuando ya nadie escuchaba, porque el editor solo escuchaba durante el turno.
* **2026-11-08** · Lo que pi responde cuando termina un trabajo en segundo plano sale en el chat («Sí, arréglalo»): la respuesta del turno ya está cerrada, así que entra como una entrada nueva de la conversación que dice qué pasó («Terminó el trabajo en segundo plano: Late job»), con los pasos que dio y lo que escribió.
* **2026-11-08** · What's New es una ventana interactiva («no en una paginita si no en un popup», «que sea interactivo»): una página por novedad con su explicación, una demo que se puede tocar (arrastrar tarjetas, ver avanzar un plan, comparar los dos diseños) y un botón que hace lo real; al actualizar solo salen las novedades de esa persona, desde *Ayuda* todas. Se pasa de página a mano («no hagas que sea automatico»). Traducida a los 13 idiomas.
* **2026-11-08** · What's New separa lo Pro de lo gratis («falta lo de las cuentas, pro… hay que recalcar»): dos grupos en la lista, una etiqueta en cada página y dos páginas nuevas, la cuenta con su comparación Free y Pro, y la sincronización que eliges por partes.
* **2026-11-08** · Lo Pro se comprueba de verdad («revisa que las cosas pro solo se puedan usar en una cuenta pro», «protégelo anti hacks»): el editor pregunta el plan al servidor antes de leer issues y, si la cuenta no es Pro, borra las conexiones; antes se fiaba del plan guardado al iniciar sesión. Sin red aguanta 24 horas. El detalle y lo que aún se podría saltar parcheando el código, en [`docs/CUENTA.md`](docs/CUENTA.md).
* **2026-11-08** · Los tokens de GitHub y Jira pasan al servidor («protégelo anti hacks», «Sí, en el servidor»): el editor ya no guarda ninguno, el servidor los guarda cifrados y hace cada llamada, comprobando el plan cada vez y solo las llamadas que usan los paneles. Sustituye a la comprobación del plan desde el editor del punto anterior. Falta decirlo en la política de privacidad (ADR-042, adenda 11; [`docs/CUENTA.md`](docs/CUENTA.md)).
* **2026-11-08** · Release 2.0.0 en los tres canales («Saca la release 2.0 en todos los canales pirmero exp luego beta y luego stable») e IVA del 21 % incluido en los 10 € («El iva es 21%»): reúne las incidencias de GitHub y Jira, la ventana Account, *What's New* interactivo, el plan del agente en *Status*, el nuevo *Acerca de* y la compra de Pro.
* **2026-11-08** · Desistir se hace con un botón («Sí, hazlo»): durante 14 días la cuenta enseña *Desistir del contrato aquí*, que dice cuánto se devuelve, pide confirmar, devuelve la parte y cancela. Los términos ya están en castellano, con el formulario modelo; falta el teléfono de contacto y activar los recibos de Stripe.
* **2026-11-08** · Pro se puede comprar de verdad («saca el tema de que puedan hacer la versión pro y revisa todo para ello del pago»; «10 € al mes»): el editor se entera de la compra al volver a su ventana, no se puede pagar dos veces, hay que pedir expresamente que Pro empiece ya (desistimiento), un pago fallido no quita Pro mientras Stripe reintenta y la cuenta dice cuándo termina si se cancela. Falta decidir el IVA y hacer una compra real de prueba.
* **2026-11-08** · El *Acerca de* es una ventana nuestra («lo quiero mas chulo e interactivo y bonito. Revisa otros programas»): la mascota mira al cursor, se buscan e instalan actualizaciones ahí mismo, cada dato se copia con un clic, y siete clics en la mascota abren un minijuego de cazar fallos.
* **2026-11-08** · Fuera *Show Release Notes* del menú Ayuda y de la paleta («quita lo de mostrar notas de la versión»): llevaba a la página de releases del repositorio, y *Show What's New* ya cuenta lo que cambió.
* **2026-11-08** · Las incidencias no recargan al cambiar de panel («cuando cambio entre paneles las issues recargan siempre»): al volver sale al momento la última lista, abierta como estaba; si tiene más de un minuto se comprueba por detrás y solo se repinta si cambió algo. *Actualizar* sigue pidiéndola de verdad.
* **2026-11-08** · Fuera el selector de permisos del chat («Sí, quítalo»): *Ask / Allow all* prometía una elección que no existía, porque pi ejecuta sin preguntar. Los MCP conectados en el propio editor siguen preguntando (ADR-040, adenda). La web y los términos ya dicen que el agente actúa sin preguntar.
* **2026-11-09** · Conectar Jira ya no depende del navegador («no conecta jira», «Sí, arréglalo»): Edge no abría el editor al pulsar *Open PiCode*. Ahora el servidor sigue el intento y el editor le pregunta cómo va, como en GitHub. La página de vuelta enseña a qué cuenta se conecta y pide confirmar, para que nadie pueda llevarse el Jira de otra persona con un enlace (ADR-042, adenda 12).
* **2026-11-09** · Release 2.0.1 en experimental («saca release no? para que probar esto»): lleva la conexión con Jira sin depender del navegador y las builds locales que ya no le quitan los enlaces a la copia instalada.
* **2026-11-09** · Las novedades salen también con los arreglos, con una parte «Bugs fixed» («de la 2.0.0 a la 2.0.1 mantenlo y vas añadiendo en una parte bugs arreglados»): las páginas con demo cambian solo al pasar de línea (2.0 a 2.1, con lo que tú me digas que lleva), y la última cifra son arreglos. Además, la ventana ya no sale en blanco cuando la versión no trae páginas propias. Y al actualizar, el editor cierra el motor de memoria que corre desde su carpeta justo antes de instalar («esto no es lo suyo»): se quedaba abierto y el actualizador no podía borrar `resources`. Solo cierra el de su propia carpeta; el de otro programa no se toca.
* **2026-11-10** · pi sube a la 1.5.2 y dos detalles que trae («Revisa la ultima versión de gentle-ai y sube las versiones», «Luego en experimental ponte a esto»): una conversación cuya carpeta ya no existe pregunta al abrirse, *Continue here* o *Copy to this folder* (antes seguía sola en la carpeta abierta y dejaba la vieja en el fichero); y el coste de *Status* suma lo que pi gasta entre turnos para mantener la caché caliente, sin tocar los tokens ni el contexto. Las piezas de Gentle ya estaban en lo último. Borrar agentes propios ya existe en la página *Customizations* (papelera y menú *Delete* en los agentes del perfil y del proyecto), así que no hizo falta código.
* **2026-11-11** · Importar elemento a elemento, desde pi y desde VS Code («que la importación fuera más dinámica y más bonita… importar X plugins que yo quiera… y también de mi VSCode a mi PiCode»): una ventana *Import* propia (asistente, paleta *Import from Pi or VS Code*) con una tarjeta por origen y casillas por paquete, tema, extensión, ajuste, atajo o snippet. Lo que ya tienes en PiCode se queda («lo tuyo gana»); las extensiones de VS Code se instalan desde Open VSX al volver al editor; los logins solo viajan si se marcan a propósito.
* **2026-11-11** · El editor pasa a contar como VS Code 1.146, esta vez con código («Revisa las actualizaciones de VSCODE», «Sí, hazlo», «Esto también»): la API de historial de un fichero que la 1.145 abrió a las extensiones, las excepciones con `!` en los ficheros ocultos y en la búsqueda, la lista de ficheros en la revisión de varios cambios, hasta 5.000 errores marcados por fichero y las ventanas que abre el terminal delante del editor. Sale como la 2.2 con su página en *What's New* para cada una, en el editor y en la web («y sube a la 2.2 con un whats new nuevo con todo esto explicándolo y que sea interactivo»), y la release espera a que el dueño vea la ventana («antes de sacar la release déjame ver cómo sería el whats news»). Detalle: ADR-016, adenda de 2026-11-11.
* **2026-11-12** · El motor de memoria sube a la 3.7.1 y gentle-engram a la 0.7.1 dentro de la 2.2 («dala por buena y para alante»): son arreglos (recupera mejor almacenes antiguos, en Windows dice quién ocupa el puerto, nombres de proyecto con espacios, lo privado no se guarda en los motivos). Se toman aunque gentle-engram 0.7.1 seguía como *candidate* en npm, por decisión del dueño; las sumas de los dos zip de Windows se comprobaron contra el `checksums.txt` de su release (ADR-035).
* **2026-11-12** · Las secciones de *Estado* se ocultan y se pliegan («Me gustaría poder ocultar las cosas de la parte de estado», «y la flechita por sección para reducirlas también como en mcp (menos en entorno)»): cada título lleva su flecha para plegar (todas menos Entorno) y el clic derecho en cualquier título abre la lista de secciones con su marca para ocultarlas o volver a mostrarlas; lo mismo desde el menú de la pestaña *Estado* y la paleta (*Show or Hide Status Sections*). Si se ocultan todas, la columna lo dice con un botón *Mostrar*. La elección se guarda con el perfil y vale para la columna y la pestaña; la vista *Issues* del diseño Editor siempre enseña sus dos paneles y solo se pliegan.
* **2026-11-12** · *Contexto* en Estado dice a dónde va el contexto, como Claude Code («podemos tener algo así en estado?», «hazlo»): el porcentaje usado sobre la ventana del modelo, una barra con un color por parte y una fila por parte (mensajes, instrucciones del proyecto, de pi, skills, herramientas de pi y MCP, otras), lo reservado para compactar, el espacio que queda y el botón *Compactar sesión*. pi solo da el total: el reparto lo calcula el editor con la misma regla de pi (cuatro letras un token) y lleva «~»; los mensajes son lo que dejan las demás partes, así que las filas suman el total. Plegada, solo el porcentaje y la barra. Sin las herramientas *deferred* de Claude Code, que pi no tiene.
* **2026-11-12** · Las actualizaciones vuelven a instalarse al reiniciar («le doy a actualizar… reinicia pero no hace nada», «Yes, fix it»): la versión nueva se descargaba e instalaba aparte, pero el cambio final se saltaba siempre porque el ayudante de mensajes entre chats (pi-intercom) seguía unos segundos vivo dentro del perfil y Windows no dejaba apartar esa carpeta. Ahora el editor cierra ese ayudante justo antes de actualizar, y el instalador espera hasta un minuto a que la carpeta quede libre en vez de rendirse al primer intento.
* **2026-11-12** · En *Contexto* queda solo el botón *Compactar sesión* («lo de resume la conversa... ¿que hace? por que no hace nada», «Si claro»): la frase de al lado repetía lo que hace el botón, salía cortada y parecía pulsable. Pasa a ser el texto que sale al pasar el ratón por el botón.
* **2026-11-12** · *Contexto* también en el diseño Editor («Añade lo de contexto aquí en la vista editor», «sería bueno que ambas se viesen igual no?»): es una vista más del panel de PiCode, la primera, junto a *Tareas* y *Memoria*, y se dibuja con el mismo código que la sección de *Estado*, así que las dos se ven igual. Sin chat todavía, lo dice con «Empieza un chat para ver su contexto».
* **2026-11-13** · Los proyectos del área de trabajo salen en la columna de sesiones de *Agent* («como en la vista editor podemos tener un "área de trabajo" aquí también aparezcan los proyectos… y añadirlos y que sea todo más intuitivo y moderno»): encima de *Conversaciones*, una sección *Proyectos* plegable con cada carpeta, un **+** para añadir (o soltar carpetas encima), y al pasar el ratón abrir un terminal o quitarla; con clic derecho, mostrar en el explorador o copiar la ruta. Las conversaciones siguen siendo las de toda el área: pi no las guarda por carpeta. Sale en la 2.2.6 con su página en *What's New*.
* **2026-11-13** · Los proyectos se personalizan («me gustaría personalizar los proyectos ahí»): doble clic, F2 o clic derecho → *Personalizar…* abre una ventanita con el nombre que se ve, un color (la fila lleva su franja) y un icono; con clic derecho también se suben o bajan, y el primero es donde arranca el chat. Solo cambia cómo se ve en la columna: la carpeta y el área de trabajo no se tocan.
* **2026-11-13** · El robot del botón de diseño parpadea al cambiar entre *Agent* y *Editor* («dale animación de un parpadeo de ojos al icono cuando vaya a cambiar entre layers»).
* **2026-11-13** · La tarjeta de un proveedor conectado se lee entera («mejora el diseño del botón una vez conectado»): arriba el logo y el nombre completo, abajo el estado y botones con texto (*Iniciar sesión de nuevo*, *Cerrar sesión*…), con un toque verde.
* **2026-11-13** · *Estado* de *Ajustes del chat* más moderno («no me gusta es muy simplona solo con iconos y todo en rows… Quiero algo más moderno»): arriba las cifras clave en recuadros (versión de pi, actualizaciones, modelo, contexto con un anillo, coste y rama con sus cambios) y debajo tarjetas en dos columnas, cada una con su color; los proveedores salen como fichas con su logo y lo que ya está arriba no se repite abajo.
* **2026-11-13** · El consumo de la suscripción, en el chat («a la derecha del thinking… un icono que se va llenando dependiendo del time medido que te queda en las suscripciones»): un anillo junto al nivel de razonamiento que se llena con lo gastado del plan del modelo en uso (ChatGPT, Claude o NaN), en su ventana más apretada; naranja al 80 % y rojo al 95 %. Al pasar el ratón enseña cada límite con su barra, cuándo se restablece y el porcentaje; al pulsarlo abre *Límites de uso*. Sin plan con límites, no sale.
* **2026-11-14** · Suben las piezas de Gentle AI («upgradea tu también»): gentle-pi 4.8.0, gentle-engram 0.8.0 y el motor de engram 3.7.2 (sumas comprobadas contra el `checksums.txt` de su release). El motor solo cambia su instalador, sin migrar el almacén. La extensión nueva de gentle-pi, el canal de control para Gentle Desktop, se deja fuera: en PiCode se encendería y mandaría datos que el editor ya lee de otra forma, más un comando `/gentle:desktop` que nadie debe escribir (ADR-035).
* **2026-11-15** · pi usa el navegador integrado («crea una rama a parte de trabajo para esto y ponte a ello», sobre las herramientas de navegador de VS Code para agentes): el chat le pasa a pi las herramientas del navegador del editor (abrir una página, leerla, hacer clic, escribir, sacar capturas, responder diálogos, ejecutar Playwright) y las capturas le llegan como imagen. Se encienden y apagan con el ajuste del propio editor (`workbench.browser.enableChatTools`), no con el de MCP. El sandbox de comandos de VS Code no cubre a pi: queda pendiente.
* **2026-11-15** · pi revisa la web por su cuenta («como hago para que esto sea algo intuitivo», «si», «weno picode en este caso»): PiCode lleva sus propias skills para pi (`extensions/picode/skills/`) y la primera, *web-preview*, le enseña cuándo mirar la página (tras tocar algo que pinta el navegador, o si le pides verla o depurarla) y cómo: arrancar el proyecto en segundo plano, abrir la página, leerla o capturarla, probar lo cambiado y corregir antes de decir que está hecho.
* **2026-11-15** · Release 2.2.8 en los tres canales («sacalo en una nueva release todo esto en los 3 canales»), con su página en *What's New* (pi revisa tus páginas por su cuenta) en el editor y en la web, y el README y la wiki al día («cambia lo necesario… en la doc de la wiki de github», «y en el readme y en la web de la app»).
* **2026-11-15** · Alarmas en *Límites de uso* («que me avise si paso del 50%», «como alarmas de un móvil pero tantas como yo quiera»): cada modelo lleva sus alarmas al pie de su tarjeta («dale un mejor diseño y que sea por modelos»), tantas como quieras, cada una con su porcentaje, su interruptor y su papelera, y una marca en las barras donde saltará; sin alarmas, 50 %, 75 % y 90 % se ponen con un clic. Cuando cualquier ventana del modelo llega a ese porcentaje avisa una vez, dentro del editor y, si PiCode está en segundo plano, también con una notificación del sistema; vuelve a estar lista cuando la ventana baja o se restablece. Solo se leen los planes en segundo plano mientras haya alguna alarma encendida (cada minuto).
* **2026-11-16** · Cada sesión enseña su rama y se puede trabajar en varias ramas a la vez («en la vista agéntica me gustaría ver en las sesiones… si se han creado ramas», «quiero poder usar una sesión en una rama y otro en otra rama», «A la vez»): la fila de cada conversación lleva su rama cuando no es la principal, y al pasar el ratón salen las ramas por las que pasó y, con GitHub conectado (Pro), sus PRs. *Session on a branch* abre un chat que trabaja en su propia copia del proyecto en esa rama, y dos chats responden a la vez sin mezclar preguntas ni cambios. Detalle: ADR-043.

* **2026-11-16** · Las sesiones en su propia copia, como en otros editores («Dale una pensada… piensa como lo hacen otros editores», «dale»):
  * Bajo *Nueva sesión* hay un interruptor *En una copia aparte*. La rama se nombra sola con el primer mensaje, y la sesión sale en la lista desde el principio.
  * El clic derecho en la sesión permite renombrarla, revisar sus cambios, crear el PR, fusionarla en la rama principal o abrir la copia en otra ventana. Archivarla ofrece quitar la copia.
  * La rama y sus cambios se ven en la barra del chat, y *Entorno* sigue a la sesión que tienes delante.
  * Detalle: ADR-043, adenda 1.
* **2026-11-16** · La copia se elige como en Codex y Claude («No entiendo lo de "en una copia aparte"», «revisa eso como lo hace codex o otros programas»): fuera el interruptor de la columna; debajo del chat nuevo hay una casilla *Worktree*, y al enviar el primer mensaje la sesión pasa a trabajar en su propio worktree, con su rama. Detalle: ADR-043, adenda 2.
* **2026-11-17** · Lo que faltaba de la 2.3.0 («falta más, mira el plan»): una sesión con worktree enseña sus +/- en la lista; *Tasks* dice qué chats están respondiendo cuando hay varios a la vez; entra el setup nuevo de cinco pasos; y *What's New* tiene sus tres páginas, en el editor y en la web. Detalle: ADR-043, adenda 3.
* **2026-11-17** · Arreglos de la prueba de la build («no hace falta importar la memoria», «si tenemos intercom ya instalado para que importarlo de nuevo», «pon el nombre y el icono que salga en la tienda», «agregalo pls como confianza automaticamente», «esto debería hacerlo todo el login directamente», «tarda mucho el estado»):
  * La raya entre los pasos del setup une cada número con el siguiente.
  * *Importar* ya no ofrece la memoria (todos los pi comparten engram) ni lo que PiCode ya tiene: los paquetes que trae de serie y los que ya están en su perfil, igual que proveedores, MCP y skills.
  * Las extensiones de VS Code y VSCodium salen con su nombre e icono de tienda, leídos de la propia extensión. Los ajustes salen con el nombre de la página de Ajustes y solo los que PiCode entiende: los del editor, los de un lenguaje y los de una extensión que se puede traer; si dependen de una extensión, la fila lo dice.
  * Iniciar sesión en Atlassian ya no pide confirmar el sitio, y conectar Jira pide de una vez todos los permisos que usan los paneles: el tablero ya no vuelve a pedir *Permitir*. Una conexión hecha antes de esto necesita reconectar una vez.
  * *Estado* en *Personalización* lee a la vez git, la versión de pi y el consumo del plan, y no espera más de un momento a este último.
* **2026-11-17** · PiCode no arrancaba en su propio repositorio («esto sigue muy lento», «no te rayes, revísalo bien»): no era lentitud. La build portable vive dentro del repositorio, y al abrir esa carpeta sin confianza el editor trataba todas sus extensiones de serie (PiCode incluido) como «extensiones de la carpeta» y las apagaba. Ahora las extensiones que vienen con la app nunca cuentan como de la carpeta. Además, *Estado* abre con la última lectura y el registro de PiCode apunta el arranque y lo que vaya lento.
* **2026-11-17** · Release 2.3.0 en los tres canales («sube todo los cambios y saca la 2.3.0 en todos los canales»): sesiones con su rama y su worktree, varios chats a la vez con su fila en *Tasks*, el setup de cinco pasos, *Importar* más limpio, y los arreglos de la prueba de la build (PiCode no arrancaba en su propio repositorio, Atlassian sin avisos). Primero experimental, luego beta y stable con el texto de *What changed* reunido desde la 2.2.8 (incluye las alertas de consumo de la 2.2.9). Quedaron fuera de git dos carpetas sin subir: `marketing/` (borradores del lanzamiento y mensajes a terceros, en un repositorio público) y `HANDOFF-2.3.0.md` (nota temporal).
* **2026-11-18** · Release 2.3.1 en los tres canales («saca release en los 3 canales»): *Actualizar todo* enseña un indicador de carga en vez de hacer girar su nube, y la memoria se reinicia una sola vez al actualizar; las alertas de *Límites de uso* van por ventana (5 horas, semana, facturación…), con una campana en cada una en lugar del bloque repetido en cada tarjeta («se ve muy duplicado y raro… también hay límites por hora, diarios, semanal, por facturación»), y las que había se copian a cada ventana de su modelo; y en *What's New* solo gira el indicador de carga, no el icono del paso elegido («los iconos del whats news se giran»).
* **2026-11-19** · Release 2.3.2 en experimental («Revisa por que picode… me ha crasheado», «Sí, arréglalo», «para la 2.3.2», «Sí, sácala»): el chat ya no se congela cuando pi pregunta algo. Una pregunta o una confirmación que llegaba mientras pi respondía dejaba la ventana colgada antes de enseñarla, porque el estado «esperando tu respuesta» se volvía a escribir a sí mismo sin fin; ahora solo se escribe cuando cambia de verdad.
* **2026-11-19** · Perfiles de agentes («gentle-ai tiene perfiles ahora, ¿se podrían integrar?», «usar los perfiles de vscode en picode… e incluir ahí los de gentle-ai junto a sus selectores», «Si y crea una rama para esto»): los perfiles de Gentle (qué modelo usa cada agente) se crean, editan y usan desde *Gentle AI* en *Personalización*; el chat lleva un botón con el perfil en uso cuando hay más de uno; y cada perfil del editor puede elegir el suyo en la ventana *Profiles*, que se aplica al cambiar a él. Se aplican a través de Gentle, sin su canal de control de escritorio, y viajan con la nube. Arreglado de paso: fuera del perfil de serie del editor, la cuenta, el idioma y la cola de importación se guardaban en otra carpeta, y las alertas de consumo empezaban de cero (ADR-044, [`docs/AGENT-PROFILES.md`](docs/AGENT-PROFILES.md)).
* **2026-11-19** · gentle-pi sube a la 4.9.0 («Revisa ultimas actualizaciones de los packages», «Sí, súbela»): los chats nuevos arrancan con el modelo del agente principal de su perfil, y trae arreglos en las preguntas con opciones, el modo rápido y la búsqueda de skills. Sus tres extensiones nuevas (el canal de Gentle Shell Desktop, el estado para Herdr y *Gentle Tower*, una vista de las sesiones en el navegador) se dejan fuera: sirven a programas fuera del editor, que ya enseña lo mismo. gentle-engram, pi-intercom, pi y el motor de engram ya estaban en lo último (ADR-035).
* **2026-11-19** · El botón del robot pasa a ser un interruptor *Agent / Editor* («quiero un switch algo así para cambiar entre Agent y Editor», «Sí, guárdalo»): arriba a la derecha, dos botones juntos en una sola píldora, el robot para *Agent* y `</>` para *Editor*, con el que está en uso iluminado. Así se ve qué diseño hay y a dónde lleva el otro clic. El robot sigue parpadeando al cambiar, y el asistente de primer arranque ya habla del interruptor.
* **2026-11-20** · La sincronización se maneja solo desde *Cuenta › Sincronización en la nube* («esto es la sync que tiene el propio vscode en mi picode, me gustaría que no saliese y saliese esa parte de cuenta > sincronizacion en la nube y ahí se vea bien como está todo sincronziado»): el menú del engranaje dice *Sincronización en la nube…* y lleva a esa página, igual que la paleta y los avisos; la ventana de VS Code ya no sale. La página enseña arriba el estado con su acción, una ficha por cada parte con su interruptor y si ya está en la nube (ahora también perfiles del editor, tareas y MCP del editor, que viajaban sin verse), los equipos de la cuenta y las copias anteriores.
* **2026-11-20** · La sincronización de los agentes va por partes y sin claves («La parte de sync de pi no lo nombres. Y en la parte de Agente desglosa que sincronizar (agentes, subagentes, skills, perfiles, mcp's) y revisa si se puede añadir algo más. por ejemplo modelos, proveedores, etc.»): cada parte tiene su fila e interruptor (agentes, subagentes, skills, perfiles de agentes, servidores MCP, modelos y proveedores, ajustes de los agentes y notas de memoria) y la pantalla ya no nombra a pi. Los servidores MCP entran en la nube; las claves escritas en ellos y en los proveedores se quedan en cada equipo, porque se encontró una clave de proveedor que ya viajaba entera. Los equipos con una versión anterior paran su sync y piden actualizar en vez de perder sus claves (ADR-041, adenda 1).
* **2026-11-20** · Release 2.4.0 en los tres canales («sube todo a una neuva release en todos los canales»): perfiles de agentes (un modelo para cada agente, con respaldos, el botón del chat y la fila de *Profiles*), el interruptor *Agent / Editor*, gentle-pi 4.9.0 y la sincronización en la nube por partes y sin claves, desde *Cuenta*. *What's New* trae sus tres páginas, en el editor y en la web.
* **2026-11-20** · Telemetría revisada y elegible en la 2.4.1 («para la 2.4.1 revisa la telemetría y que mejoras me ofreces», «revisa en la instalación como añadirlo si no está para que puedan o no ayudar a mejorar el software»): lo único que sale es el recuento anónimo de cada búsqueda de actualizaciones, y ahora tiene su interruptor *Ayuda a mejorar PiCode*, encendido de serie, en el último paso del asistente, en Ajustes y en *Cuenta › Privacidad*; quien actualiza sin pasar por el asistente lo ve en un aviso una vez. Apagado, el servidor no cuenta nada. El colector de Microsoft que quedaba en el código apunta a ninguna parte. Falta la política de privacidad de la web (ADR-045).
* **2026-11-20** · La privacidad tiene su propia página en Cuenta («la telemetría ahí no, ponla en cuenta pero en otro lado. Y añade más config y mejor diseño»): *Privacidad* reúne el interruptor *Ayuda a mejorar PiCode* con lo que se envía y lo que nunca se envía, cada cuánto busca PiCode actualizaciones y si busca versiones nuevas de las extensiones. *Resumen* vuelve a ser solo la cuenta. Y el interruptor *Agent / Editor* se ve como un interruptor («Mejora el diseño del switch que se vea bien que es un switch»): un carril redondo y la opción en uso como una bola de color.
* **2026-11-20** · El aviso que pi envía al instalarse o actualizarse va con *Ayuda a mejorar PiCode* («Unirlo al interruptor»): apagado, pi tampoco lo envía. Al revisarlo se quitó de *Privacidad* la sección «Siempre apagado» («por qué añades eso?, es necesario?»), que no permitía hacer nada y decía, sin ser cierto, que el agente no enviaba nada (ADR-045).
* **2026-11-20** · Los ajustes son una sola ventana, como en Claude Code («Se vean así como aquí en claude code», «unificar todo en la nueva ventana de settings y con "Categorías" llevar desde el botón… a esas opciones»): *Settings* agrupa *Preferences*, *Account* y *Agent* con buscador, cada botón del editor abre su categoría y Ctrl+, abre *General*. Las ventanas *Account* y *Chat Settings* desaparecen; *Pro features* pasa a *Account › Overview*, las actualizaciones a *Updates*, y *Tools* enseña por fin las herramientas de pi (ADR-046).
* **2026-11-20** · pi sube a la 1.6.0 («revisa pi 1.6 también y añade lo necesario», «revisalo todo, añade todo y siempre moderno y ayudando a que funcione todo con picode»): lo que pi encuentra mal al preparar un chat (una extensión que no carga, el modelo que una conversación guardada no pudo recuperar, un patrón de modelos que no encuentra nada) sale una vez en el chat como aviso, en lugar de perderse en el registro; el selector de razonamiento apaga los niveles que el modelo no admite (GPT-6.2 no admite *off* ni *minimal*) y lo dice; y las instalaciones de paquetes de pi ya no pueden quedarse esperando una contraseña. Trae GPT-6.2 Sol como modelo de serie de OpenAI y Codex, la actualización de seguridad de undici y más reintentos cuando se corta la conexión. Y en *Settings*: la píldora de los selectores ya no sale descolocada ni vacía, el interruptor *Agent / Editor* de arriba ya no tiene un corte en medio, *Tools* vuelve a salir y la página del agente se llama *Status* para no repetir «Resumen».
* **2026-11-21** · Para la próxima release: los textos de *Settings* se leen como en otras apps («Esos textos no me gustan… Siempre piensa en el usuario y como están los textos en otros programas»: *Auto save · After delay*, *Reasoning effort · Default*, *Include editor context*); una galería de temas en *Settings › Themes* en lugar de la lista de VS Code («quiero una galería de temas bien diseñado no el listado de vscode feo»), con cada tema como una ventanita en sus colores, vista previa al pasar el ratón e instalación desde Open VSX en un clic; y el panel de PiCode del diseño *Editor* es ahora la misma columna *Status* del diseño *Agent* («Dale un mejor diseño también a la parte del editor de picode, quiero que ahora salga como en la de agente»).
* **2026-11-21** · Release 2.4.3 en los tres canales («Sí, sácala», «luego sacalo en los otros canales»): la galería de temas, los textos de *Settings* como en otras apps y el panel *Status* en el diseño *Editor*; beta y stable llegan desde la 2.4.1 con todo lo de la 2.4.2 (ventana *Settings*, pi 1.6). Al sacarla, npm publicó a medias una dependencia de pi y el build ahora reintenta con lo publicado hasta una hora antes. La copia instalada del dueño queda en la 2.4.3-experimental («actualízame… la versión de picode que tenemos instalada en C»).
* **2026-11-21** · Textos cálidos y Ajustes más completos («quiero que siempre que añadas téxtos sean cálidos para el usuario», «esto de "nunca va al recuento" es lo que te digo»): el aviso de uso, *Privacidad* y *What's New* se reescriben en un tono cercano, y sus traducciones dejan de ser literales. En *Settings*: *System* se bloquea si el equipo no tiene pi propio («debería estar bloqueada si no hay un pi externo en el pc»); *Comprobar memoria* responde en la misma página («dale un toque mejor que abrir una página ahi sola»); *Automático* actualiza todo solo, PiCode, pi, paquetes y extensiones, sin abrir consolas y sin cortar un chat que esté respondiendo («que sean para todo… sin abrir una ventanita cmd»); más opciones de accesibilidad («Añade mas opciones de accesibilidad»); la lista de atajos en *Teclado* («que salga la lista de atajos»); y los perfiles de agentes de Gentle pasan a *Agentes*, como su primera pestaña junto a *Tus agentes* («Perfiles de agentes de gentle-ai ponlos en Agentes, mezcla ambas ventanas»).
* **2026-11-21** · Release 2.4.4 en los tres canales («Sí, sácala», «Sí, pásala»): los textos cálidos, *Automático* que actualiza todo sin consolas, la comprobación de memoria en su página, más accesibilidad, la lista de atajos y los perfiles de agentes en *Agentes*. Sus novedades salen en *What's New* como mejoras de la línea 2.4.
* **2026-11-21** · pi arranca antes y la actualización ya no se atasca («Revisa también por que tarda tanto pi en arrancar o empezar», «me ha llegado este error», «Sí, arréglalo»): al abrir una ventana, pi se preparaba hasta tres veces (lista de modelos, menú `/` y primer mensaje) y el editor se congelaba 20–30 s; ahora la lista de modelos y el menú `/` salen de lo guardado y leen los servicios del chat cuando existe, y la versión del motor de memoria se pregunta sin bloquear. Y la actualización que se instala al cerrar PiCode cierra antes el motor de memoria de su carpeta («Acceso denegado» en `resources`). Además, el conector ya guarda la opción de Gentle de dejar trabajos en segundo plano (la página *Gentle AI* de Settings queda pendiente). Release 2.4.5 en experimental, sin pruebas ni build local («no hagas pruebas, midas y build, directamente cuando termines saca release»).
* **2026-11-21** · Gentle AI tiene su página en *Settings* («Revisa de esto que podemos añadir para configurar gentle a parte en las settings», «Sí, sigue»): *How it talks* y *Permissions for new chats* pasan de *Agents* a *Agent › Gentle AI*, junto a un interruptor nuevo, *Background work*, que deja a los agentes seguir con trabajos largos mientras se chatea (salen en *Tasks*). Del resto de comandos de Gentle no se trae nada: *review-mode* necesita un programa que PiCode no instala, la telemetría ya va con *Ayuda a mejorar PiCode* y el doble Esc es del terminal de pi.
* **2026-11-21** · Release 2.4.6 en experimental («Y saca release»): la página *Gentle AI* de *Settings* y las tarjetas de los trabajos en segundo plano, que volvían a salir como texto con los códigos de color del terminal («y mira esto»): gentle-pi 4.8 avisa del final con otro tipo de mensaje (`gentle-jobs.notice`) y el editor solo reconocía el antiguo; ahora reconoce los dos y quita esos códigos de cualquier aviso.
* **2026-11-21** · Lo que Gentle AI instala para pi y faltaba («Revisa gentle-ai y su instalación a ver si el instala otro plugin o algo y falta», «Añade lo necesario»): pi-web-access viene de serie y fijado, así que el explorador de gentle-pi vuelve a buscar y leer en internet (sin claves); Context7, la documentación de librerías, se añade una vez a los MCP del perfil y, si se quita, no vuelve; y dos skills de gentle-ai que gentle-pi no trae (`go-testing` y `systemic-issue-triage`) viajan con el editor. Agentes no faltaba ninguno: gentle-ai no instala agentes en pi, y los `sdd-*` los retiró gentle-pi. pi-btw se queda fuera porque su `/btw` es del terminal (ADR-031, adenda 6).
* **2026-11-21** · Fuera `pi-deepseek-search` («Quita el de deepseek», «Y al updatear que se quite eh»): su búsqueda chocaba con la de pi-web-access, que ya busca con DeepSeek. PiCode lo borra del perfil al arrancar y al actualizarse, e *Import* ya no lo ofrece (ADR-031, adenda 7).
* **2026-11-21** · Release 2.4.6 en beta y stable («Saca la version para beta y estable»): llegan desde la 2.4.4 con todo lo de la 2.4.5 y la 2.4.6 (pi arranca antes, la actualización al cerrar ya no se atasca, la página *Gentle AI* de *Settings* y las tarjetas de los trabajos en segundo plano), con un solo texto de *What changed*.
* **2026-11-21** · Release 2.4.7 en experimental («Saca nueva release»): pi-web-access de serie (el explorador vuelve a buscar en internet), Context7 en los MCP del perfil, las skills `go-testing` y `systemic-issue-triage`, y fuera `pi-deepseek-search` al actualizar. README sin cambios (no nombra paquetes); la wiki y `docs/DISTRIBUTION.md` ya los citan.
* **2026-11-22** · Release 2.4.8 en experimental («pq me dice de iniciar sesión en context 7?», «se»): Context7 funciona sin cuenta, pero la fila de *Status* pedía «Iniciar sesión» porque el editor lo pide a cualquier servidor remoto sin sesión ni clave, y la 2.4.7 lo había escrito con un bloque de acceso que no hacía falta. Ahora se escribe limpio y el editor sabe que ese servidor va sin cuenta (ADR-031, adenda 6).
* **2026-11-22** · Release 2.4.8 en beta y stable («asacala para beta y estable»): llegan desde la 2.4.6 con todo lo de la 2.4.7 y la 2.4.8 (el explorador vuelve a buscar en internet, Context7 sin pedir cuenta, las skills de Go y de triaje de incidencias, y fuera el paquete de búsqueda de DeepSeek), con un solo texto de *What changed*.
* **2026-11-26** · Otras apps pueden arrancar chats de pi («quiero poder pulsar Arrancar en su ficha y que Pi se ponga a trabajar», OmPm): con *Let other apps start chats* encendido, una app del mismo equipo y con tu cuenta abre un proyecto, arranca un chat con un encargo y recibe el identificador de la sesión. Solo tu cuenta en este equipo puede conectarse (medido: la red queda fuera); una tarea nunca llega dos veces a pi, y si no se puede confirmar, se dice y no se reenvía. Detalle: [`docs/ENTRADA-LOCAL.md`](docs/ENTRADA-LOCAL.md) · ADR-047.
* **2026-11-26** · Release 2.4.14 en los tres canales («saca release nueva en todos los canales»): otras apps del equipo pueden arrancar chats de pi, los comandos de pi llevan a su página de *Settings* y pi 1.6.1. Beta y stable llegan desde la 2.4.12 y traen también lo de la 2.4.13 (actividad reciente en *Usage limits*, progreso de los agentes en vivo y la revisión de Gentle en *Settings*), con un solo texto de *What changed*. *What's New* trae dos páginas nuevas, en el editor y en la web; README y wiki al día.
* **2026-11-26** · Toda imagen generada sale con el diseño del chat («Quiero que cualquier generación de imagen sea con el diseño que hicimos», «con cualquiera, no tienes que dejarlo por un proveedor o modelo exactos»): con NaN no salía porque su respuesta lleva texto detrás de la ruta. Ahora vale para cualquier herramienta que haga imágenes: la imagen dentro de la respuesta (también el modo código de pi), un fichero guardado nombrado en el texto o un enlace que se descarga. Las herramientas que solo miran imágenes que ya había (leer un fichero, capturas) no la enseñan (`docs/DISENO.md`).
* **2026-11-26** · Release 2.4.15 en los tres canales («Sí, saca la 2.4.15»): toda imagen generada sale en el chat con su vista previa, sea cual sea la herramienta o el modelo. *What's New* lo cuenta en «Bugs fixed».
* **2026-11-28** · gentle-pi y Gentle AI suben a la 5.1.0 («revisa gentle 5.1»): cada perfil de agentes tiene en *Settings › Agents* el interruptor *Avoid over-engineering* (el Controlled Engineering de Gentle), para que los agentes no construyan más de lo que pide el trabajo. Cambiar el modo de trabajo ya no lo borra, y el programa de revisión que lleva el editor sube a la par (ADR-044).
* **2026-11-28** · pi-intercom sube a la 0.19.0 («Sí, revísalo»): los mensajes entre sesiones confirman que han llegado, pueden ser solo informativos sin interrumpir a la otra sesión y esperan hasta un día a una sesión que se acaba de cerrar. Para el editor no cambia nada; probado con dos sesiones en vivo (ADR-033, adenda 3).
* **2026-11-28** · VS Code 1.147–1.148 y las ideas de Copilot, todo a la vez («revisa actualizaciones de vscode que podamos añadir», «de copilot revisa ideas para nuestro vscode y esas cosas», «haz todo»; diseños modernos: «recuerda que los diseños han de ser modernos, si haces algo que impacte en el front»):
  * El editor declara la 1.148.
  * El equipo no se duerme mientras pi trabaja.
  * Navegador integrado: inicio de sesión en webs que piden usuario y contraseña, agente de usuario propio, sin oscurecer la página y abrir en él cualquier enlace.
  * Botón **+** en las pestañas.
  * Marcar imágenes antes de enviarlas y adjuntar la captura de otra ventana.
  * Enviar más tarde y automatizaciones, que pi también programa.
  * *Needs attention* y *Drafts* en la columna de sesiones.
  * Contraseñas de `git`, `ssh` y `sudo -A` en un cuadro oculto, que nunca llegan a pi.
  * Cifras, barras y tablas dibujadas en las respuestas.
  * Pieza a pieza: [`docs/VSCODE-1148.md`](docs/VSCODE-1148.md).
* **2026-11-29** · Un solo canal, estable («sería posible crear solo un canal (estable) y quitar beta y exp?», «las build locales son para experimentar»): las builds locales pasan a ser *PiCode Dev*, con su propia identidad y sin actualizaciones; la última versión de beta y experimental es un puente que instala estable con un botón, y estable trae lo de la versión vieja la primera vez que arranca. Todos los avisos de actualización viven en `master` (ADR-048, [`docs/UN-CANAL.md`](docs/UN-CANAL.md)).
* **2026-11-29** · Release 3.0.0 («saca la 3.0.0 digamos como nueva release con todo lo que estabamos haciendo», «recuerda borrar ya las ramas experimental y beta»): reúne lo de VS Code 1.148 (vista previa de imágenes con zoom y recorte, marcar imágenes, enviar más tarde y automatizaciones, *Needs attention* y *Drafts*, contraseñas en un cuadro oculto, cifras y tablas en las respuestas, navegador con inicio de sesión, botón **+** en las pestañas, el equipo despierto mientras pi trabaja) y *Avoid over-engineering* de Gentle AI 5.1, con siete páginas nuevas en *What's New*. Sale solo desde `master`. Quien esté en beta o experimental se pasa solo a estable al abrir su versión («quiero que sea automatico»): el puente vive dentro de la release 3.0.0, y en GitHub ya no quedan releases, etiquetas ni ramas de beta y experimental («ya no quiero releases de exp o beta, yo quiero solo estable»). La web, la wiki y los documentos dejan de hablar de canales.
* **2026-11-29** · Release 3.0.1 («Revisa pq se corta la imagen al cambiar de sesión», «al intentar recortar se ve mal», «saca la 3.0.1»): la imagen generada ya no se queda en una tira al volver a una conversación, el recorte ya no deja ver el chat a través de la foto, y quien ya había probado estable se trae todo al pasarse desde beta o experimental (la copia estable vieja queda aparte). Las tres notas salen en *What's New*, en «Bugs fixed».
* **2026-11-30** · Cada ventana tiene su diseño («Si tengo 2 picodes abiertos ¿sería posible que cada picode tenga un layout diferente?», «Sí, hazlo»): con dos PiCode abiertos, uno puede estar en *Agent* y el otro en *Editor*. Antes, cambiar en una cambiaba la otra, porque el diseño y lo que mueve se guardaban para todas. Se recuerda por carpeta; una ventana nueva abre con el último elegido. Y al anclar PiCode en Inicio ya no sale como «Code - OSS»: el nombre de la ficha venía sin cambiar de VS Code (`docs/DISENO.md`).
* **2026-11-30** · Release 3.0.2 («saca release 3.0.x»): cada ventana con su propio diseño y el nombre de PiCode en la ficha de Inicio. Las dos notas salen en *What's New*, en «Bugs fixed».
* **2026-11-30** · Piezas de base al día («Revisa dependencias, plugins, extensiones, etc que tenemos en picode (de base) y a ver si se pueden upgradear»): pi sube a la 1.7.0 (un `models.json` con una errata se avisa en el chat; pi deja de enviar su aviso de instalación, así que *Ayuda a mejorar PiCode* ya solo cubre a PiCode, ADR-045) y el depurador de JavaScript de serie pasa de la 1.117 a la 1.140.1, la que trae VS Code 1.148. Gentle AI, engram, el editor y las dependencias del conector ya estaban en lo último; Electron sigue en la 42.11.15 que marca VS Code.
* **2026-11-30** · Modo plan («que el plan se muestre en un archivo a parte y no en mitad del chat», «y que ese plan se guarde… para poder volver a revisarlo»): el interruptor *Plan* del chat y `/plan` hacen que pi explore sin cambiar nada y presente un plan, que se guarda con la conversación en el perfil de PiCode y se abre como documento aparte junto al chat. *Approve and start* lo pone en marcha; *Open plan*, en el chat o en la sesión, lo vuelve a abrir.
* **2026-11-30** · El plan, ajustado tras probarlo («Cuando acepto el plan no termina y me pregunta revisa», «el plan solo debe aparecer en la sesión que lo ha ejecutado», «la notificación de arriba a la izq también debería no aparecer si ya estoy en esa sesión»): contestar con tus palabras («claro») ya aprueba el plan; la pestaña lleva el título del plan y solo se ve en su sesión; y *Te esperan* ya no avisa de la sesión en la que estás.
* **2026-11-30** · Imágenes con el plan de ChatGPT («por qué me dice esto? si estoy usando el de chatgpt», «vale hazlo»): con un modelo de ChatGPT elegido, el chat puede crear y editar imágenes, cobradas al mismo plan y no a Vercel ni a otro servicio. Es una herramienta propia de PiCode: el paquete revisado cambiaba la velocidad de todas las peticiones y guardaba en `C:\tmp`. Las imágenes se guardan en el perfil, salvo que pidas otra carpeta (ADR-049).
* **2026-11-30** · La build local es PiCode, sin canal («quita eso de dev no tiene sentido pq la gente puede buildearlo y usarlo como portable», «buildearlo poniendo --channel eso ya no es necesario»): `npm run build` saca PiCode portable, el mismo que se publica, y desaparecen *PiCode Dev* y la opción `--channel` (ADR-048, adenda 1).
* **2026-11-30** · Artifacts («todo objeto creado en las sesiones pudieran verse», «tiene su propia página, y sustituye al chat», «Quiero que cada archivo se pueda compartir»): una página con todo lo que pi crea (documentos, páginas, imágenes, PDF), que en *Agent* ocupa el sitio del chat; cada archivo se abre en su visor y, con Pro, se comparte con un enlace público y seguro (ADR-050, [`docs/ARTEFACTOS.md`](docs/ARTEFACTOS.md)).
* **2026-11-30** · Release 3.1.0 («vale sube todos los cambios y saca release»): modo plan, imágenes con el plan de ChatGPT, la página *Artifacts* con enlaces para compartir (Pro) y la build local sin canal. *What's New* trae cuatro páginas nuevas, en el editor y en la web.
* **2026-12-01** · Compartir más cuidado, en PiCode y en la web («MEjora la parte web de sharing», «revisa bien el diseño, la interfaz, todo como debería ser», «no solo la web si no la interfaz en picode»): cada tarjeta de *Artifacts* lleva un botón de enlace para compartir o copiar el enlace, enseña *Creating link…* mientras sube y avisa cuando está listo y copiado. La página del enlace pone *Download* delante, abre las imágenes a pantalla completa, lee el Markdown con formato y enseña el nombre y la imagen al pegar el enlace en un chat. Y la barra de arriba del visor de imágenes ya no se mete bajo los botones de la ventana («las imágenes arriba a la derecha se topan con los botones de la ventana»).
* **2026-12-01** · Release 3.1.1 («cuando termines saca release con los cambios»): compartir de un clic y la página del enlace renovada, y el visor de imágenes sin chocar con los botones de la ventana. Las dos notas salen en *What's New*, en «Bugs fixed».
* **2026-12-01** · Las pestañas de la derecha vuelven en *Agent* («Cuando le doy a config > extensiones… no veo ahora los botones arriba en la parte derecha»): desde la 3.0.2, que guarda el diseño por ventana, la fila de pestañas de la barra derecha se montaba antes de que la barra existiera y se quedaba fuera de la pantalla, aunque la barra creía tenerla. Ahora se monta cuando la barra ya está creada. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · Fuera el aviso «Session transport startup failed» del chat («me ha tardado mucho en iniciar la sesión y mira lo que me salta»): lo da gentle-pi cuando la carpeta donde sus sesiones se encuentran (`gentle-agents/transport`, en el perfil de pi) no es privada. El paso de beta o experimental a estable (3.0.0) la copió con los permisos heredados, y gentle-pi nunca la repara. PiCode la quita una vez al arrancar para que gentle-pi la cree bien, y la copia del perfil ya no la trae. La sincronización en la nube no la sube. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · La lista de *Paquetes* ocupa su alto y sin gris («la lista de packages se ve muy pequeña, pls revisalo que siempre tenga el alto bien y ese gris es feo»): la lista se medía una vez y, si su hueco cambiaba después, se quedaba en unas pocas filas; ahora sigue a su contenedor. Las filas pierden el fondo gris, la cabecera es una línea, cada paquete sin imagen lleva su inicial sobre un color propio y el estado va en color (verde, cargado; ámbar, no cargado). Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · Las conversaciones antiguas siguen donde estaban («Le dije lo de "vuelve a revisar de nuevo" en esta sesión antigua, el tema es que me ha creado una nueva»): al escribir en una conversación abierta desde *Sesiones*, el editor mandaba el mensaje al chat de las conversaciones nuevas, que no sabía qué registro tenía esa fila y empezaba otro. Ahora la lista le dice al chat qué registro escribe esa conversación, y el mensaje se añade a ella. La fila «vuelve a revisar de nuevo» que ya se creó se queda como está. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · El aviso de caché ya no salta en falso («por que este error», «no hice nada, pero podrías revisar el pq hizo eso?»): la conversación «revisa las dependencias» era de hace un mes con DeepSeek y se retomó con GPT, y el aviso comparaba la caché de un proveedor con la de otro, que nunca se comparten. Ahora empieza de cero al cambiar de modelo y no avisa por el pequeño resto que deja cada petición (menos de 4.096 tokens o del 5 %). Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · La tarjeta de archivos modificados, rediseñada («arregla el diseño de "1 archivo modificado", mejoralo, dale mejor diseño»): un panel suave con las líneas añadidas y quitadas en la cabecera, cada archivo con sus cifras (también los nuevos, que antes no las tenían) y *Deshacer estos cambios* como botón discreto debajo, no azul. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · Atlassian («y mira lo de atlassian»): la lista MCP de *Estado* enseñaba dos veces los servidores con guiones (Atlassian Rovo, Sequential Thinking, Supabase), una por el fichero y otra por las herramientas de la sesión, que escriben el nombre con guiones bajos; ahora se reconocen como el mismo. Y Atlassian pasa su servidor a la v2 (`https://mcp.atlassian.com/v2/mcp`); el 1 de marzo de 2027 la v1 cambia sola. En el perfil del dueño ya apunta a la v2 y pide iniciar sesión una vez. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · *Artefactos* enseña lo que pi hace para ti («es correcto que se vean los .md creados?», «Sí, ocúltalos»): los `.md` sí son artefactos, pero el que salía era la lista de tareas que pi escribe en `odd/tasks` para organizarse. Lo que pi escribe en `odd/`, `openspec/` o una carpeta oculta (`.atl`, `.pi`…) dentro de la carpeta de la sesión ya no sale como tarjeta. Va en *What's New*, en «Bugs fixed».
* **2026-12-01** · Bienestar en *Settings* («Me gustaría algo de esto», sobre la página *Bienestar* de Claude): *Wellbeing* en *Preferences* con recordatorios de descanso que se pueden posponer, horas de silencio por días que recuerdan sin bloquear y *Your report*, que repasa conversaciones, tiempo con pi, modelos, proyectos y horas, calculado en el equipo desde las conversaciones del perfil (ADR-051, [`docs/BIENESTAR.md`](docs/BIENESTAR.md)). Su página en *What's New*, traducida a los 13 idiomas.
* **2026-12-01** · Sesión nueva para lo que no tiene que ver («mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'»): si a mitad de un chat pides otra cosa, pi pregunta con una tarjeta, *New session* o *Do it here*. *New session* abre un chat nuevo con el breve de pi, ya enviado, y el de antes enlaza a él; el primer mensaje, las continuaciones y las correcciones nunca preguntan. Se apaga en *Settings › Chat and agent* (ADR-052, [`docs/SESION-NUEVA.md`](docs/SESION-NUEVA.md)). Su página en *What's New* es de la 3.1.6.
* **2026-12-01** · Release 3.1.6 («no saca una release 3.1»): *Bienestar*, la oferta de sesión nueva y *Artefactos* sin las notas de trabajo de pi salen en la línea 3.1, no como 3.2.0; sus dos páginas de *What's New* cuentan como de la 3.1.6.
* **2026-12-01** · Los agentes y los trabajos se ven mejor en el chat («Habría también que revisar cuando lanza un nuevo agente o tarea que se vea mejor», «quiero un buen diseño para que el usuario pueda verlo bien», «ok perfecto dale»): una tarjeta por respuesta con sus agentes, lo que hace cada uno en palabras y su tiempo; lo que pi hace solo sale como una línea centrada y no como un mensaje tuyo, con el trabajo que lo provocó en una línea y sus pasos plegados y dichos en palabras; la lista de sesiones marca la conversación ocupada. Y la caja del chat ya no pierde las esquinas redondeadas al trabajar («Mira los bordes cuadrados»). Detalle: [`docs/DISENO.md`](docs/DISENO.md).
* **2026-12-02** · Release 3.1.7 («no, saca release 3.1.x»): la tarjeta de agentes en el chat, lo que pi hace solo como una línea centrada, las sesiones ocupadas marcadas y la caja del chat con sus esquinas redondeadas. Las cuatro notas salen en *What's New*, en «Bugs fixed». Pendiente aparte: el arranque lento de las sesiones (medido: ~16 s el primer chat, 6 s de ellos por pi-web-access).
* **2026-12-02** · Skeletons mientras carga («quiero que mientras picode carga ciertas partes… salga un skeleton, tienes que mejorar la experiencia del usuario mientras cargan cosas»): lo que espera a pi, engram, git o la nube enseña la forma de lo que llega y no una zona en blanco ni un «Nada en marcha» falso. Una pieza común (`picodeSkeleton.ts`), solo si no hay nada guardado, sin salto de altura, con *Reduce motion* respetado y una espera tope de 20 s. Ya está en *Status*, las sesiones, la cuenta, el anillo de consumo, *Artifacts* y *Usage limits*; pendientes el historial al abrir una conversación, el selector de modelo y otras páginas de *Settings* (regla 8 de [`docs/DISENO.md`](docs/DISENO.md)). El arranque lento en sí se midió: 2–4,6 s de activación y 1–6 s la lectura de memoria; los ~16 s del primer chat no salen en ningún registro. Sale como la 3.1.8, con su nota en *What’s New*, en «Bugs fixed».
* **2026-12-02** · Release 3.1.9 («revisa errores que saltan y demás», «Sí, arréglalo»): quitar la última carpeta de una ventana la dejaba en «Untitled (Workspace)» con el diseño *Agent* a medias (Status a la izquierda, barra de estado de vuelta). Esa transición no recarga la ventana: la configuración se lee de nuevo, se pierden los ajustes del diseño y la rejilla se queda como estaba. Ahora cada ventana vuelve a poner sus ajustes al cambiar de workspace y, si la rejilla sigue descolocada, reaplica el diseño por el camino del interruptor *Agent / Editor*. Lo de arranque que sigue en el registro (tres errores de diseño al escribir los ajustes antes de que existan las columnas) es ruido conocido y no causa este fallo. Su nota va en *What’s New*, en «Bugs fixed».
* **2026-12-03** · Ajustes y primer arranque más pulidos («Mejorar notificaciones si se salta el setup», «en todos los dropdown añadir triangulo», «Permitir subir imagenes para los agentes a parte del icono», «EN proveedores añadir el numero de modelos…», «Autoaceptar el modo restringido siempre. Siempre es de confianza.», «en Configuración también esté una parte para importar como en el setup inicial»):
  * Si falta proveedor o modelo, una tarjeta con su propio diseño encima del cuadro del chat lo dice («no quiero una viso predeterminado quiero algo con mejor diseño») —y que se saltó el asistente, si fue así—, con dos pasos que se marcan solos (`docs/DISENO.md`).
  * Los desplegables de *Providers and models* llevan su flecha; cada proveedor dice cuántos modelos tiene y lleva a *Models* filtrado por él.
  * Los perfiles de agentes pueden llevar una imagen en vez de un icono, también en el botón del chat (`docs/AGENT-PROFILES.md`).
  * Toda carpeta es de confianza: fuera el modo restringido (ADR-039, adenda 1).
  * *Settings › Import*, con lo que se trae de pi y de VS Code y el botón que abre la importación del asistente.
  * *Enviar más tarde* con su icono bien puesto y textos cálidos («el icono de enviar mas tarde está fatal»); la lista de *Paquetes* en tarjetas, con interruptor y textos cálidos («esto debe estar mucho mejor diseñado»); *Gestionar* de Gentle AI ya no sale apagado sin decirlo («no hace nada»); y cambiar entre *Agent* y *Editor* ya no falla («está fallando esa parte»): al pasar a *Agent*, cada ajuste que el diseño escribía hacía creer a la ventana que los había perdido y volvía a escribirlos, en bucle, hasta desbordarse; la barra de la derecha se quedaba rota y el registro se llenaba de errores cada segundo (venía del arreglo de la 3.1.9). Tampoco quedan los dos errores de arranque.
* **2026-12-03** · pi sube a la 1.8.0 con MCP 2.0 («Ha salido nueva versión de pi, la cual implementa MCP 2.0 version de 2026-07-28. Esto es muy importante y esperado», «hazme un plan de mejoras, implementación en picode»):
  * pi habla solo con los servidores MCP de la versión nueva (2026-07-28); en *Settings › MCP servers*, el menú de cada servidor tiene *Use the newest MCP version* para el que lo pida.
  * `mcp.json` lleva su `$schema`, y el editor revisa `mcp.json`, `models.json` y `settings.json` de pi mientras se editan, con los esquemas que trae pi y sin red.
  * Un servidor MCP local escrito en una línea (`npx -y …`) se guarda con sus partes separadas: con pi 1.8 ya no arrancaba en Windows. Se arregla al guardar, al arrancar PiCode y al importar.
  * Lo que pi apunta fuera del chat (`pi.appendUsage()`: subagentes, las imágenes con el plan de ChatGPT) entra en el coste y las estadísticas de la sesión («y esto tambien esta bien… Eso nos vendría bien?»). Los subagentes de gentle-pi lo harán cuando gentle-pi lo use.
  * Las conversaciones retomadas siguen guardando `/new`, `/fork` y `/clone` en su carpeta. Gentle AI ya estaba en lo último. Sus notas salen en *What's New*, en «Bugs fixed».
* **2026-12-03** · El robot del saludo del chat está vivo («Quiero que el picode de bienvenida de sesión sea animado», «y podría saludar?», «mejora el saludo»): aparece de un salto, flota, parpadea, su antena late y saluda con la mano al abrir un chat y al pasarle el ratón, con los ojos en `^ ^`. Quieto con *Reduce motion*; la página *Welcome* no cambia. Su nota va en *What's New*, en «Bugs fixed» (`docs/DISENO.md`).
* **2026-12-03** · Los iconos de *Settings* se animan al pasar el ratón, cada uno con su gesto («Los iconos… cuando haga hover… ¿podrían animarse? pero cada uno con el suyo. Y que sean animaciones razonables»): el corazón late, el ojo parpadea, la sincronización gira, el cursor del terminal parpadea… Y se pueden apagar («me gustaría poder "deshabilitarlas" en alguna opción de las settings, para ahorrar recursos»): *Playful animations*, en *Settings › Accessibility*, deja quietos esos iconos y el robot del saludo. Su nota va en *What's New*, en «Bugs fixed» (`docs/DISENO.md`).
* **2026-12-03** · Animaciones personalizadas, pieza a pieza («los circulitos de las barras», «el de temas que parece que va a pintar», «el de archivos que las páginas pasen», «Animaciones PERSONALIZADAS para cada uno», «Estos también», «y estos», «Estos iconitos también», «los de los mcp no»): los iconos de *Settings*, de la barra de arriba, de las pestañas laterales y de la columna de sesiones, de *Status* y del chat (saludo y barra de escribir) están dibujados por piezas y cada uno hace su propia escena al pasar el ratón (los logos de los MCP no, son marcas); *Animaciones divertidas* los deja quietos (`docs/DISENO.md`).
* **2026-12-04** · pi pide permiso con una tarjeta («Cuando me pida permiso para parar algo o hacer algo quiero que me salga un popup en el chat… y yo pueda aceptar, no aceptar o escribirle algo»): en lugar de terminar su turno con la pregunta escrita, pi enseña una tarjeta con la acción, el motivo, *Allow* y *Don't allow*, y se puede escribir otra respuesta; pi sigue en el mismo turno con lo que digas. Y las frases de una respuesta ya no salen pegadas («mira como te devuelve el texto un poco crudo no?»): cada trozo tras una herramienta empieza párrafo, y pi escribe con forma de chat: resultado primero, listas y negritas («y lo del texto tan crudo y plano?») ([`docs/PERMISOS.md`](docs/PERMISOS.md)).
* **2026-12-04** · Revisión de una prueba de la build («Revisa esto», «Si»): en *Estado*, las incidencias de GitHub y Jira solo salen si están conectadas («Si no esta conectado, que no aparezcan»); el razonamiento de pi se lee en ámbar suave con una raya al lado, distinto de la respuesta («el thinking en un amarillo clarito»); `/gentle:profiles` elegido del menú `/` ya no llega como «/gentle profiles» (el menú de VS Code escribe los comandos con dos puntos separados por un espacio, y ahora el chat los devuelve a su forma); los perfiles de agentes enseñan los agentes de la revisión de código en su grupo, *Code review*, y avisan cuando les falta modelo, porque sin él la revisión no arranca («en los perfiles no me salen los agentes de RDD»); y cada plan de pasos se guarda con su conversación y se abre entero desde *Estado*, *Tareas* u *Open Plan* de la sesión («tener acceso a cada uno de los planes»). Sale como la 3.1.13, con sus notas en *What's New*, en «Bugs fixed».
* **2026-12-04** · *Settings* revisada entera («Revisa bien las settings de picode, revisa que esté todo en su sitio bien y los textos que sean cálidos y entendibles para el usuario»): *Chat and agent* ordenado en grupos con nombres que se entienden; *Status* sin perfil, host ni rutas, solo qué pi responde y *Restart pi*; sin «API key» repetido en cada proveedor, agentes y niveles de razonamiento con nombre legible; *MCP servers* ya no promete que pi pregunta antes de usar una herramienta; cada fila con su explicación, y todo traducido a los 13 idiomas (`docs/AJUSTES.md`, S15).
* **2026-12-04** · En pantalla se dice PiCode, no pi («no hables de pi si no de PiCode pi es solo el agente», «no digas "pi" di "PiCode"»): el editor, el conector, el asistente de primer arranque, *What's New* y la web hablan de PiCode; donde hace falta nombrar el motor, *the built-in agent* o *the agent installed on your computer* (`docs/AJUSTES.md`, S16).
* **2026-12-04** · Sin montón de tarjetas de permiso («mira lo que me acaba de pasar»): gentle-pi pregunta cada vez que el agente mira fuera de la carpeta del chat, y con varios proyectos en el área de trabajo, y varias búsquedas a la vez, salían cinco tarjetas iguales. Ahora PiCode da por buenas las carpetas abiertas en la ventana (toda carpeta es de confianza) y, para las demás, pregunta una sola vez con un texto claro. Sale en la 3.1.14.
* **2026-12-04** · *Super YOLO* en *Settings › Gentle AI* («Ese super-yolo no me aparece en la config», «si»): el cuarto modo de permisos de gentle-pi, que no pregunta nunca salvo por ficheros privados, se elige junto a Normal, Auto y YOLO. Como YOLO, gentle-pi solo lo aplica al agente principal: los subagentes siguen en modo normal. Sale en la 3.1.14.
* **2026-12-04** · Mejorar el mensaje (Enhance) («Sobre lo primero, mola, podríamos integrarlo», «Esto siempre se vería, es normall?; piensa en el usuario»): un ✨ junto a *Send* que solo sale al escribir convierte el borrador en un encargo claro con la conversación, lo que hizo el agente, AGENTS.md, git, los `@ficheros` y engram. Nunca se envía solo, Ctrl+Z lo deshace y se oculta en *Settings › Chat and agent* (Ctrl+Alt+E sigue). Usa el modelo del chat en una petición corta, no en una sesión de pi: medido, ~0,05 céntimos frente a ~9 (ADR-053, [`docs/ENHANCE.md`](docs/ENHANCE.md)). Sale en la 3.1.15, con su página en *What's New*.
* **2026-12-05** · Las interacciones de engram aparecen en el chat, con su 🧠, como en el terminal de pi + engram («quiero que las intereacciones de engram aparezca en el chat»): cada vez que PiCode busca, lee, abre o guarda en la memoria, el chat enseña una fila con el cerebro delante y una frase que se entiende («Searched memory for "…" · 8 results», «Saved "…" to memory»), no el nombre de la herramienta. Respeta *Reduce motion* y está en los 13 idiomas ([`docs/ENGRAM.md`](docs/ENGRAM.md)).
* **2026-12-05** · El ✨ de *Enhance* tiene su propia animación («cambia de las sparks por ese micro dando vueltas, queda feo», «dale una buena animación personal a ese botón»): mientras mejora el mensaje ya no se cambia por el círculo de carga, sino que la ✨ se balancea y centellea en dorado; al pasar el ratón da una vuelta y suelta destellos. Quieta con *Reduce motion*; con *Animaciones divertidas* apagado solo late. Sale en la 3.1.16 junto al 🧠 de la memoria, con sus notas en *What's New*, en «Bugs fixed» ([`docs/ENHANCE.md`](docs/ENHANCE.md)).
* **2026-12-05** · Los perfiles de agentes no saltan arriba («cada vez que modifico algo redibuja la página y se va al principio», «Sí, saca la 3.1.17»): cada cambio volvía a pintar la página entera; ahora guarda dónde estabas y te devuelve ahí. Vale también para *Providers* y *Models*. Sale en la 3.1.17, con su nota en *What's New*, en «Bugs fixed».
* **2026-12-05** · Ctrl+P según el diseño («Revisa estos comandos y si hace falta añadir algo más o si necesitamos quitar algo o cambiar para las vistas de agentes / editor»): la lista del buscador de arriba gana *Ir a la sesión* (o `session `), con las conversaciones agrupadas como en *Search*, en los dos diseños; en *Agent* deja fuera *Iniciar depuración*, *Ejecutar tarea* y *Abrir chat rápido* (el chat ya está en el centro), que siguen a un prefijo o en «?»; en *Editor* el chat rápido se queda porque responde con PiCode. Y lo que escriben los trabajos en segundo plano (`gentle-jobs-*`) ya no entra en «abiertos recientemente». Su nota va en *What's New*, en «Bugs fixed».
* **2026-12-05** · Tus instrucciones («Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?», «Piensa bien como debería estar en ajustes, como debería estar en todos lados», «puede ser fácil de encontrar?»): el `APPEND_SYSTEM.md` de pi pasa a ser *Settings › Agent › Instructions*, con ideas de un clic, contador y las reglas del proyecto en su `AGENTS.md`; las dos se suman. Se llega desde el chat vacío, `/instructions`, la paleta y *Customization*; viaja con la nube, se importa, tiene su fila en *Contexto*, y PiCode ofrece guardar lo que dices «a partir de ahora» con una tarjeta *Save* / *Not now*. Su página en *What's New*, en los 13 idiomas (ADR-054, [`docs/INSTRUCCIONES.md`](docs/INSTRUCCIONES.md)).
* **2026-12-05** · *What's New* marca lo nuevo de cada versión («pon alguna cosa para diferenciar de la anterior release con la nueva el cambio… rellenamos pero al final no se sabe que hay nuevo»): las páginas de la versión en curso salen primero, con la etiqueta *New* en la lista y *New in 3.1.18* en la página, y la ventana abre en ellas; la lista de arreglos separa *New in 3.1.18* de *Earlier in 3.1*. Las de antes de la misma línea siguen ahí, debajo. Sale en la 3.1.18.
* **2026-12-06** · Atlassian y Vercel ya no piden entrar cada vez que se abre PiCode («Revisa por qué el mcp de atlasian y de vercel no para de pedirme cada vez que abro picode instalado», «Sí, arréglalas», «Sí, saca release»): eran dos fallos. Vercel nunca daba llave para renovar la sesión porque PiCode solo la pide si el servidor no lleva cabeceras propias, y una lista de cabeceras vacía contaba como propia; ahora no cuenta, y basta entrar una vez más. Atlassian sí tenía su llave, pero *Status* y *MCP servers* marcaban «Sign in» en cuanto caducaba la sesión de 8 horas, sin ver que pi la renueva al conectarse. Sale en la 3.1.19, con su nota en *What's New*, en «Bugs fixed».
* **2026-12-06** · Cuatro arreglos («No se sale de configuracion con la tecla "ESC"», «Al cambiar entre layouts se pierde la sesion activa», «En modo editor no se abre el panel derecho de sesiones», «revisa la api de NAN pq los usage vienen mal», «publica release»): Esc cierra *Settings* también nada más abrirla (no había nada con el foco dentro); cambiar entre *Agent* y *Editor* ya no abre un chat nuevo (al mover el chat se borraba la conversación recordada); el botón de sesiones de *Editor* siempre abre la lista; y el consumo de NaN se lee en créditos de `/v1/usage`, porque la página antigua estaba congelada desde el 12 de noviembre (ADR-036, adenda 2). Sale en la 3.1.20, con sus notas en *What's New*, en «Bugs fixed».

* **2026-12-06** · Importar ya no quita nada y Esc cierra los ajustes sin clic («al importar los que tenía en el pi externo me lo ha sobrescrito… revisa como debería importarse bien sin quitar lo que ya tenemos», «tengo que hacer click en la propia settings para luego poder usarlo», «quita ese también gris feo», «ok pues saca release»): la importación reemplazaba enteros los inicios de sesión, los modelos y los ajustes del perfil; ahora solo añade lo que falta y lo tuyo se queda (también el modelo por defecto). Tras importar, la lista de modelos se vuelve a leer sola. El inicio de sesión de ChatGPT que borró la importación del dueño no se puede recuperar: hay que entrar de nuevo. Esc cierra *Settings* nada más abrirla y las páginas ya no van sobre un panel gris. Sale en la 3.1.21, con sus notas en *What's New*, en «Bugs fixed».
* **2026-12-06** · La revisión de código, en una sola tarjeta, y los comandos con sus dos puntos («ah si va pero no me gusta esta config, es muy feo no?», «Piensa mejor, algo con mejor experiencia y diseño», «/gentle yolo debería ser /gentle:yolo», «pero para todos los comandos? no?», «Sí, sácala»): *Settings › Gentle AI* deja el interruptor doble y *Gestionar* (que abría un chat con una tarjeta en inglés) por una tarjeta *Code review*: un interruptor para todos los proyectos (también enciende o apaga la opción propia de PiCode), la excepción del proyecto abierto (Gentle solo deja apagarla por proyecto, nunca forzarla) y los cuatro revisores con su modelo, en ámbar si les falta. Lo lee y lo cambia el propio programa de Gentle sobre el perfil de PiCode, así que coincide con `/gentle:rdd`. Y el menú `/` del chat escribe todos los comandos con sus dos puntos (`/gentle:yolo`), no con espacio. Sale en la 3.1.22, con sus notas en *What's New*, en «Bugs fixed».
* **2026-12-07** · Copias anteriores y lista de sincronización («Revisa por que no se ha subido a la nube nada de servidores mcp», «yo los mcps son por pi», «arregla este error al leer las copias de seguridad», «saca release»): abrir una copia en *Cuenta › Sincronización en la nube › Copias anteriores* daba «Cannot read properties of undefined (reading 'map')», porque el servidor da cada copia con su dirección completa y el editor esperaba solo su final; ahora entiende las dos. Fuera las filas *MCP del editor* y *Indicaciones e instrucciones*, que nunca iban a guardar nada (los MCP viajan con *Agentes*), y los iconos de carpeta de esa lista ya no salen rotos. Sale en la 3.1.23, con sus notas en *What's New*, en «Bugs fixed».
* **2026-12-07** · Lo que hizo cada agente se lee mejor («el thinking y la salida salen colapsados y me gustaría que se pudieran ver», «solo merece la pena que esté sin colapsar el thinking, el bash lo puedes colapsar bajo "tool"», «poner el thinking en amarillo clarito como el otro thinking»): en la página de un agente, el razonamiento sale abierto y en el ámbar del chat; cada herramienta se pliega bajo su nombre, con el comando y la salida dentro, la salida sobre verde claro si salió bien y rojo claro si falló. Y comparar una copia de *Agentes* con este equipo mira el perfil de PiCode, no `~/.pi`; los ficheros con claves no se enseñan. Y en esa lista los ficheros ya no llevan un icono de carpeta al lado del suyo («el icono al lado de los .md o json… ese no es el suyo»): la lista reutiliza sus filas, y una que había sido carpeta guardaba el dibujo al pasar a fichero. Sale en la 3.1.24, con sus notas en *What's New*, en «Bugs fixed».
* **2026-12-07** · Los subagentes arrancan en la mitad de tiempo («noto los subagentes muy lentos… hay retraso entre acción y acción», «Sí, hazlo»): medido, el retraso no estaba entre acciones (normales) sino en el arranque, ~17 s, porque cada subagente cargaba todos los paquetes del perfil. Ahora carga solo lo que usan los agentes de Gentle (su base, `codemode`, la memoria y el cambio al modelo del chat; la búsqueda web cuando la piden): de ~8,5 s a ~3,7 s hasta estar listo. Un agente propio que pida herramientas de otro paquete o de un MCP ya no las tendrá (ADR-032, adenda 5).
* **2026-12-08** · Una actualización de Gentle AI ya no puede volver a romper PiCode («que una actualización de Gentle AI no vuelva a romper PiCode»): tras un fallo real (gentle-pi 5.2.x rompía las respuestas con modelos NaN), tres cosas cambian. **El parche:** mientras el gentle-pi instalado tenga el `catch` sin `MODULE_NOT_FOUND`, PiCode lo corrige al arrancar y tras cada actualización de paquetes, de forma idempotente y sin tocar nada más. **Solo versiones probadas:** la app deja de ofrecer lo último de npm para pi, gentle-pi, gentle-engram, pi-intercom, pi-web-access y el motor de engram; ofrece solo la más alta que el bot probó de verdad (instala los pins, arranca el motor y carga las extensiones con el cargador real) y publicó en `updates/stable/tested-packages.json`. **Red de seguridad:** antes de actualizar se guarda la versión anterior en el perfil; si el agente no arranca o la primera respuesta falla por una extensión que no carga, vuelve solo a la anterior y lo avisa en los 13 idiomas. Sustituye en parte al punto «Todo se actualiza desde la app» del 2026-10-29 (ADR-035, adenda 2). Sale en la 3.1.26, con su nota en *What's New*, en «Bugs fixed».

* **2026-12-08** · La sincronización en la nube deja de fallar con «Invalid ref» («Me falla esto»): el servidor entrega el identificador de cada revisión entre comillas (como manda el protocolo HTTP) y la app lo guardaba tal cual; al reanudar una sincronización cuyo último estado no coincidía con la copia local, lo pedía con las comillas dentro de la dirección y el servidor lo rechazaba. Ahora la app quita esas comillas al leerlo y también del estado que ya tenía guardado, así que las instalaciones afectadas se arreglan solas en la siguiente sincronización; el servidor, además, tolera la forma antigua. Sus notas van en *What's New*, en «Bugs fixed».

* **2026-12-08** · VS Code 1.149 y las dependencias al día («Revisa también ya de paso las últimas actualizaciones de vscode a ver si hay algo que podemos integrar, a parte revisa las dependencias para actualizarlas de forma segura de picode (vscode)»): el número declarado pasa a la 1.149 sin tocar la API estable, que es idéntica a la de la 1.148, y se traen dos cosas de verdad: **los PDF se abren dentro de PiCode** con una vista previa de serie (buscar, ir a una página o a una sección, zoom, copiar texto y comparar dos versiones), y el navegador integrado permite **Duplicar pestaña** desde el menú de la pestaña, también si estaba inactiva. Del resto de la 1.149 no se trae: los dos experimentos de rendimiento (resaltado con WebAssembly y dibujado por GPU) necesitan paquetes que este árbol no lleva, el teclado de Wayland solo afecta a Linux, y los enrutadores de modelos, la detección de secretos y los agentes en Dev Containers son de Copilot o de su ventana de agentes. En dependencias solo entra lo que sube la propia 1.149 y los parches que cierran avisos de seguridad; **Electron pasa de la 42.8.1 que se estaba empaquetando a la 42.11.18** (mismo salto mayor, cierra el aviso del certificado eMudhra y deja `.npmrc`, `package.json` y las sumas en el mismo número). Gulp 4 se queda: pasar a la 5 es un cambio mayor del sistema de compilación y sus avisos son solo de desarrollo. Detalle: ADR-016; dependencias auditadas con `npm audit`.

* **2026-12-10** · Release 3.2.0 («la 3.2.0»), con el primer arranque rehecho en `codex/setup-cloud-import`:
  * La configuración empieza por la cuenta («Hay que hacer foco "en la cuenta" primero»); con Pro se recupera todo desde la nube y después solo se recorre lo que falta. Si el equipo ya tiene cosas propias (conversaciones, historial, atajos, snippets), pregunta con cuáles quedarse. Detalle: ADR-055.
  * PiCode guía cada paso con un bocadillo («Quiero que salga picode hablando»), con pasos nuevos (sobre ti, Gentle AI y memoria, paquetes y extensiones) y colores: verde lo elegido, violeta lo que venía así, rojo lo que no se abrió. *Dejar el resto como viene* termina de una vez. Abierta desde el editor, va encima de él; cerrarla ya no cuenta como saltársela si estaba terminada.
  * La tarjeta del chat, a lo ancho de la caja, no se cierra hasta que hay proveedor y modelo («hasta que no tengas un proveedor + modelo que siempre salga explicando que te queda»).
  * Mientras la nube conecta, *Ahora no* sale al momento; si falla, lo dice con palabras. El aviso de conflictos resuelve todos los archivos de una vez, y lo confirma antes.
  * gentle-pi 5.2.1 y Gentle AI 5.2.0: arreglan de raíz las respuestas con modelos NaN. Los errores de inicio de sesión, proveedores y agentes se dicen sin detalles técnicos («revisa errores de seguridad, de diseño, problemas…»).
  * Ideas de estadísticas apuntadas para después: coste por proyecto y modelo, previsión de límites, líneas de código por día, reutilización de la caché y tiempo de respuesta por modelo.
  * Novedades con ocho páginas («es muy poco whatsnews no?»), escritas para explicar qué hay de nuevo y para qué sirve, en un tono cálido y claro («sé cálido y entendible por el usuario»).
* **2026-12-11** · pi sube a la 1.9.1 («Antes de subir pi a la 1.9.0 revisa si hay mejoras que incluir en el editor», «Sí, hazlo»): Google AI Ultra sale entre las suscripciones, avisando de que Google puede revisar los chats y pide entrar cada 7 días; y *Contexto* cuenta en su sitio las dos partes nuevas de las instrucciones de pi. Se arregla el bot de las versiones fijadas, que fallaba siempre: pasaba las pruebas sin instalar lo que necesitan y con pi dejaba el cambio a medias.
* **2026-12-11** · Release 3.2.1 (¿sacar la 3.2.1 con pi 1.9.1? «si»): lleva pi 1.9.1, Google AI Ultra entre las suscripciones y el *Contexto* al día. Sus tres notas salen en *What's New*, en «Bugs fixed».

* **2026-12-11** · PiCode 4.0, en la rama `feat/4.0` y sin publicar («la rama es sobre la 4.0 todo esteo va a al 4.0», «y haz también lo que había en el plan»). Gratis: *Máquina del tiempo* (volver a antes de cualquier encargo), *Código sin leer*, *Comprobado*, *Pulso y ahorro*, y PDF, vídeo, audio, hojas y Word dentro de PiCode. Pro: copias a salvo en la nube, la memoria en todos tus ordenadores y comentarios de quien abre un enlace compartido. Detalle: ADR-056, [`docs/PICODE-4.md`](docs/PICODE-4.md).

* **2026-12-12** · Release 4.0.0 («Si hazlo») y 4.0.1 («Sí, sácala»), esta solo con los textos de *What's New* («las notas son muy IA quiero que las mejores, que sean cálidas y estén bien traducidas para cada idioma usandolo coloquialmente», «revisa otras notas como las de vscode, pi, gentle, etc para que sepas como han de sonar»). Desde ahora las novedades se escriben como las de otros programas: el título dice qué es, sin preguntas ni eslóganes; la primera frase cuenta el problema o qué puedes hacer ahora; después, los límites y dónde está, con el nombre que enseña la app en cada idioma.

* **2026-12-12** · Release 4.0.2 («Sí, publica todo»): los ejemplos de *What's New* son de verdad («en los ejemplos necesitamos ejemplos reales también, no te los inventes»). Las siete demos de la 4.0, en la app y en la web, enseñan encargos, archivos, cifras y avisos sacados de usar PiCode con proyectos de prueba, con las palabras de sus pantallas en cada idioma. Entra también la guía para escribir textos ([`docs/ESCRIBIR.md`](docs/ESCRIBIR.md)), con esa regla.

* **2026-12-12** · Dos avisos técnicos fuera del chat, encontrados al probar la build: «Session transport startup failed…» y «Exploration budget…». El primero tenía un fallo detrás: gentle-pi borraba la carpeta temporal del chat anterior al abrir otro en la misma ventana, aunque siguiera trabajando; PiCode ya no carga esa pieza. El segundo es un recordatorio para el modelo, que lo sigue recibiendo. Detalle: ADR-031, adenda 8.

* **2026-12-12** · PiCode 4.0.3 («Sí, prepárala», «y sube gentle»): lleva lo anterior y sube gentle-pi y Gentle AI a la 5.3.0. Gentle enciende de serie el trabajo en segundo plano; quien lo había apagado en PiCode lo conserva apagado. Sus notas salen en *What's New*, en «Bugs fixed».

* **2026-12-12** · Las actualizaciones sueltas vuelven a funcionar («Compruebalo», «Sí, arréglalo»): entre versiones, PiCode no ofrecía nada nuevo de Gentle, la memoria ni el agente interno, porque la lista de versiones probadas estaba vacía. El bot ya sube juntas las dos partes de Gentle, y lo que se sube a mano pasa las mismas pruebas y se apunta. Un Gentle que pida otro programa de revisión llega con la siguiente versión de PiCode, para no dejarla apagada; y *Paquetes* ya dice que están al día en vez de que no se pudo consultar. Detalle: ADR-035, adenda 3.

* **2026-12-12** · PiCode 4.0.4 («Sí, publícalo»): lleva el arreglo de las actualizaciones sueltas. Su nota sale en *What's New*, en «Bugs fixed».

* **2026-12-13** · Nadie aprueba las versiones nuevas («Que yo no quiero dar ningun vusto bueno para upgradear pi o gentle»): el agente interno, Gentle y la memoria entran solos cuando pasan las pruebas, también los saltos grandes. Las extensiones nuevas de Gentle se quedan fuera del editor hasta integrarlas, y la memoria se prueba con una copia temporal que el motor anterior también tiene que poder leer. Detalle: ADR-035, adenda 4.

* **2026-12-13** · Un agente diario se ocupa de lo nuevo de Pi y Gentle («no quiero tener control pero no quiero perder ni nuevas funcionalidades ni mejoras», «Sí, móntalo»): adapta PiCode, integra lo que sirve, apunta lo demás y publica las releases pequeñas sin preguntar, con unos frenos que no puede saltarse. Detalle: ADR-035, adenda 5.

* **2026-12-13** · Los archivos vuelven a salir al escribir `@` en el chat, y guardar los agentes ya no falla (lo avisó una persona que usa PiCode: «Tengo varios ficheros md en el root del repo… pero es que no aparece», «Ha dado este error pero ha seguido»): `@` enseña ya los archivos del proyecto y la lista se va acotando con cada letra; antes, sin archivos abiertos, se quedaba sin ellos, y la segunda vez que se buscaba el mismo nombre no encontraba nada. Una sesión con su propia copia busca en su copia. Y si Windows no deja cambiar un agente porque otro chat lo está leyendo, PiCode espera un momento en vez de dejar agentes sin su modelo; el aviso técnico va al registro. Detalle: ADR-035, adenda 2.

* **2026-12-13** · PiCode 4.0.5 («Sí, publícalo»): lleva los dos arreglos anteriores y pi 1.10.0, que trae GPT-6.3 Astra. Sus tres notas salen en *What's New*, en «Bugs fixed».

* **2026-12-13** · Al elegir un archivo con `@`, en el mensaje queda solo su nombre, y la lista deja de enseñar las herramientas internas del editor («Oye lo de @file:changelog.md queda feo, no sería mejor que saliese solo el nombre del fichero elegido?», «y esos que son?»): `@agent`, `@execute` y las demás no hacían nada en PiCode. *Mejorar el mensaje* lee ya los archivos elegidos así. Y en *What's New* cada arreglo sale bajo la versión que lo trajo, con la etiqueta *New* también en la lista de la izquierda; si la versión solo trae arreglos, la ventana abre en ellos («aqui ha de añadirse incremental y falta etiqueta de "nuevo"»). Va en la 4.0.6.

* **2026-12-13** · PiCode 4.0.6 («Sí, publícala»): lleva los cambios de `@` y de *What's New*. Sus tres notas salen en «Bugs fixed».
* **2026-12-13** · La tienda de extensiones («una ventana como la de artefactos pero para los plugins de VSCODE», «en editor a la izq también salga un icono»): página *Extensions* con descubrir, instaladas y actualizaciones, accesible desde la columna de sesiones en *Agent* y desde el icono de extensiones en *Editor*, donde *Artifacts* gana también su icono (ADR-057, [`docs/EXTENSIONES.md`](docs/EXTENSIONES.md)).

* **2026-12-13** · PiCode 4.0.7 («mete todo en una nueva release»): la página de extensiones y el icono de *Artifacts* en *Editor*. Sus dos notas salen en *What's New*, en «Bugs fixed».
* **2026-12-13** · PiCode 4.0.8 («si y saca release si es necesario»): una conversación que se corta al cerrar PiCode dice que la respuesta se quedó a medias, y *Te esperan* ya no lista el chat nuevo que tienes delante. Cambiar entre *Agent* y *Editor* con PiCode trabajando se comprobó y no corta nada. De paso, `npm run build` funciona en una copia sin dependencias. Sus dos notas salen en *What's New*, en «Bugs fixed».
* **2026-12-14** · PiCode 4.0.9 («saca release con estos fixes»): botón *Refresh* en *Proveedores y modelos* que pregunta a cada servicio sus modelos de ahora y añade lo nuevo (NaN trae los que le faltaban), *Remove* para quitar cualquier proveedor conectado como `omni`, cada modelo muestra sus datos de verdad (visión, herramientas y tamaños salen del servicio, no un sí a todos), y en *Agent* la página de Extensiones o Artefactos no se reabre sola al cerrar PiCode. Hasta 120 h de espera del updater antes de ofrecerse, como siempre. Sus cuatro notas salen en *What's New*, en «Bugs fixed».
* **2026-12-17** · El control de código, renovado («quiero algo moderno… fácil e intuitivo», «B1»): página *Changes* al estilo Fork («básate en él»): cambios preparados y sin preparar con su diferencia, grafo de commits, ramas y stashes, y ventana flotante, con el robot del repositorio. La vista clásica sigue en su atajo ([`docs/CAMBIOS.md`](docs/CAMBIOS.md)).
* **2026-12-17** · Pull requests dentro de *Changes*, Pro («Sí, constrúyela»): las abiertas con sus comprobaciones y comentarios, y *Fix with PiCode* en cada fallo. Primera fase, solo lectura; necesita permisos nuevos en la app de GitHub y desplegar el servidor ([`docs/CAMBIOS.md`](docs/CAMBIOS.md)).
* **2026-12-17** · gentle-pi sube a la 5.4.0 con Gentle AI 5.3.1 («y sube a gentle 5.3.1»), tras la prueba de humo y las del conector. Se tomó antes de cumplir 24 horas publicada, por petición del dueño.

* **2026-12-18** · VS Code 1.151, el panel de control y versiones nuevas («revisa VSCODE y dame una lista», «si y añade todo lo nuevo», «Úsalo como inspiración y empieza a construirlo»): el editor declara la 1.151 (la API solo gana `workspace.isAgentManaged`, siempre `false`) y se traen el algoritmo de diferencias en Rust por defecto, los iconos de ficheros a color (*Modern Color*), el depurador de JavaScript 1.151 y cuatro arreglos del depurador; lo que no encaja en este árbol (tarjetas del editor de varios cambios, arreglos de Git, cursor redondeado) queda apuntado con su motivo en ADR-016. Suben gentle-engram 0.9.0, pi-web-access 0.49.0 y el motor de memoria 3.8.0, con la prueba de humo en verde. Nueva página *Control panel* (menú Help, y su icono en el diseño Editor): procesos, plugins, extensiones y herramientas con su consumo, filtros y columnas ordenables, gráficas de procesador y memoria, tokens y límites del plan; y los fallos de actualización se pueden copiar o reportar en GitHub ([`docs/PANEL-DE-CONTROL.md`](docs/PANEL-DE-CONTROL.md)).

* **2026-12-19** · Remote Mobile revisado («He estado trabajando para crear una app mobile… revisa el repo que esté todo metido»): todo el lado del PC está en `master` (el servidor, el emparejado con QR y código sin enlace, los ajustes, la tarjeta de arranque y la petición del móvil para abrir los ajustes de proveedores; ADR-058, [`docs/MOBILE.md`](docs/MOBILE.md)). Lo que no: el relé de Cloudflare para usarlo fuera de casa vive solo en el proyecto del móvil y falta un cliente en PiCode con cifrado de extremo a extremo. Faltan también una página en *What's New* y las filas de los chats del móvil en *Status* y *Tasks*.
* **2026-12-19** · Entra a `master` lo que la otra sesión dejó sin guardar («para el hablar por voz por picode al modelo poder configurar eso con una tecla hotkey y un modelo personalizado whisper»): el dictado puede usar el modelo de PiCode o una carpeta con un Whisper propio, con su idioma y la fila del atajo en *Settings*; y el control del PC pide una tarjeta aparte antes de tomar el ratón y el teclado reales, y puede trabajar en segundo plano ([`docs/VOZ.md`](docs/VOZ.md), [`docs/CONTROL-DEL-PC.md`](docs/CONTROL-DEL-PC.md)). Sin verlo aún en pantalla.

* **2026-12-19** · Chat compartido entre el móvil y el ordenador, paso 1 («sincronización completa»): una conversación abierta en un chat de PiCode ya se puede ver en el móvil en espejo (solo lectura, sin lanzar otro pi); si se intenta escribir desde el móvil, se avisa de que está abierta en el ordenador. Plan y pasos siguientes en [`docs/MOBILE-SYNC.md`](docs/MOBILE-SYNC.md) (ADR-060).
* **2026-12-19** · Fuera de casa con OpenTunnel, sin relé propio («pues usemos opentunel no? me parece la mejor opcioón y ya la concoes funciona bien no?»): *Settings › Remote Mobile › Away from home* abre un túnel privado desde el equipo con `@opentunnel/client`, sin desplegar nada ni cuenta de Cloudflare; el QR lleva `picode://pair?tunnel=…` y el móvil entra con TLS normal y su código de siempre. Se retira el relé de Cloudflare antes de publicarse (ADR-061, sustituye a ADR-059). Detalle: [`docs/MOBILE-RELE.md`](docs/MOBILE-RELE.md).

* **2026-12-19** · Remote Mobile sin elecciones («quiero que usar el movil fuera de casa y la dirección de red y todo eso sea por defecto osea no quiero tener que elegir entre lan, red o fuera de casa»): al encender *Remote Mobile* ya no hay que elegir dirección de red ni interruptor de fuera de casa; PiCode elige sola la mejor dirección (red local primero, luego Tailscale, luego este equipo) y abre el túnel de OpenTunnel por defecto. El QR lleva el túnel cuando está listo y, mientras se prepara o sin internet, la dirección local para emparejar en casa. La página queda con el interruptor, estado, puerto, carpetas, estado del túnel y móviles emparejados. La app Android ya acepta `picode://pair?tunnel=…` y el relé de Cloudflare se retiró de los dos repos (ADR-061, adenda; [`docs/MOBILE-RELE.md`](docs/MOBILE-RELE.md)).

* **2026-12-19** · Remote Mobile con un solo interruptor y sin enseñar el túnel («lo que digo que al permitir que mi telefono se conecte ya carge el tunel por defecto, no me hagas 2 veces de arrancarlo ni lo muestres en la config de picode pq eso puede llegar a ser una filtración de la url»): el túnel de OpenTunnel arranca solo al activar *Let my phone connect*, sin ajuste ni paso aparte; se quita `picode.mobile.tunnelEnabled` y la fila *Tunnel* con la URL pública de Ajustes (solo va dentro del QR al emparejar). La página queda con interruptor, estado, puerto, carpetas y móviles emparejados (ADR-061, adenda 2; [`docs/MOBILE-RELE.md`](docs/MOBILE-RELE.md)).

* **2026-12-19** · Chat compartido en los dos sentidos entre el móvil y PiCode (ADR-060, pasos 2 a 5): el espejo del puente ya no rechaza lo que se escribe en el móvil; lo entrega al chat de PiCode que tiene la conversación (`picode.agent.sendToChatByTranscript` → `picode.chat.sendMessage`) y solo avisa si ningún chat lo tomó. Al revés, el puente aprende el fichero de cada sesión del móvil y lo dice (`phone_files` / `phone_prompt`): si esa conversación se abre en PiCode, el editor sigue el `.jsonl` y le añade los turnos nuevos al chat abierto (`picode.chat.phoneUser` / `phoneAssistant`), y lo que se escribe allí va a la sesión pi del móvil en vez de abrir otro escritor. Las sesiones llevan `owner: 'editor' | 'phone'`. La app Android marca las del editor en la lista, deja escribir en ellas y pone modelo y razonamiento encima del cuadro de escritura. Detalle: [`docs/MOBILE-SYNC.md`](docs/MOBILE-SYNC.md).

* **2026-12-19** · La app móvil manda imágenes y archivos, y gana Modo plan, mejorar borrador, voz y programar mensajes («Poder mandar archivos e imágenes y que estas salgan bien en el chat», «Compartir artefactos», «Mejorar listado de modelos para filtrar por proveedores», «Añadir botones Modo plan, mejorar escritorio y poder hablar por voz como en la app», «Añadir programar mensaje»): el puente valida y guarda las imágenes (bloques `image` de pi) y los archivos (en `<datos>/mobile/uploads/...`, con su ruta en el texto para que pi los lea); el espejo sigue mostrando lo que llega, con imágenes en burbujas y fichas de archivo. «Plan» activa el modo plan (extensión `plan-mode-extension.mjs` cargada en pi con `--extension` y un fichero de estado por sesión, o el modo plan del chat del editor si la conversación es suya). «Mejorar» reescribe el borrador en un proceso pi efímero sin herramientas ni extensiones, con el mismo prompt que el editor. Se pueden programar mensajes (`schedule_message`/`list_scheduled`/`cancel_scheduled`) mientras PiCode está abierto. En Android: selector de proveedor en la lista de modelos, botón de compartir en cada artefacto, micrófono con el reconocedor del sistema y los nuevos textos en los 13 idiomas (PiCode-mobile `d6b2f8a`, `949802a`). Detalle: [`docs/MOBILE-SYNC.md`](docs/MOBILE-SYNC.md).

* **2026-12-20** · Las *Sesiones* del móvil siguen al proyecto abierto en PiCode («Si en picode cambias de proyecto quiero que se cambie también en el mobile… Esto tiene que ser instant»): la lista de sesiones y *Earlier on your PC* se limita a las carpetas del proyecto/área abierta en el editor, y al cambiar de carpeta el puente recibe el cambio en vivo (sin reiniciarse, para no cortar chats del móvil) y empuja el espacio, las sesiones y el historial a los teléfonos conectados; sin espacio abierto se ve todo lo permitido, y las carpetas manuales siguen sirviendo para empezar sesiones. De paso se arregla que una ventana de una sola carpeta no enviaba su espacio (confundía `null` con `undefined` y fallaba al nombrarlo). Detalle: [`docs/MOBILE.md`](docs/MOBILE.md).

* **2026-12-20** · PiCode 5.0.0 y las novedades que faltaban («crea las whatsnews que falta, que imagino será algo más y lo de la app mobile», «Para la parte de la app mobile haz que salga un mensajito también que la gente pueda vincularlo al actualizar», «añade en la web también en el repo de la web la parte de mobile anunciándola», «ahora se tienen que descargar el apk genera un QR para que sea más fácil descargarlo e instalarlo», «saca release … de la 5.0.0»): *What's New* suma la búsqueda para todo, lo que hace el chat encima del cuadro, el dictado con un Whisper propio y las herramientas de memoria; la página de PiCode en el móvil trae un aviso, el botón *Get the app* y un QR para bajar el APK; en la web, la sección y la página *PiCode Mobile* anuncian la app con su QR y el enlace al último APK (todavía no está en Google Play), y *What's New* de la web refleja la línea 5.0. Se publica la 5.0.0.

* **2026-12-20** · El agente escribe como una persona («Quiero que uses esta app o plugin o skil o lo que sea me han dicho que ayuda a que escribas humanamente y mucho mejor los textos»): la skill `humanizer` de [blader/humanizer](https://github.com/blader/humanizer) v5.0.2 (MIT, Siqi Chen) viaja en `extensions/picode/skills/humanizer/` con su `LICENSE`, así que pi la carga en cada chat y la aplica al editar texto que lee una persona (26 patrones de escritura de IA sacados de Wikipedia, *Signs of AI writing*). Queda además instalada en las skills de OpenCode de este equipo.

* **2026-12-20** · Los README y la documentación, siempre en inglés («Los README SIEMPRE en inglés», «y todo MD de DOCS o wiki también en inglés»): todos los `README.md` del repositorio y todos los `.md` de `docs/` se pasan a inglés; la wiki ya lo estaba. Solo `AGENTS.md` se queda en español. Se instala también la skill `castilian-humanizer` (de `\\Server\ia\castilian-humanizer`) en OpenCode y en `extensions/picode/skills/castilian-humanizer/`, y se revisan los textos en español de la app, la app móvil, la web y los repositorios con ella y con `humanizer`.

* **2026-12-20** · PiCode 5.0.2 («saca release con esto»): Tareas vuelve a Estado en los dos diseños, junto a Contexto y Memoria, con el interruptor *Show tasks and agents above the chat* en Ajustes › Chat y agente para verlas encima del chat como antes; y en el diseño Editor el interruptor Plan ya no se esconde en un chat estrecho, porque la barra cabe en una fila. Las dos notas salen en *What's New*, en «Bugs fixed».

* **2026-12-21** · PiCode 5.0.3 («Y saca relase»): la app móvil 1.1.2 enseña las tareas dentro de cada chat, con su salida o transcripción en vivo y también para sesiones nacidas en el móvil; en Estado, las tareas abren su salida o transcripción con un clic y las terminadas se pliegan aparte. Las dos notas salen en *What's New*, en «Bugs fixed».

* **2026-12-21** · PiCode 5.0.4 («falta el deepseek v4.1 flash 1017»): todos los modelos de chat de NaN vuelven a estar disponibles; la API de los que usan herramientas en `/v1/responses` sale de los `function_calling_endpoints` que envía el servicio, y el nombre de cada modelo es siempre el que envía el proveedor (sin nombres fijados en código). Un perfil anterior se arregla solo al abrir PiCode preguntando una vez al servicio. La nota sale en *What's New*, en «Bugs fixed».

* **2026-12-21** · PiCode 5.0.5 («saca release de movil y app de escritorio»): el Discord de PiCode entra en la ventana *Acerca de* con un botón junto a GitHub, y el mismo enlace está en la web y en PiCode Mobile. La app móvil 1.1.3 añade *Discord* en *Ajustes › Acerca de*. La nota sale en *What's New*, en «Bugs fixed».

* **2026-12-22** · PiCode 5.0.6 («haz que la transcripción de todo, tasks, agentes, comandos cmd sea en directo quiero verlo bien»): los trabajos en segundo plano y los comandos del terminal enseñan su salida en directo en el chat desde que empiezan, con su tarjeta (tiempo, estado y lo que imprimen); al terminar, la misma tarjeta dice cómo fue, y «Ver salida», Tasks y la barra de tareas abren un panel que sigue la salida en vivo. Los finales se guardan para que al reabrir un chat se vea cómo acabó. La nota sale en *What's New*, en «Bugs fixed».

* **2026-12-22** · PiCode 5.0.7 («Saca release»): las tarjetas de comandos del chat conservan cómo acabaron por muchos comandos que vengan después, y ya no se quedan girando si falla el mensaje; el agente interno pasa a pi 1.11.0 (Claude Opus 5.6 y Sonnet 5.6, Gemini Helium en Google AI Ultra), tomado antes de cumplir 24 horas; y CI ejecuta también las pruebas del editor y del puente del móvil. Sus dos notas salen en *What's New*, en «Bugs fixed».

* **2026-12-22** · PiCode 5.0.8 («Haz una auditoria de seguridad», «Arregla los críticos», «Saca la versión»): los ajustes de un proyecto ya no pueden cambiar la cuenta con la que se ha iniciado sesión ni activar la copia de chats, tampoco escritos de forma anidada. En la web, el panel de administración comprueba el permiso en cada página. La nota sale en *What's New*, en «Bugs fixed».
* **2026-12-23** · Conectores y plugins («interconectar con otras apps como hace claude con los plugins», «un sistema de plugins personales y una lista principal… sin necesidad de aumentar el peso», «no se pueden logear o algo?», «dale estilo… y confia siempre en los complemetos oficiales»): página *Connectors* con la lista de [`picode-plugin`](https://github.com/Tomas-Platero/picode-plugin), que se descarga a petición; inicio de sesión desde la tarjeta; lo oficial se instala sin preguntar y lo que apunte fuera, preguntando ([`docs/PLUGINS.md`](docs/PLUGINS.md)).
* **2026-12-23** · Archivos de la nube en el chat («reworkea ese "+"», «Usa la ventana de buscar para que podamos buscar los archivos en la nube», «Puede previsualizarse los archivos en la nube?», «y mira one drive tmb y crea el conector»): el «+» del chat se abre encima del botón y lista la nube; Google Drive y Dropbox se exploran en una ventana centrada con buscador, carpetas y vista previa; OneDrive (cuentas personales) usa la misma ventana y Google Fotos el selector de Google. Detalle: [`docs/PLUGINS.md`](docs/PLUGINS.md).
* **2026-12-23** · La ventana «¿Abrir esta web?» es de PiCode («mejora esa ventana también»): sustituye al aviso del sistema con el logo y el nombre del sitio, el enlace entero debajo, *Copy link*, *Cancel*, *Open* y una casilla para abrir siempre los enlaces de ese sitio. Los inicios de sesión de Google, Microsoft y Dropbox ya no la piden. Y Google Fotos aguanta mejor: renueva el permiso mientras eliges, un corte de red no cancela la elección y las fotos HEIC se guardan como `.jpg`.
* **2026-12-23** · Extensiones y Conectores llevan a la mascota en la cabecera («Me gustaría que Extensiones y Conectores tengan también a la mascota de picode con una animación acorde»): en *Extensions* señala una cuadrícula y la pieza que falta encaja en su hueco; en *Connectors* enchufa un cable a una app, que se enciende en verde y emite señal. Quietas con *Reduce motion* y con *Animaciones divertidas* apagado.
* **2026-12-23** · Cada página de *Settings* lleva a la mascota con su propia escena («y añadirla en cada página?», «Una escena propia cada una»): en *General* gira un engranaje, en *Themes* pinta un lienzo, en *Editor* teclea código, en *Cloud sync* sube y baja archivos de la nube, en *Usage limits* da la vuelta a un reloj de arena… 25 escenas nuevas; *Memory* y *Remote Mobile* usan las que ya tenían. Quietas con *Reduce motion* y con *Animaciones divertidas* apagado.
* **2026-12-24** · Textos de *Settings* repasados («ahi no pongas nombres de proveedores que no son los normales, humaniza todos los textos de las settings»): *Usage limits* pone de ejemplo ChatGPT y Claude, sin NaN; y unas 60 frases de *Settings* dejan de sonar técnicas o forzadas: sin rutas de ficheros ni «nosotros», sin preguntas para empezar, «…» en lugar de «...», y los avisos de error dicen qué hacer. Traducido a los 13 idiomas.
* **2026-12-24** · Tres arreglos de *Settings* («le doy a check now pero no hace nada», «no me deja desinstalar el pi-pretty de picode», «creo que status puedes quitarlo»): *Check now* de *Updates* enseña que está comprobando y luego el resultado (al día, lo que hay nuevo o que no se pudo); un paquete que está en la carpeta de PiCode pero el agente no carga (como pi-pretty) ya tiene su papelera para quitarlo; y fuera la página *Status*, que repetía lo que ya está en *Updates*, *Chat and agent* y *Providers & Models* (*Restart agent* sigue en la paleta). *Settings* abre ahora en *General*.
* **2026-12-24** · *Connectors* con mejor diseño («mejora mucho la página de conectores, hazla mejor visualmente, está muy burda»): cabecera en su propia tarjeta con la mascota y cuántas apps hay conectadas y disponibles; buscador a todo lo ancho que se queda arriba al bajar, con filtros (*All*, *Connected* y una por marca con varias apps, como Google); cada tarjeta con el logo sobre el color de su marca, la descripción en dos líneas, un punto verde si está conectada e *Install* discreto en la esquina, que se enciende al pasar el ratón. Las tarjetas entran con un fundido al abrir la página, quieto con *Reduce motion*.
* **2026-12-24** · Categorías en *Connectors* y la misma cabecera en otras páginas («añade categorías», «y añade el mismo tipo de título a otras paginas como sistema, artefactos etc.»): las apps se agrupan por categoría (productividad, archivos, correo y chat, desarrollo, diseño, analítica, búsqueda web, ventas y pagos, otras), cada una con su sección y su filtro; la lista del repositorio no trae categorías, así que la tabla vive en el editor y una app nueva sin apuntar va a *Other*. *Extensions*, *Artifacts*, *Memory* y *Control panel* llevan la misma tarjeta de cabecera que *Connectors*, con cifras en *Extensions* (instaladas y actualizaciones) y *Artifacts* (creados y compartidos).
* **2026-12-24** · Las páginas completas, al mismo ancho («Las páginas de conectores, extensiones, etc tienen que mantener el mismo ancho algunas son menos que otras»): *Connectors*, *Extensions*, *Artifacts*, *Memory* y *Control panel* comparten la misma columna (1120 px) y el mismo margen arriba, con el hueco de la barra de desplazamiento reservado, así que al pasar de una a otra la cabecera no se mueve.
* **2026-12-24** · GitHub y Jira pasan a *Connectors* como apps Pro («podríamos hacer esas conexiones como "pro" o algo así no?», «Sí, hazlo»): fuera la página *Cuenta › Conexiones*; las dos son tarjetas más de *Connectors* con la etiqueta *Pro* y su filtro, se conectan desde la propia tarjeta (código de GitHub, espera y *Disconnect* como antes) y, sin Pro, ofrecen *Upgrade to Pro*. Los enlaces antiguos a *Connections* abren *Connectors* (ADR-042, adenda 13).
* **2026-12-24** · Asana en *Connectors* con una app registrada por el dueño («sí, añade Figma, Asana y Box», «asana ya stá»): Asana y Box no dejan que PiCode se registre solo, así que sus claves van en `app-clients.json`, dentro del perfil de PiCode y fuera de la nube, y solo llegan a su propia dirección y a las apps de la lista principal. Asana entra en la lista; Box espera a que haya claves (puede pedir plan de pago); Figma no deja entrar a apps que no ha aprobado. Detalle: [`docs/PLUGINS.md`](docs/PLUGINS.md).

* **2026-12-24** · El asistente va encima del editor ya abierto («que abra el editor, se quede sin mostrar nada, y abra una ventana flotante que sea ese el onboarding», «quiero que el editor cambie pero yo no lo vea hasta el final»): el primer arranque abre el editor tapado, solo con el logo, y cada elección se aplica por debajo; al terminar se destapa, sin reiniciar. El idioma del equipo se pone antes de que se abra ninguna ventana (ADR-062).

* **2026-12-24** · El asistente, dentro de PiCode y a pantalla completa («quiero una ventana PROPIA del editor», «haz que sea a pantalla completa y quita lo de arriba»): ya no es otra ventana de Windows, ocupa la de PiCode; abierto desde el editor lleva una × para volver, y si se cierra PiCode a medias vuelve a salir. PiCode habla más claro («haz que esa parte d la que habla sea mejor», «habla muy tecnico humanizalo más»): una frase por pantalla y otra más suave si ayuda, siempre a la vista, sin palabras técnicas ni invitar a saltarse nada («nod igas si tiene prisa y que se las salte»). Al pasar a *Editor*, el chat ya no se queda en una columna demasiado estrecha.

* **2026-12-24** · El asistente explica lo que se acepta, y conecta el móvil («Revisa los textos… porque el usuario tiene que entender lo que va a aceptar o no», «podrías añadir una parte que sea para lo de la sincronización móvil»): los permisos dicen lo que de verdad hace cada modo, con los mismos nombres que en Ajustes; al conectar una IA se avisa de que recibe lo que escribes y los archivos que lee. Paso nuevo *Móvil*, con el QR de la app y el código para emparejar, y el esfuerzo de razonamiento junto al modelo. Reabrir la configuración ya no vuelve a encender *Ayuda a mejorar PiCode* (ADR-062, adenda). *Ajustes › Gentle AI* explica los permisos igual («Sí, corrígela»).
