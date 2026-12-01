# 🧭 Sesión nueva para una tarea distinta

> *"mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'"* — 2026-12-01

Cuando a mitad de una conversación pides algo que no tiene que ver con lo que se estaba haciendo, pi no se pone con ello sin más: te pregunta dónde hacerlo, como la app de escritorio de Claude Code. Decisión: ADR-051 en [`DECISIONS.md`](DECISIONS.md).

## Qué ve el usuario

1. Un mensaje nuevo pide una tarea distinta («por cierto, ¿puedes actualizar el README?»).
2. El chat enseña una tarjeta con la pregunta y el título corto de la tarea: *“Update the README” sounds like a new task. Start it in a fresh session?*, con dos botones, **New session** y **Do it here**. La conversación espera a que elijas.
3. **New session** abre un chat nuevo delante, en modo agente, y le envía un breve que escribió pi. Ese chat es su propia sesión: sale como fila en *Sessions* (en *Agent* y en *Editor*). En el chat de antes queda *Moved to a new session: …* con el botón **Open the new session**, y pi responde una línea y se para. Esa conversación conserva todo su contexto.
4. **Do it here** sigue en el mismo chat; queda *Working on it here: …* y pi se pone con ello.
5. Si en lugar de pulsar un botón escribes una respuesta, pi la lee y sigue aquí.

## Cuándo no pregunta

- **El primer mensaje** de una conversación nunca se ofrece a otra sesión.
- **Continuaciones, correcciones, preguntas sobre lo hecho o el siguiente paso** de ese trabajo: nunca. Ante la duda, se queda aquí.
- **Una sola vez por mensaje:** si ya preguntó, no vuelve a preguntar hasta tu siguiente mensaje.
- **Con la opción apagada:** *Settings › Chat and agent › Suggest new sessions for unrelated tasks* (`picode.chat.suggestNewSessions`). Viene **encendida**: la tarjeta solo pregunta, nada se mueve sin tu clic y apagarla es un interruptor. Se lee en cada oferta, así que el cambio vale al momento, también en chats abiertos.

Las tres primeras reglas las aplica el editor, no el modelo: aunque pi pidiera la tarjeta en un primer mensaje o dos veces seguidas, no sale.

## El breve se envía solo

Al elegir *New session* el breve se **envía**, no se deja escrito para que lo mandes tú (al contrario que *Fix with pi* de las incidencias). El usuario ya dijo dónde va el trabajo con su clic: un segundo clic para enviar solo repetiría la decisión, y la sesión nueva empezaría parada. Es lo que hace Claude Code. *Fix with pi* sigue sin enviar porque ahí el usuario aún no ha decidido nada sobre el texto de la incidencia.

## Por dentro

| Pieza | Dónde |
| --- | --- |
| La herramienta `propose_new_session`, sus reglas (primer mensaje, una vez por mensaje, ajuste) y lo que se le contesta a pi | `extensions/picode/src/new-session-offer.ts` |
| Textos de la tarjeta, lectura del ajuste y llamada al editor | `extensions/picode/src/new-session-offer-ui.ts` |
| La tarjeta que queda en el chat y el botón *Open the new session* | `extensions/picode/src/agent.ts` (`pushNewSessionCard`) |
| Abrir el chat nuevo en modo agente y enviarle el breve; traer un chat al frente | `src/vs/workbench/contrib/picode/browser/picodeNewSessionOffer.ts` (`picode.chat.startSessionWithBrief`, `picode.chat.openSession`) |
| El ajuste y su fila en *Chat and agent* | `picodeConfiguration.ts`, `settings/picodePreferencesPages.ts` |
| Pruebas | `extensions/picode/test/new-session-offer.test.ts` |

- La pregunta es la de cualquier extensión de pi (`ctx.ui.select`), que el chat ya pinta como tarjeta con botones; no hace falta otra superficie.
- Saber si es el primer mensaje sale de las entradas de la sesión de pi (`sessionManager.getBranch()`), así que una conversación retomada desde *Sessions* cuenta sus mensajes de antes.
- El chat nuevo arranca mientras el de antes sigue en su turno: varios chats responden a la vez desde ADR-043.

## Lo que queda

- Medir en vivo con varios modelos cuántas veces pregunta de más o de menos. La regla se le da a pi en la descripción de la herramienta; si un modelo pregunta demasiado, se afina ahí.
- La página de la web de *What's New* se escribe con la release.
