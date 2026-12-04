# ✋ pi pide permiso con una tarjeta

> *"Cuando me pida permiso para parar algo o hacer algo quiero que me salga un popup en el chat o algo como aquí y yo pueda aceptar, no aceptar o escribirle algo"* — 2026-12-04

Antes, cuando pi necesitaba permiso (parar un servidor, borrar algo, un paso que no se le pidió), lo escribía en el texto y terminaba su turno: había que contestar con un mensaje nuevo. Ahora pregunta con una tarjeta en el chat y sigue en el mismo turno con la respuesta.

## Qué ve el usuario

1. pi llega a un paso que necesita permiso.
2. El chat enseña una tarjeta con la acción como pregunta (*Stop the Next dev server?*), el motivo debajo y dos botones: **Allow** y **Don't allow**. También se puede escribir una respuesta en lugar de pulsar.
3. Al contestar queda una línea en el chat: *Allowed: …*, *Not allowed: …* o *You replied: …*, y pi sigue trabajando sin que haga falta otro mensaje.
4. Cerrar la tarjeta sin contestar cuenta como **no**.

## Por dentro

| Pieza | Dónde |
| --- | --- |
| La herramienta `ask_permission`, cuándo usarla y lo que se le contesta a pi | `extensions/picode/src/ask-permission.ts` |
| La pregunta (la tarjeta de preguntas del chat, la misma de *New session*) y la línea que queda | `extensions/picode/src/agent.ts` (`pushPermissionCard`) |
| Textos en el idioma del editor | `extensions/picode/src/new-session-offer-ui.ts` (`permissionLabels`) |
| Pruebas | `extensions/picode/test/ask-permission.test.ts` |

- pi decide cuándo preguntar: la descripción de la herramienta le dice que la use en vez de terminar con una pregunta escrita. Si un modelo sigue preguntando en el texto, se afina ahí.
- No sustituye a las protecciones de gentle-pi, que siguen preguntando por su cuenta.

## Texto de pi sin pegar

Con esto se arregló también que las frases de una misma respuesta salieran pegadas («…once it completes.ATW-53's manifest…»): cada trozo que pi escribe después de usar una herramienta empieza ahora un párrafo nuevo (`extensions/picode/src/answer-text.ts`).

## Respuestas con forma de chat

> *"y lo del texto tan crudo y plano?"* — 2026-12-04

pi escribía bloques de texto planos porque nadie le decía que el chat pinta Markdown. Ahora cada chat le añade una sección corta a sus instrucciones (`extensions/picode/src/chat-style.ts`): primero el resultado en una frase, párrafos cortos, listas cuando hay varias cosas, lo importante en **negrita**, ficheros y comandos entre comillas de código, y notas de progreso de una línea. Es una indicación al modelo, no una regla: cada modelo la sigue a su manera.
