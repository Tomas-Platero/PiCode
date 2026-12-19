# 🖥️ Control del PC

> Propuesto y construido el 2026-12-18 (fases 1 a 3; la fase 0 se hizo con el ayudante propio, sin programas de terceros). Origen: «Oye picode podría controlar el pc? como lo haces tú».

**Gratis para todos** (decidido el 2026-12-18: «será algo gratuito»).

## Qué sería

PiCode mira la pantalla, decide y actúa (clic, escribir, teclas) en otras aplicaciones de Windows, y vuelve a mirar para comprobar.

## Frenos (van en la primera versión, no después)

* 🔒 **Apagado de serie.** Se enciende en *Settings*.
* ✅ **Permiso por aplicación,** con una tarjeta en el chat. No se recuerda entre conversaciones salvo que la persona lo pida.
* 🟦 **Se ve cuándo actúa:** un marco azul rodea la pantalla que se está usando, con una barra arriba que dice en qué ventana (pedido el 2026-12-18: «haz que como aquí un borde en la pantalla que se está usando diga que se está usando»).
* 🛑 **Parar siempre a la vista:** botón flotante y atajo global. Si la persona mueve el ratón, PiCode se detiene.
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
