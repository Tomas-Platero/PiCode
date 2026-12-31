# Goal mode

> *"Haz el paso 4 y luego detente: Modo objetivo: límite de pasos, pausa y parada, sin publicar ni borrar solo"* — 2026-12-31

Write `/goal` and what you want done, and PiCode keeps working in that chat until it is done. It also starts
from **+ › Set a goal** in the chat box.

## What you see

A bar over the chat box shows the goal, the step it is on and its buttons.

| State | When | Buttons |
| --- | --- | --- |
| Step 12 of 50 | It is working | Pause, Stop |
| Pausing after this step | Pause was pressed | Stop |
| Paused | After a pause, the chat's own Stop button, an error that didn't recover, or closing PiCode | Continue, Stop |
| Reached 50 steps | The limit | Continue (as many steps again), Stop |
| Needs you | Only the person can unblock it | Continue, Stop |
| Not making progress | Three rounds in a row without an action | Continue, Stop |
| Done | It says it is met and how it checked | Dismiss |

- **A step** is one answer of the model with the actions it takes. The limit is in **Settings › Chat › Goal step
  limit** (`picode.chat.goalSteps`: 25, 50, 100 or 200; 50 to start with). Steps taken by the agents it starts
  don't count.
- **Pause** lets the step end. **Stop** ends the goal at once; the work already done stays.
- **Writing while it works** is fine: the message goes in when the step ends, and the goal carries on with it.
- The same can be typed: `/goal continue`, `/goal pause`, `/goal stop`. `/goal` alone shows where it is.
- Starting a goal leaves plan mode.

## It never publishes or deletes on its own

While a goal runs, these ask in the chat every time (*Allow once* / *Don't allow*), whatever the chat's
permission level:

- **Publish or send:** `git push`, pull requests and releases, publishing packages, deploys, web requests that
  change something outside this computer, copying to other machines, and connected apps that send or change
  things.
- **Delete or discard:** deleting files, discarding uncommitted changes, deleting branches, databases, containers
  or things in connected apps.

If nobody can be asked, the action isn't run. The agents a goal starts can't ask, so they never run these: they
leave them to the main chat. Local commits don't ask.

**The limit of this protection:** it reads the command, not what a program does inside. A script that deletes or
publishes under an ordinary name isn't recognised. Neither is overwriting a file, which PiCode's own undo covers.
It prevents accidents; it is not a sandbox.

## Inside

| Piece | Where |
| --- | --- |
| Loop, states, limit and the `goal_update` tool | `extensions/picode/src/goal-mode.ts` |
| What counts as publishing or deleting | `extensions/picode/src/goal-guard.ts` |
| Commands and texts | `extensions/picode/src/goal-mode-ui.ts` |
| `/goal` in the chat | `extensions/picode/src/agent.ts` |
| Guard inside subagents (`PICODE_GOAL_RUNNING`) | `extensions/picode/src/subagent-model-fallback.ts` |
| The bar | `src/vs/workbench/contrib/picode/browser/picodeChatGoalBar.ts` |

- The whole goal is one chat request: `agent_before_settle` asks for another round while the goal is open. It
  runs after the backup models, so a failed answer is recovered first.
- It waits for its agents before the next round, and up to a minute for a command left running.
- It can't close with files changed after its last check: the first try is sent back to check.
- The goal is saved in the conversation when its state changes. After closing PiCode it comes back paused.
- `PICODE_GOAL_RUNNING` belongs to the window: an agent another chat starts while a goal runs is limited too.
  An agent that was already running when the goal starts is not.
- When Gentle AI's own guard has just asked about the same command and the answer was yes, it isn't asked twice.
