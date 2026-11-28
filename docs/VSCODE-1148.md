# VS Code 1.147–1.148 en PiCode

Lo que PiCode trae de VS Code 1.147 y 1.148 y las ideas de Copilot que se adaptan al chat de pi.
Rama: `experimental`. Cada pieza va en su propio commit. Pruebas: `node --test` en el conector y
`node --test` sobre lo compilado en `out/` para el editor.

## Specs

- **S1** · *"revisa actualizaciones de vscode que podamos añadir"* · *"de copilot revisa ideas para nuestro vscode y esas cosas"* · *"haz todo"* (2026-11-28). Todas las piezas de la lista que se le enseñó al dueño:
- **S2 · A** — El editor declara VS Code 1.148.0.
- **S3 · B** — Marcar una imagen antes de enviarla: recortar, flechas, recuadros y texto.
- **S4 · C** — El equipo no se duerme mientras pi trabaja.
- **S5 · D** — Navegador integrado: abrir cualquier enlace en él, quitar el oscurecimiento, elegir el agente de usuario y entrar en webs con usuario y contraseña del navegador (HTTP Basic).
- **S6 · E** — Botón **+** en la barra de pestañas para crear un fichero, un Markdown o una pestaña del navegador.
- **S7 · 1** — Enviar más tarde: programar un mensaje para una hora, desde el botón de enviar o pidiéndoselo a pi.
- **S8 · 2** — Borradores: mensajes sin enviar de sesiones nuevas, guardados en la columna de sesiones.
- **S9 · 3** — Bandeja de atención: las sesiones que te esperan arriba, marcarlas como vistas, y vuelven si hay novedades.
- **S10 · 4** — Adjuntar al chat la captura de otra ventana del equipo.
- **S11 · 5** — Contraseñas en el chat: cuando un comando de pi pide `sudo`, `ssh` o `git`, se pide en el chat y no llega al modelo.
- **S12 · 6** — Respuestas con gráficos: tablas, barras y cifras dibujadas en el chat con los colores del tema.
- **S13 · 7** — Tareas automáticas: pi hace algo solo cada cierto tiempo.

## Tasks

| Id | Specs | Ruta | Estado | Commit |
|---|---|---|---|---|
| T1 | S2 | inline | hecho | `eeb34fce` |
| T2 | S4 | inline | hecho | `55301478` |
| T3 | S5 | inline | hecho | `03803e16` |
| T4 | S6 | inline | hecho | `d0b13a34` |
| T5 | S3, S10 | inline | hecho | `cc157f2c` |
| T6 | S7, S13 | inline | hecho | `dbef311d` |
| T7 | S8, S9 | inline | hecho | `692cc6a6` |
| T8 | S11 | inline | hecho | `ad87817d` |
| T9 | S12 | inline | hecho | `e74a1519` |

## Log

- **L1** (2026-11-28) · *"haz todo"*, sobre la lista de ideas de VS Code 1.147–1.148 y de Copilot.
- **L2** · T1: la API estable es idéntica en 1.146.0, 1.147.0 y 1.148.0 (misma MD5); solo cambia el número (ADR-016).
- **L3** · T2: `picode.chat.keepAwake` (*When plugged in* de serie, *Always*, *Never*), en *Settings › Chat and agent*. Mantiene el equipo sin suspenderse mientras pi responde, tiene mensajes en cola o trabajos en segundo plano (lo mismo que enseña la pastilla de estado), y lo suelta un minuto después de acabar. La pantalla puede apagarse. A diferencia de VS Code, no sigue con la ventana cerrada: pi vive en la ventana. Regla probada en `picodeKeepAwakeData.test.ts`.
- **L4** · T3, navegador integrado:
  - `workbench.browser.dimOnOverlay`: portado de VS Code (#347490); los avisos siguen oscureciendo.
  - `workbench.browser.userAgent`: portado de 919bd411d0; la emulación de dispositivo sigue mandando.
  - El navegador integrado como destino de `workbench.externalUriOpeners` (`"*.contoso.com": "workbench.integratedBrowser"`): solo se usa donde el ajuste lo nombra.
  - Inicio de sesión HTTP Basic, hecho por PiCode y no portado (el de VS Code va con su sistema de diálogos, #349555): una tarjeta sobre la página pausada pide usuario y contraseña, que van solo a ese sitio y no se guardan. Cerrar la página o cancelar responde «no» al sitio.
- **L5** · T4: el botón de VS Code (#347851 y siguientes) se apoya en `editorAddTabControl`, que vino con su ventana de agentes y no está en el árbol. PiCode pone su propio **+** en la barra de cada grupo (`picodeNewTabButton.ts`): un botón dividido que repite la última opción y despliega *New Text File*, *New Markdown Document*, *New Browser Tab* y *New Chat in a Tab*. Se oculta con `picode.editor.newTabButton` (*Settings › Editor › Editing*).
- **L6** · T5: el visor de imágenes gana **Mark up** (`D`): flecha (`A`), recuadro (`B`), lápiz (`P`) y texto (`T`) en seis colores, con trazo proporcional al tamaño de la imagen; cada marca es un cambio que *Undo* deshace. Una imagen adjunta en el cuadro del chat se abre en el visor al pulsarla, y **Use in chat** (`Ctrl+Enter`) pone la versión marcada en su lugar. *Add Context › Screenshot of Another Window* abre una rejilla con la vista previa de las ventanas de otras apps (las de PiCode no salen) y adjunta la elegida a tamaño completo (`getAppWindows` / `captureAppWindow` del servicio nativo).
- **L7** · T6, enviar más tarde y automatizaciones (`picodeScheduler.ts`, reglas en `picodeScheduleData.ts` con sus pruebas):
  - Un reloj junto al botón de enviar abre *Send later*. Ahí eliges cuándo (en 10 minutos, en una hora, mañana a las 9:00, o fecha y hora), si se repite (cada hora, día o semana), cuándo termina y dónde: este chat o uno nuevo cada vez.
  - *Scheduled Messages and Automations* (paleta) lista lo que espera y lo automático, con *Send now*, *Pause* y *Delete*.
  - pi tiene la herramienta `schedule_message` (`schedule-tool.ts`), así que «revisa el build en 10 minutos» lo programa él mismo.
  - Se guarda solo en este equipo, para que otro no lo envíe dos veces. Si el chat está respondiendo, el mensaje espera su turno. Lo que venció con PiCode cerrado sale una vez al abrirlo, y una automatización no recupera las ejecuciones perdidas.
  - No despierta un equipo dormido.
- **L8** · T7 (`picodeAgentInbox.ts`, reglas en `picodeInboxData.ts` con sus pruebas), dos secciones arriba de la columna de sesiones del diseño *Agent*. Cada una se oculta si está vacía.
  - **Needs attention**: las sesiones que te esperan, las más recientes primero. Son las que tienen una pregunta, siguen trabajando o tienen una respuesta sin leer. El ojo las marca como vistas, y vuelven si hay novedades.
  - **Drafts**: lo que dejaste escrito en un chat nuevo sin enviar se guarda al salir de ese chat. Abrirlo crea un chat nuevo con el texto listo para enviar. Se guardan hasta 20, sin adjuntos.
  - VS Code añade filtros por espacio de trabajo y entorno: aquí no hacen falta, porque la columna ya es de la ventana.
- **L9** · T8, contraseñas para los comandos de pi (`askpass.ts`, `askpass/`):
  - Cuando `git`, `ssh` o `sudo -A` piden una contraseña, una frase de paso o un sí/no, llaman a un ayudante. El ayudante se lo pregunta a la ventana por un canal local: una tubería con nombre aleatorio y un código de 32 bytes que se compara en tiempo constante.
  - La ventana pregunta en un cuadro del editor, oculto si es secreto, y la respuesta va solo a ese programa: ni pi, ni el modelo, ni el chat, ni el registro.
  - Cancelar hace fallar el comando en vez de darle una contraseña vacía.
  - Se apaga con `picode.chat.askForPasswords` y se aplica al recargar.
  - Probado de punta a punta con el ayudante real (código correcto, código erróneo y cancelación) y con `git credential fill` en Windows a través del `.cmd`.
  - Riesgo: item 2 (credenciales).
  - Límite: `sudo` solo usa el ayudante con `-A`, igual que en VS Code.
- **L10** · T9, gráficos y cifras en las respuestas:
  - pi escribe un bloque ` ```picode-visual ` con JSON y el chat lo dibuja con los colores del tema (`picodeChatVisual.ts`). Puede llevar cifras en recuadros, etiquetas, barras, tabla y apartados desplegables, con tono bueno, malo, aviso o neutro.
  - Mientras llega la respuesta, el bloque dice «Dibujando…».
  - Si no se puede leer, se enseña como texto. El botón de código enseña lo que escribió pi.
  - El chat tiene un registro pequeño de bloques que se dibujan solos (`chatNativeCodeBlocks.ts`), para no depender de PiCode.
  - La skill `chat-visuals` enseña a pi cuándo usarlo y le prohíbe inventar datos.
  - Las reglas de lectura están en `picodeChatVisualData.ts`, con sus pruebas.
  - VS Code tiene además vistas HTML: no se traen, porque las tablas y las barras cubren lo que pide el dueño sin abrir HTML ajeno en el chat.
- **L11** · Cierre: las nueve piezas están hechas y cada una tiene su commit. Pasan las pruebas del conector y las de las reglas del editor, los tipos están limpios y las comprobaciones de idiomas y documentación pasan. Falta probarlo en una build. *What's New* y el README se escriben al sacar la release.
