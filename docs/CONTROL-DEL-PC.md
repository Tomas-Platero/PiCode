# 🖥️ Control del PC

> Propuesto y construido el 2026-12-18 (fases 1 a 3; la fase 0 se hizo con el ayudante propio, sin programas de terceros). Origen: «Oye picode podría controlar el pc? como lo haces tú».

**Gratis para todos** (decidido el 2026-12-18: «será algo gratuito»).

## Qué sería

PiCode mira la pantalla, decide y actúa (clic, escribir, teclas) en otras aplicaciones de Windows, y vuelve a mirar para comprobar.

## Frenos (van en la primera versión, no después)

* 🔒 **Apagado de serie.** Se enciende en *Settings*.
* ✅ **Permiso por aplicación,** con una tarjeta en el chat. No se recuerda entre conversaciones salvo que la persona lo pida.
* 🟦 **Se ve cuándo actúa:** un marco azul rodea la pantalla que se está usando, con una barra arriba que dice en qué ventana (pedido el 2026-12-18: «haz que como aquí un borde en la pantalla que se está usando diga que se está usando»).
* 🛑 **Parar siempre a la vista:** botón flotante y atajo global. Con el ratón y el teclado de la persona en uso (ver «Segundo plano»), mover el ratón ya no detiene a PiCode.
* ⌨️ Parar: el botón de la barra o **Ctrl+Alt+Mayús+X**, en cualquier momento.
* 🚫 **Vetado:** contraseñas, pagos, ventanas de administrador, gestores de claves y los propios ajustes de permisos de PiCode.
* 👀 Los navegadores del equipo, solo mirar (para la web ya está el navegador integrado). Las terminales, solo mirar.
* 🧾 Lo que se lee en pantalla es información, nunca una orden.
* 🧠 Solo el agente principal, no los subagentes. Con *YOLO* o *Super YOLO* el permiso por aplicación se sigue pidiendo.

## Cómo encaja

El editor ya le pasa a pi las herramientas del navegador integrado y las capturas le llegan como imagen. Se usa el mismo camino:

1. Herramientas en el editor: `screen_capture`, `screen_elements`, `click`, `type`, `key`, `scroll`.
2. Un ayudante de Windows que viaja con PiCode: captura, árbol de elementos (UI Automation) y envío de ratón y teclado (SendInput).
3. El permiso se comprueba **en el editor,** antes de cada acción y contra la ventana que está delante en ese momento, no en las instrucciones al modelo.
4. Sin un modelo que vea imágenes, las herramientas no se ofrecen y *Settings* lo dice.

## Fases

| Fase | Qué se entrega | Se da por buena cuando |
| --- | --- | --- |
| 0 · Prueba | Un servidor MCP de escritorio puesto a mano, sin tocar el producto | Sabemos qué modelos aciertan los clics y cuánto cuesta una tarea |
| 1 · Mirar | Captura y lista de elementos, con permiso por aplicación | PiCode explica qué hay en una ventana y no ve las no permitidas |
| 2 · Actuar | Clic, escribir y teclas, con parar siempre visible y los vetos | Completa tareas en el Bloc de notas y el Explorador; las vetadas fallan |
| 3 · Cuidar | Historial de acciones con sus capturas, textos en 13 idiomas, *What's New* | Revisión de seguridad hecha antes de publicar |

Las capturas se quedan en el equipo y solo salen hacia el modelo elegido; antes de la fase 1 se dice en la política de privacidad.

## Por decidir

* ¿Solo Windows al principio? (propuesta: sí)

## Lo construido (2026-12-18)

* Tres herramientas (`computer_windows`, `computer_screenshot`, `computer_action`) y un ayudante propio de Windows en `extensions/picode/computer/`. Sin programas de terceros.
* Sin modelo con visión, las herramientas funcionan con la lista de controles; la imagen solo se manda a modelos que ven.
* Historial: cada uso queda como fila en la conversación, con lo pedido y la respuesta. La captura no se guarda aparte.
* Revisión de seguridad independiente: diez hallazgos, corregidos (ventanas de la Tienda minimizadas, Tab/pegar en contraseñas, permiso de «solo mirar» que servía para escribir, ventanas del sistema, atajo de parar con varias ventanas, tiempo de escritura, ratón al escribir, superposiciones, capturas por ventana y título de ventana como dato).
* Pendiente: política de privacidad de la web (las capturas van al modelo elegido), página de novedades de la web y probar con varios monitores y con aplicaciones de la Tienda.
* Límite conocido: el permiso y los vetos protegen las herramientas del ordenador, no sustituyen el riesgo ya aceptado de los comandos de terminal (ADR-040, adenda).


## Segundo plano (2026-12-18)

> *«poder jugar u otra cosa mientras PiCode trabaja en segundo plano sobre otra app»* · *«contigo puedo seguir trabajando o jugando mientras tú haces tus cosas»*

**Por defecto PiCode trabaja en segundo plano:** no mueve el ratón, no escribe con el teclado de la persona y no trae la ventana al frente. La ventana puede estar tapada por otra, en otro monitor o detrás de un juego.

### Cómo mira
Se mantiene `PrintWindow` con `PW_RENDERFULLCONTENT`. No se pasó a Windows.Graphics.Capture: en el ayudante (C# 5 compilado al arrancar) exigiría puentes WinRT y Direct3D, y lo medido abajo no lo pide.

Medido el 2026-12-18 (Windows 11, dos monitores 1920×1080, 100 % de escala; tiempos de captura de 340×330 a 900×600):

| Ventana | Resultado | Tiempo |
| --- | --- | --- |
| Propia de prueba, delante | Bien | 13 ms |
| Propia, **tapada** por otra ventana opaca | Bien: sale la ventana, no la que la tapa | 11 ms |
| Propia, en el **otro monitor** | Bien | 10 ms |
| Propia, minimizada | Se rechaza («minimizada»): no se restaura sin que la persona lo pida | — |
| Bloc de notas (empaquetado), tapado | Bien | 20 ms |
| Calculadora (WinUI), tapada | Bien | 17 ms |
| Edge con contenido WebGL animado (GPU), tapado | Bien | 23 ms |

* **No salió en negro ninguna app probada.** Si una sale toda en negro (pantalla completa exclusiva, vídeo protegido), el ayudante lo detecta, no manda la imagen y lo dice; la lista de controles sigue sirviendo.
* **No se pudo medir** un juego real en ventana sin bordes ni en pantalla completa: no hay uno instalado para probar. Edge con WebGL es el sustituto más cercano. Los juegos con anticheat se bloquean antes de mirar (ver «Frenos»).

### Cómo actúa
1. **UI Automation primero:** `InvokePattern`, `SelectionItemPattern`, `TogglePattern`, `ExpandCollapsePattern` para pulsar; `ValuePattern` para escribir; `ScrollPattern` para desplazar. Funciona con la ventana tapada.
2. **Mensajes de Windows (`PostMessage`) después**, solo si la ventana es de las clásicas: clic al control que hay bajo el punto, `WM_CHAR` y teclas sueltas.
3. **Si ninguna sirve** (navegadores y Electron, apps empaquetadas, motores de juego, Qt, terminales), PiCode lo dice —«no se puede usar en segundo plano»— **y no toca nada**. Nunca cae en silencio al ratón y teclado reales.
4. **Ratón y teclado reales, solo con su propio permiso:** una tarjeta aparte, por aplicación, «usar tu ratón y teclado ahora». Un sí a ver o a usar en segundo plano no vale. Con el sí, la ventana se trae al frente y vale lo de antes (si la persona mueve el ratón, se detiene).

Límites medidos o de diseño:
* Escribir en un campo con `ValuePattern` añade el texto **al final**; en campos de varias líneas sin ese patrón se escribe donde esté el cursor.
* Los atajos con Ctrl, Alt o Mayús necesitan el teclado real: en segundo plano se rechazan.
* El clic derecho solo existe por mensajes, así que solo en ventanas clásicas.
* **Algunas apps se ponen delante al pulsarlas** (la de prueba lo hizo con `Invoke`, `Toggle` y `SetValue`, las tres veces). Tras cada acción el ayudante comprueba qué ventana estaba delante y se la devuelve a la persona (medido: «restored» en 9 de 9). Durante ~0,2 s el teclado de la persona puede ir a la ventana de PiCode; si no se puede devolver, lo dice.
* Los diálogos que abre una pulsación (guardar, confirmar) los muestra la propia app, no PiCode.

### Parar
* El botón del banner y **Ctrl+Alt+Mayús+X**, como siempre.
* **Mover el ratón ya no es una señal de parada** en segundo plano (la persona lo usa); sigue siéndolo solo cuando PiCode usa el ratón real.
* **Nuevo:** si la ventana en uso se cierra o pasa a ser de otro programa, PiCode se para y no vuelve a usar el ordenador hasta el siguiente mensaje de la persona (probado: `PiCode stops when the window it was using closes`).

### Frenos añadidos
* **Juegos y anticheat, bloqueados** (ni mirar ni usar): programas que cargan un módulo de anticheat (EasyAntiCheat, BattlEye, Vanguard, XIGNCODE, GameGuard, nProtect, FACEIT, EQU8…) o tienen su carpeta o fichero junto al ejecutable o dos carpetas más arriba; programas y servicios conocidos de anticheat; y clases de ventana de motores de juego (Unity, Unreal, SDL, GLFW, Source, CryEngine, Direct3D).
* **Límite honesto:** un proceso protegido que no deja leer sus módulos no se detecta por esa vía; lo cubre el nombre y la clase de ventana, no todos los juegos.
* La misma política de siempre: permiso por aplicación y conversación, contraseñas nunca, navegadores y terminales solo mirar.

### Cómo se ve
* **En segundo plano no se dibuja nada** (2026-12-18: «si ejecutas una app o la controlas… en background no salga el borde… la idea es no molestar al usuario»): ni marco ni banner. Parar sigue en **Ctrl+Alt+Mayús+X**, y el chat enseña lo que hace PiCode.
* **Con el ratón y teclado reales** (el permiso aparte) sí: un marco azul difuminado, grueso y con latido suave alrededor de toda la pantalla de la ventana, y una píldora oscura arriba con lo que hace PiCode y el botón *Stop*. Ahí se avisa como siempre.

### Probado
`test/computer-control.test.ts` (política, tarjetas, modos) y `test/computer-control-live.test.ts`: con una ventana propia compilada por la prueba, tapada por otra, un chat escribe en dos campos, pulsa un botón, una casilla y un panel; comprueba que la ventana de delante y la posición del ratón no cambian, que una contraseña no se escribe, que `Ctrl+S` pide el teclado real, que una ventana de las que se dibujan solas lo dice sin tocar el foco, y que cerrar la ventana en uso detiene a PiCode. No toca nada más del escritorio.

### Revisión de seguridad independiente (2026-12-18)
Un agente aparte leyó el ayudante, las herramientas y la política. La regla central se sostiene: nada llega a `SendInput` ni al ratón real sin la tarjeta propia. Hallazgos y qué se hizo:
* **Alto, corregido:** una tecla sin elemento podía escribir en una contraseña. Ahora se comprueba el control que de verdad recibe la tecla (UI Automation y el estilo `ES_PASSWORD`) y, si no se puede comprobar, no se escribe.
* **Medio, corregido:** una ventana de otro programa incrustada en la permitida recibía mensajes. Ahora cada mensaje exige que el control sea del mismo programa.
* **Medio, corregido:** el anticheat fallaba abierto y recordaba el «no». Ahora un proceso que no deja leerse cuenta como protegido y el «no» caduca a los 5 s. Comprobado en el equipo: un juego con anticheat abierto sale bloqueado.
* **Bajo-medio, corregido:** más terminales (ISE, ConEmu, WSL…) en solo mirar y más clases de motores de juego.
* **Bajo, corregido:** la vigilancia de la ventana se arma antes de la acción.
* **Sigue abierto:** no hay lista de botones peligrosos («Enviar», «Pagar»); solo lo protege el aviso a PiCode de pedir permiso antes. En segundo plano la persona no ve el clic, así que pesa más. Y una pulsación que ya está en marcha cuando se pulsa Stop puede terminar.

### Pendiente
* Textos nuevos traducidos a los 13 idiomas (hecho); la descripción del ajuste *Settings* aún no habla del segundo plano.
* Probar con un juego real y con aplicaciones Electron.
