# ✋ pi asks permission with a card

> *"Cuando me pida permiso para parar algo o hacer algo quiero que me salga un popup en el chat o algo como aquí y yo pueda aceptar, no aceptar o escribirle algo"* — 2026-12-04

Before, when pi needed permission (stopping a server, deleting something, a step it was not asked for), it wrote it in the text and ended its turn: you had to reply with a new message. Now it asks with a card in the chat and continues in the same turn with the answer.

## What the user sees

1. pi reaches a step that needs permission.
2. The chat shows a card with the action as a question (*Stop the Next dev server?*), the reason below and two buttons: **Allow** and **Don't allow**. You can also type an answer instead of clicking.
3. After answering, a line stays in the chat: *Allowed: …*, *Not allowed: …* or *You replied: …*, and pi keeps working without another message being needed.
4. Closing the card without answering counts as **no**.

## Inside

| Piece | Where |
| --- | --- |
| The `ask_permission` tool, when to use it and what is answered to pi | `extensions/picode/src/ask-permission.ts` |
| The question (the chat question card, the same as *New session*) and the line that stays | `extensions/picode/src/agent.ts` (`pushPermissionCard`) |
| Texts in the editor's language | `extensions/picode/src/new-session-offer-ui.ts` (`permissionLabels`) |
| Tests | `extensions/picode/test/ask-permission.test.ts` |

- pi decides when to ask: the tool description tells it to use it instead of ending with a written question. If a model still asks in text, that is tuned there.
- It does not replace gentle-pi's protections, which still ask on their own.

## pi's text without glued sentences

This also fixed sentences from the same response appearing glued together («…once it completes.ATW-53's manifest…»): each piece pi writes after using a tool now starts a new paragraph (`extensions/picode/src/answer-text.ts`).

## Chat-shaped answers

> *"y lo del texto tan crudo y plano?"* — 2026-12-04

pi wrote flat blocks of text because nobody told it the chat renders Markdown. Now each chat adds a short section to its instructions (`extensions/picode/src/chat-style.ts`): first the result in one sentence, short paragraphs, lists when there are several things, the important parts in **bold**, files and commands in code quotes, and one-line progress notes. It is a hint to the model, not a rule: each model follows it in its own way.
