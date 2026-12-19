# 🎛️ Panel de control

> *"vamos a construir un panel de control de windows con todos los datos que podamos mostrar de picode. Procesos, datos de tokens, etc"* · *"Pi-sessions mira este package para parte del panel de control"* → *"Úsalo como inspiración y empieza a construirlo"* — 2026-12-18

Una página que dice cómo va PiCode en este equipo: qué está funcionando y cuánto gasta, los tokens y el coste del chat, y cuánto queda del plan. Como la página *Changes*, puede salir a su propia ventana flotante (**New Window**).

## Qué enseña

| Sección | Qué hay |
| --- | --- |
| **Overview** | Cuatro cifras (qué corre, tokens y coste del chat, plan) y los programas más activos. |
| **Running now** | La lista completa, con logo o icono: cada proceso del editor (ventana, extensiones, gráficos, red, terminales, servidores de lenguaje con el nombre de su extensión) con su número de proceso, procesador y memoria; el agente, el motor de memoria, las herramientas conectadas (también las que no corren) y los trabajos en segundo plano; los plugins del agente y las extensiones (integradas y propias) con versión y tamaño en disco. Botones Todo, En marcha, Herramientas, Plugins, Extensiones e Integradas con su cuenta, un buscador por nombre y cada columna ordenable de mayor a menor con un clic (otro la invierte). |
| **Tokens and cost** | Enviados, escritos, leídos de la caché y guardados en ella, el contexto en uso y el coste. Solo del chat en el que estás. |
| **Plan limits** | Cada ventana de cada plan, con su barra y cuándo se restablece. |

**El robot de arriba dice cómo va todo:** descansa (nada corre), trabaja (algo corre; la antena late más deprisa) o se agita si alguna ventana del plan pasa del 80 %. Con *Reduce motion* queda quieto.

## De dónde salen los datos

- **Cifras del chat y planes:** el mismo comando que ya lee *Status* (`picode.setup.status`). Nada nuevo.
- **Programas:** `extensions/picode/src/control-panel.ts`. Lista **solo los descendientes del proceso principal del editor** (nunca un programa ajeno), con una sola consulta a Windows (`Get-CimInstance Win32_Process`, ~0,5 s) o `ps` fuera de Windows. El procesador es la diferencia entre dos lecturas del tiempo usado, así que la primera lectura marca 0 %.
- **Plugins y extensiones:** `picode.controlPanel.parts` lee los paquetes del perfil (versión y tamaño en disco) y las extensiones del editor. Corren dentro del agente o del editor, así que no tienen procesador ni memoria propios; el guion lo explica al pasar el ratón.
- **Parar:** `picode.controlPanel.stop` repite la lista y rechaza cualquier número que no esté en ella; el editor y los programas sin clasificar nunca se pueden parar desde aquí.
- **Cuándo se refresca:** cada 5 s mientras la página se ve, sin lanzar una lectura encima de otra, y sin redibujar si nada cambió.

## Qué se tomó de `pi-sessions`

Solo ideas, no el paquete: su tablero *Handoffs* (estado, antigüedad y acciones de parar por fila) inspira *Running now*, y su índice local de sesiones queda para una pestaña *Sessions* con búsqueda. No se instala: choca con los subagentes de Gentle y pi-intercom, lanza subagentes en ventanas de tmux/Herdr (no encaja en Windows) y los arranca como de confianza.

## Dónde está

- **Agent:** fila *Control panel* en la columna de sesiones, bajo *Memory*.
- **Los dos diseños:** menú *Help › Control Panel* y la paleta (*PiCode: Show Control Panel*).
- **Editor:** además, su icono (el cuadro de mandos) en la barra de la izquierda; con la página cerrada, la columna ofrece un botón *Show Control Panel*.
- **Debug también flota:** la página *Debug* lleva *New Window* en sus controles, con el mismo mecanismo.

## Pruebas

- `extensions/picode/test/control-panel.test.ts` (entra en `npm run test:connector`): nombres de programas, raíz del editor, solo descendientes, qué se puede parar, lecturas de Windows y `ps`, y el cálculo del procesador.
- `src/vs/workbench/contrib/picode/browser/test/picodeControlPanelData.test.ts`: ánimo del robot, ventana más apretada del plan y formato de tiempos, tamaños y tokens.

## Si una actualización falla

El aviso de PiCode ofrece *Copy details* y *Report on GitHub*: copian o abren una incidencia con el mensaje, la versión y la plataforma, sin rutas, cuentas ni texto de chats. Si una actualización anterior sigue esperando a que un chat la confirme, el aviso lo dice con esas palabras.

## Pendiente

- Tokens y coste **del día y por modelo** (hoy solo el chat actual): hace falta sumar las conversaciones del perfil.
- Pestañas *Memory*, *Connections* y *Health*, y *Sessions* con búsqueda.
