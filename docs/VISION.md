# PiCode vision — as told by the owner

> This document belongs to the owner, not the agent. It is kept as it is, and any session reads it
> before proposing anything. If something changes, it is changed here and said.

## The vision

Take VS Code/VSCodium, build it yourself from source (not as a foreign binary), and
turn it into your own editor — PiCode — where pi is the native agent, not an added
extension. No Copilot anywhere. Everything integrated as if the editor "had always
been like this".

### 1. Instance architecture (already built)

PiCode supports an internal pi (lives inside the editor, maintained by PiCode) and an external pi (the
one you already had installed on your machine), fully isolated from each other — each with its own
profile, models, MCPs, credentials. On first start, a wizard asks which one to use; if
you choose internal, it migrates all the external's content (packages, skills, MCPs, sessions) without
touching the external one.

### 2. Own build, not a foreign binary

Instead of starting from an already compiled VSCodium, our own tree lives versioned in this
repository — the tree — and is compiled from there with `build/build.sh`. That way
contributors can audit and rebuild without depending on an opaque binary.

> **Update (2026-09-27).** The `patches/vscodium/` + `patches/picode/` that this sentence described
> **were retired**: their changes are already the tree's code. The pin
> `host/upstream/stable.json` (1.135.0) is still the provenance, and the number the
> product declares is raised separately so extensions do not fall outside the catalogue.

### 3. Remove Copilot, put pi in (the big block, in progress)

The literal goal: `@pi` takes the place where Copilot lived in the editor — default Chat Participant,
its own tools, native MCP, without any leftover Copilot branding/menus. The old custom
panel dissolves: categories move to the native Settings, and
skills/packages/MCPs move to the native "Agent Customizations" hub instead of keeping a second
surface apart.

*(Status from late September; current status is in `TAREAS.md` and `HARNESS.md`.)*

Real status: sending already works in the native CHAT (two real bugs found and fixed
with execution logs), but `@pi` answers "Language model unavailable" because it is still not
connected to any model provider.

### 4. Model provider system (original situation; current status in `TAREAS.md`)

You do not want a fixed model — you want to be able to connect the providers you choose yourself (ChatGPT,
Claude, your current provider with 163 models, OpenRouter, etc.), by OAuth (Pro/Max accounts) or
by API key. pi already ships this system built and mature (`/login`, OAuth or API key per provider,
dozens supported out of the box) — the real work is **exposing it in the editor UI** (in the
style of PI-Desktop's "Add provider"), not rebuilding it from scratch.

### 5. Pending UX improvements (from the original panel, not yet tackled)

PiCode's own logo, skills autocomplete with "/", redesign of the package catalogue,
unify Compaction/Reasoning/Retries categories, clearer session loading messages,
instant configuration changes.

---

## How item 1 and the later sentences fit together (clarified by the owner, 2026-09-24)

The agent thought it saw a contradiction and there was none. The owner's sentence, which resolves it:

> "PiCode podrá usar su pi integrado o si el usuario quiere, conectarse a un pi externo (ya
> sea por rcp o por websocket o por como deje pi) para poder usar sus datos y su
> configuración que vive externamente a PiCode. O darle en un mal caso la oportunidad de
> migrar toda la config que tiene el Pi del Path (externo) al pi interno."

Three different things not to confuse:

| | What it is | Who decides |
| --- | --- | --- |
| **integrated pi** | PiCode's. It is the **host** and what is used **by default** | Nobody: it is what there is |
| **Connecting to an external pi** | Using the data and configuration of a pi that lives outside, **where they are**, talking to it through the protocol it exposes (RPC, WebSocket…) | The user, if they want |
| **Migrating** | Copying the PATH pi's configuration to the internal one | The user, and only as an **opportunity that is offered** |

**Only one thing is absolute, and it is the direction:** nothing is **written** to the external pi.
Everything else is optional and always on request:

- Connecting **is not copying**: the data is used where it lives.
- Migrating is an explicit offer, never something that happens on its own or by default.
- By default, PiCode runs its own pi and its profile.

So item 1 **is not thrown away**: it is reinterpreted. The wizard that asks and the migration
still make sense, as **options**, not a mandatory path.

### What this corrects from what the agent did

The agent turned «nunca vamos a añadir nada del path» into an absolute **never**, and removed the
import and the wizard. That was too much: what cannot exist is **writing outward** nor **input without asking**. The right to offer it is restored, then.
