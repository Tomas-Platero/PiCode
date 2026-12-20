# 🧭 A new session for a different task

> *"mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'"* — 2026-12-01

When mid-conversation you ask for something that has nothing to do with what was being done, pi doesn't just get on with it: it asks you where to do it, like the Claude Code desktop app. Decision: ADR-052 in [`DECISIONS.md`](DECISIONS.md).

## What the user sees

1. A new message asks for a different task ("by the way, can you update the README?").
2. The chat shows a card with the question and the task's short title: *“Update the README” sounds like a new task. Start it in a fresh session?*, with two buttons, **New session** and **Do it here**. The conversation waits for you to choose.
3. **New session** opens a new chat in front, in agent mode, and sends it a brief that pi wrote. That chat is its own session: it shows as a row in *Sessions* (in *Agent* and in *Editor*). In the previous chat there's *Moved to a new session: …* with the **Open the new session** button, and pi replies one line and stops. That conversation keeps all its context.
4. **Do it here** continues in the same chat; *Working on it here: …* stays and pi gets on with it.
5. If instead of pressing a button you write a reply, pi reads it and continues here.

## When it doesn't ask

- **The first message** in a conversation is never offered to another session.
- **Continuations, corrections, questions about what was done or the next step** of that work: never. In doubt, it stays here.
- **Once per message:** if it already asked, it won't ask again until your next message.
- **With the setting off:** *Settings › Chat and agent › Suggest new sessions for unrelated tasks* (`picode.chat.suggestNewSessions`). It ships **on**: the card only asks, nothing moves without your click and turning it off is a switch. It's read on every offer, so the change applies right away, including in open chats.

The first three rules are applied by the editor, not the model: even if pi asked for the card on a first message or twice in a row, it doesn't show.

## The brief is sent on its own

When you choose *New session* the brief is **sent**, not left written for you to send (unlike *Fix with pi* for issues). The user already said where the work goes with their click: a second click to send would only repeat the decision, and the new session would start stopped. That's what Claude Code does. *Fix with pi* still doesn't send because there the user hasn't decided anything yet about the issue's text.

## Inside

| Piece | Where |
| --- | --- |
| The `propose_new_session` tool, its rules (first message, once per message, setting) and what's answered to pi | `extensions/picode/src/new-session-offer.ts` |
| Card texts, reading the setting and calling the editor | `extensions/picode/src/new-session-offer-ui.ts` |
| The card left in the chat and the *Open the new session* button | `extensions/picode/src/agent.ts` (`pushNewSessionCard`) |
| Opening the new chat in agent mode and sending it the brief; bringing a chat to the front | `src/vs/workbench/contrib/picode/browser/picodeNewSessionOffer.ts` (`picode.chat.startSessionWithBrief`, `picode.chat.openSession`) |
| The setting and its row in *Chat and agent* | `picodeConfiguration.ts`, `settings/picodePreferencesPages.ts` |
| Tests | `extensions/picode/test/new-session-offer.test.ts` |

- The question is the one any pi extension uses (`ctx.ui.select`), which the chat already draws as a card with buttons; no other surface is needed.
- Whether it's the first message comes from pi session entries (`sessionManager.getBranch()`), so a conversation resumed from *Sessions* counts its earlier messages.
- The new chat starts while the previous one is still in its turn: multiple chats reply at the same time since ADR-043.

## What's left

- Measure live with several models how often it asks too much or too little. The rule is given to pi in the tool description; if a model asks too often, it's tuned there.
- The *What's New* web page is written with the release.
