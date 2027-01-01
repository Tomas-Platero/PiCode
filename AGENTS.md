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
* **Las páginas completas, al mismo ancho** (*"tienen que mantener el mismo ancho algunas son menos que otras"*, 2026-12-24): *Connectors*, *Extensions*, *Library*, *Memory*, *Control panel* y las que vengan comparten columna y margen, y la cabecera no se mueve al pasar de una a otra.

### Nada plano, y que pegue con el resto
>
> *"lo que no quiero son colores o backgrounds flat me entiendes?"* · *"¿pega con todo el diseño general?"* — 2027-01-01

* **Fondos con luz, no rellenos lisos:** el fondo sale del tema y cada pieza lleva un resplandor suave de su color, como la cabecera de *Library* o la *Store*.
* **Antes de enseñar un diseño,** se compara al lado de otra página de PiCode, en claro y en oscuro.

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
* **En los ejemplos, proveedores conocidos** (*"ahi no pongas nombres de proveedores que no son los normales"*, 2026-12-24): ChatGPT o Claude, no NaN ni Omni.
* **Humanizado, en cada idioma** (*"la parte visible para el usuario tiene que estar humanizado para su lenguaje"*, 2026-12-29): vale para *What's New*, el editor, la web y lo que PiCode escribe en pantalla. Antes de darlo por bueno se pasa por las skills `humanizer` y `castilian-humanizer`.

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
* **El conector no es una extensión aparte:** `extensions/picode` es código del núcleo, viaja en el árbol y se empaqueta con el editor (aclarado el 2026-10-16).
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

> ⚠️ **Sustituido en parte el 2026-12-30** por «Nada sale sin mi aprobación» (abajo): las pruebas siguen decidiendo si algo funciona, pero quien decide que sale es el dueño. Se conserva la frase original.

>
> *"Que yo no quiero dar ningun vusto bueno para upgradear pi o gentle"* — 2026-12-13

* **Deciden las pruebas, no el dueño:** pi, gentle-pi, gentle-engram, pi-intercom, pi-web-access y el motor de engram entran solos cuando pasan las pruebas. Nunca se le pide que apruebe una versión.
* **Si algo falla, no pasa nada:** PiCode se queda con la versión que tiene y el bot lo vuelve a intentar cada día.
* **Lo que haya que adaptar es trabajo del agente,** no una pregunta para el dueño.
* Detalle: ADR-035, adenda 4 · [`docs/PINS.md`](docs/PINS.md).

### Un agente diario integra lo nuevo y lo publica

> ⚠️ **Sustituido en parte el 2026-12-30** por «Nada sale sin mi aprobación» (abajo): el agente sigue probando, adaptando e integrando, pero ya no publica ni fusiona por su cuenta. Se conserva la frase original.

>
> *"es algo que yo no quiero tener control pero no quiero perder ni nuevas funcionalidades ni mejoras en las versiones de Pi o Gentle"* · *"Sí, móntalo"* — 2026-12-13

* **Nada nuevo se pierde:** cada día un agente lee qué trae cada versión, adapta PiCode si hace falta, integra lo que sirve y apunta el resto con su motivo.
* **Publica solo,** sin preguntar: sus cambios y las releases pequeñas (4.0.x), una por semana como mucho, o al día siguiente si algo está roto. La 4.1 y la 5.0 las decide el dueño.
* **No toca el trabajo del dueño:** si hay algo suyo sin publicar, no saca la release.
* **Al dueño le llega un resumen,** no preguntas.
* Detalle: [`docs/AGENTE-DIARIO.md`](docs/AGENTE-DIARIO.md) · decisión: ADR-035, adenda 5.

### Nada sale sin mi aprobación
>
> *"No esperes 24 horas, en cuanto quiera sacar algo a release pruebas las cosas. O si sale una update de la pieza, directo a probar y revisar si que hay que añadir algo […] y mandarme a mi un mensaje de que vas a trabajarlo), lo trabajas y ahí esperas a que yo lo apruebe. La aprovación humana ha de existir para terminar uan release nueva. Todo esto da igual si es portable o instalado."* — 2026-12-30
>
> *"Esto incluye cualquier trabajo nuestro, vale? no solo piezas externas."*
>
> *"Añade también un paso para revisar la humanización de los textos, esto es importante, para cualquier texto, sea del editor, del whats news, de una pieza de lo que sea."*

* **Se prueba al momento:** cada hora se mira si hay algo nuevo y se prueba en cuanto sale, sin esperar un día.
* **Se avisa y se trabaja:** el dueño recibe un mensaje con lo que trae y lo que se va a hacer (comandos del chat, opciones, piezas nuevas).
* **Se leen todos los textos,** también los que enseña una pieza de fuera, idioma por idioma; los nuevos se le enseñan en español al pedir la aprobación.
* **El dueño dice sí o no:** sin su sí no sale nada, ni una versión de PiCode, ni una pieza suelta, ni nuestro propio trabajo.
* **Igual en portable e instalado:** se descarga solo lo que cambia y, si la versión nueva no abre, vuelve la anterior.
* Detalle: ADR-063 · [`docs/PINS.md`](docs/PINS.md) · [`docs/HOTFIX.md`](docs/HOTFIX.md) · [`docs/AGENTE-DIARIO.md`](docs/AGENTE-DIARIO.md).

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
* **La columna, más limpia** (*"a la sidebar de la izq en modo agente hay que darle mejor diseño, revisa como lo tiene hermes o otros cli"*, 2027-01-01): *New session* es el único botón; las páginas menos usadas (*Extensions*, *Memory*, *Control panel*) van en *More*; cada conversación ocupa una línea, con un punto solo si hay algo que mirar. Detalle: [`docs/DISENO.md`](docs/DISENO.md).
* **La columna, como la de Hermes** (*"me gustaría que estuviese el menú y las sesiones separadas verticalmente […] en 2 columnas"*, *"quiero el diseño de hermes, algo que podamos hacer igual"*, 2027-01-01): a la izquierda el menú, con la marca y el buscador arriba; al lado, un panel con su título, el botón *New session* y una tarjeta por proyecto con sus conversaciones dentro. La flecha del botón pregunta en qué proyecto empezar. Lo pendiente y los borradores van en *Inbox*. Si la barra se estrecha mucho, vuelve a una sola columna, con *More*.
* **El bicho de la derecha abre la ventana de depuración de PiCode** (*"esto me tiene que llevar a la ventana de depuración no a esa"*, 2027-01-01), no la de VS Code, en los dos diseños.
* **Los avisos del chat no gritan** (*"Estos mensajes en el chat quedan feos"*, 2027-01-01): un conector que falla es una línea gris con su enlace, sin aspas rojas ni lista de nombres.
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
* **Cinco grupos desde el 2026-12-24** (*"Está bien categorizado y ordenado el menú de settings?"*, *"ok me parece"*): *General* (sin título, porque su primera página ya se llama así), *Code*, *Agent*, *Models & tools* y *Account*, del uso diario a lo técnico; *Updates* e *Import* van al final, bajo una raya, junto a *All settings*. Detalle: [`docs/AJUSTES.md`](docs/AJUSTES.md), S18.
* **Desde el 2026-12-31, *Your agent* y *Chat*** (*"Construir los ajustes del agente como en el boceto"*): lo que había en *Chat and agent*, *Instructions*, *Gentle AI* y *Memory* son dos páginas. Cada fila dice lo que hay elegido y al pulsarla se abre un panel al lado con las opciones explicadas. Lo Pro pasa a *Cloud sync*. Donde este fichero diga *Chat and agent* o *Agent › Instructions*, son esas dos. Detalle: [`docs/AJUSTES.md`](docs/AJUSTES.md), S21.
* **Cada botón lleva a su categoría:** Ctrl+, y el engranaje abren *General*; el avatar, *Account*; *Sync*, *Cloud sync*; el anillo de consumo, *Usage limits*. Si la ventana ya está abierta, solo cambia de categoría.
* **Un dato, una casa** (*"Revisa lo que hay en "cuenta" y "Chat Settings" para ver que no se duplique o si hay que quitar algo"*): cada cosa se cambia en un solo sitio; en los demás, como mucho, un enlace.
* **Con movimiento, pero opcional:** la ventana entra con un fundido, la marca del menú se desliza, la fila buscada se ilumina; *Reduce motion* lo apaga todo.
* **El árbol de VS Code no desaparece:** es *All settings*, al pie del menú. Detalle: ADR-046 · [`docs/AJUSTES.md`](docs/AJUSTES.md).

---

### Todo lo conectado, en *Connectors*
>
> *"en las settings tenemos los mcp servers y luego tenemos una ventana de conexiones ¿esto está bien? dale una vuelta a esto"* · *"Júntalos"* — 2026-12-31
>
> *"no me dejes la parte de conexiones como si fueran los MCP. Ya que son MCP, que son los mismos que conexiones, déjalo todo igualado. Deja un diseño bueno y novedoso, no me dejes eso igual, como una lista fea."*

* **Una sola casa:** una aplicación y un servidor MCP son lo mismo, un conector, y se ven y se manejan igual en *Connectors*, sin apartado «MCP». En *Settings* la entrada se llama *Connectors* y abre esa página.
* **Un tablero, no una lista:** PiCode es la primera pieza y de ella sale un cable a cada conector: encendido con su color si funciona, desenchufado si está apagado.
* **Una sola cuenta:** *Status*, *PiCode status* y *Your agent* dicen el mismo número, y los servidores que trae una aplicación no salen aparte. Detalle: [`docs/AJUSTES.md`](docs/AJUSTES.md), S27.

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

* **Se llama *Library*, «Biblioteca»** (*"cambia artefactos por biblioteca y añade mejoras como en hermes"*, 2027-01-01): también guarda los enlaces y tiene favoritos, colecciones, varias vistas, búsqueda dentro de los archivos y, en *Details*, la petición de la que salió cada cosa. Ocultar nunca borra el archivo.
* **Una página:** una tarjeta por cada documento, página, imagen o PDF que pi creó en las sesiones. En *Agent* sale en la columna de sesiones y ocupa el sitio del chat; en *Editor*, como pestaña.
* **Cada archivo se abre en su visor** y, con Pro, **se comparte con un enlace** que cualquiera abre en el navegador, sin PiCode.
* Detalle: [`docs/ARTEFACTOS.md`](docs/ARTEFACTOS.md) · decisión: ADR-050.

### Una tienda para todo
>
> *"Quiero un enlace de bajo de Personalización donde nos abra una ventana como la de artefactos pero para los plugins de VSCODE con su buscador, filtros, varias categorías más buscadas etc. y tambien ver las instaladas y ver si hay que actualizar algo."* — 2026-12-13

* **Se llama *Store*, «Tienda»** (*"La store me gusta mucho, se de bien, estaría guay algo así nuestro"*, *"Constrúyela"*, 2027-01-01): aplicaciones, skills, piezas para el agente, extensiones y temas en una página, ordenada por lo que quieres hacer, con packs y una ficha por pieza.
* **Dice quién la ha revisado:** lo que nadie de PiCode ha mirado avisa antes de instalarse y cuenta qué podrá hacer. Sin notas ni cifras inventadas, y sin nada de pago.
* **Instalado y actualizaciones, juntos.** *Connectors* sigue siendo el tablero de lo conectado.
* **En *Editor*,** el icono de extensiones de la izquierda lleva a esa página, y *Library* tiene su propio icono debajo (solo en *Editor*).
* **Instalar y quitar, solo en la tienda** (*"revisa en la settings si h ay que quitar algo de mcps, packages no dupliquemos cosas"*, 2027-01-01): *Settings* ya no tiene *Packages*; en su lugar, *Store* lleva a la tienda. Tampoco *Skills* (*"y para que guardas la settings de skills, eso que se pueda hacer en la store no?"*): las tuyas se leen, editan y borran en *Store › Installed*.
* Detalle: [`docs/TIENDA.md`](docs/TIENDA.md) · decisiones: ADR-057 y ADR-071.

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

### PiCode, siempre a mano
>
> *"PiCode siempre a mano: bandeja, arranque con Windows y atajo de entrada rápida"* — 2026-12-31

* **Junto al reloj:** al cerrar la última ventana, PiCode se esconde y sigue con los chats y los mensajes programados. Se vuelve con un clic en su icono; de ahí también se sale.
* **Con Windows:** arranca al iniciar sesión, sin abrir ventana si sigue en segundo plano.
* **Entrada rápida:** un atajo abre una cajita encima de cualquier programa para escribirle.
* **Buscar desde fuera** (*"enciendela por defecto la caja de entrada rapida y dale un atajo al buscador y que se pueda usar también desde fuera"*, 2027-01-01): otro atajo abre el buscador encima de cualquier programa, sin traer PiCode, que solo sale al abrir un resultado (*"no me abras picode y el buscador"*).
* **Los dos atajos vienen encendidos; lo demás, apagado.** Solo en Windows, y propio de cada ordenador. Está en *Settings › General › Always at hand*. Detalle: [`docs/ALWAYS-AT-HAND.md`](docs/ALWAYS-AT-HAND.md) · decisión: ADR-064.

### Un objetivo, y PiCode sigue hasta cumplirlo
>
> *"Modo objetivo: límite de pasos, pausa y parada, sin publicar ni borrar solo"* — 2026-12-31

* **`/goal` y lo que quieres conseguir:** PiCode trabaja en ese chat hasta lograrlo, sin que haya que decirle «sigue». También está en **+ › Set a goal**.
* **Siempre se ve y se para:** una barra sobre el chat enseña el paso por el que va, con *Pause*, *Continue* y *Stop*. A los 50 pasos se detiene y pregunta; se cambia en *Settings › Chat › Goal step limit*.
* **Nunca publica ni borra por su cuenta:** lo pregunta cada vez, aunque los permisos estén en automático; si no hay nadie para responder, no lo hace.
* Detalle: [`docs/GOAL-MODE.md`](docs/GOAL-MODE.md) · decisión: ADR-065.

### Un modelo barato para lo pequeño, chats que se archivan solos y un sonido
>
> *"Modelo barato para resúmenes y títulos, archivado automático y sonido"* — 2026-12-31

* **Títulos y resúmenes con otro modelo:** se elige en *Settings › Your agent*. Si ese modelo falla, el resumen lo escribe el del chat; nunca se pierde.
* **Archivar no es borrar:** los chats sin usar pasan al archivo tras los días elegidos. Los fijados, abiertos o en marcha se quedan, y cualquiera se recupera; si escribes en uno, vuelve solo.
* **Un sonido** cuando PiCode termina o necesita a la persona, también en los chats que no están a la vista. Se elige entre cinco (*"deja que ese sonido se pueda cambiar"*); de serie, la campanita.
* **Los tres vienen apagados.** Detalle: [`docs/AJUSTES.md`](docs/AJUSTES.md), S24.

### Todos los modelos auxiliares, y que hagan algo
>
> *"pues quiero todas o.o me gustaría que pudieramos añadirlas todas"* — 2026-12-31, sobre los modelos auxiliares de Hermes

* **Un modelo para todas las tareas pequeñas, y uno por tarea si se quiere:** *Settings › Your agent › Auxiliary models*.
* **Ninguno es un ajuste vacío:** cada uno cambia algo real en PiCode.
* **Los que gastan o comparten datos por su cuenta vienen apagados** y no siguen al modelo común: imágenes, búsquedas en la memoria, acciones delicadas, servidores MCP y tono de voz.
* **Lo que propone, se enseña antes:** no se guarda ni se instala nada sin un clic. Detalle: [`docs/HELPER-MODELS.md`](docs/HELPER-MODELS.md) · decisión: ADR-066.

### Aprender una skill de un chat
>
> *"Aprender una skill de un chat e importar desde Claude Code, Codex y Cursor"* — 2026-12-31

* **`/learn` y lo hecho en el chat pasa a ser una skill.** También en **+ › Learn a skill from this chat** y en el menú de *Skills*.
* **Se enseña antes:** el borrador se abre al lado y se puede cambiar. Se guarda para todos los proyectos o solo para este, y nunca sin un clic ni encima de otra.
* **Solo cuando se pide:** PiCode no crea skills por su cuenta. Detalle: [`docs/APRENDER-SKILLS.md`](docs/APRENDER-SKILLS.md) · decisión: ADR-067.

### Traerlo todo de otros programas
>
> *"añade más importas como hermes, zed, etc no?"* — 2026-12-31

* **De Claude Code, Codex, Cursor, Hermes, Zed, OpenCode, Gemini CLI, Windsurf y GitHub Copilot:** solo salen los que hay en el ordenador.
* **En *Settings › Import*,** cosa por cosa: instrucciones, skills, agentes, comandos y servidores MCP.
* **Nunca los inicios de sesión,** y lo que ya hay en PiCode se queda. El otro programa no se toca.
* **Un agente no gana permisos al llegar.** Detalle: [`docs/IMPORTAR.md`](docs/IMPORTAR.md) · decisión: ADR-068.

### Iniciar sesión en una web sin que PiCode lo vea
>
> *"Constrúyelo"* — 2027-01-01, sobre el inicio de sesión privado

* **PiCode lo pide, la persona entra:** una tarjeta en el chat con *Sign in* y *Not now* abre una pestaña privada. Al pulsar *Done*, PiCode sigue con la sesión ya iniciada.
* **Mientras tanto se queda sin navegador:** no puede leer esa pestaña ni ninguna otra.
* **Nunca pide ni guarda contraseñas,** y la pestaña no se abre si no hay nadie delante.
* **Se cierra la sesión** en *Settings › Tools*. 1Password y Bitwarden no están hechos. Detalle: [`docs/INICIOS-DE-SESION.md`](docs/INICIOS-DE-SESION.md) · decisión: ADR-070.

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
* **Desde el 2026-12-30** (ADR-063) también baja solo lo que cambió quien instaló PiCode o se saltó alguna versión, y viajan todas las piezas menos Electron; donde lo de abajo dice que no entran dependencias, pi o engram, manda esto.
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
* **El registro también va en español:** [`REGISTRO.md`](REGISTRO.md) está en la raíz, junto a este fichero, porque también son las palabras del dueño.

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

> 📜 Las entradas viven en [`REGISTRO.md`](REGISTRO.md), con las frases del dueño tal cual.

* **Las entradas nuevas van allí,** al final, con su fecha; nunca aquí. Este fichero se envía entero en cada petición de cualquier agente, y el registro ocupaba tres cuartas partes.
* **Si una frase del dueño es una regla que sigue valiendo,** se escribe en su sección de este fichero; en el registro solo queda la entrada.
* **No hace falta leerlo para trabajar.** Se busca en él (por fecha o por palabra) para saber cuándo o por qué cambió algo.
