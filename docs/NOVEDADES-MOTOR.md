# 🧾 What was done with each engine version

One row per version that came in from pi, Gentle AI and memory, so nothing new is lost without being recorded. It is
written by the daily agent ([`AGENTE-DIARIO.md`](AGENTE-DIARIO.md)); `node build/auto-release.mjs status` warns about
the missing ones. Newest at the top.

✅ already works · 🧩 integrated · 🖥️ terminal only · ⏳ pending

| Piece | Version | Date | What it brings and what was done |
| --- | --- | --- | --- |
| engram | 3.11.0 | 2027-01-02 | ✅ Saving a memory is fast again in large stores, where it could take more than a minute; the stored data does not change. ✅ Its new update notice stays hidden in PiCode, which has its own. 🖥️ `engram version --verbose` shows which copy is running and how to update it |
| gentle-pi | 5.8.0 | 2027-01-01 | ✅ Agents wait for the work they left in the background instead of losing it. 5.7.0: a review that stops with an unknown cause shows what it found and can go on after a change, and agents ask less about implementation details. 🧩 When the agent stops with open tasks it goes over them once: PiCode hides the reminder, which speaks to the model, turns it off while a goal is running and has its own switch, *Settings › Chat › Go over unfinished tasks*. 🖥️ Gentle Desktop for Herdr leaves, and the microphone choice, the favoured words and the faster live text belong to its own dictation: PiCode's would need them built (below) |
| gentle-ai | 5.6.0 | 2027-01-01 | ✅ 5.5.0 closes a security hole: the Claude reviewer could read local files named inside the change under review. Reviews that are due start without asking when they are on (off by default in PiCode). 🖥️ 5.5.1 and 5.6.0 are about installing Engram and Antigravity, which PiCode does not use |
| engram | 3.10.0 | 2027-01-01 | ✅ 3.9.1: the first memory of a new project is saved instead of rejected, and wrong numbers in a command are reported. 🖥️ The Antigravity hooks and the lighter starts of Claude Code and Codex belong to those programs |
| gentle-pi | 5.6.1 | 2026-12-29 | ✅ Mentioning another repository no longer blocks a subagent. Same Gentle AI 5.4.0, no new features. 🖥️ The dictation fixes and `gentle-shell upgrade` belong to its own desktop app and terminal: PiCode has its own dictation |
| gentle-pi | 5.6.0 | 2026-12-28 | ✅ Agents on the same computer write to each other without asking, reviews start without asking when they are on (off by default in PiCode), and sessions weigh less. Ships with the same Gentle AI 5.4.0. ➖ `/gentle:review-session-permission` no longer exists; PiCode already hid it |
| pi | 1.12.0 | 2026-12-25 | ✅ A moderate security fix in version parsing (semver) and the right run time when a command times out. ➖ Two sign-in texts and the Radius description need nothing from PiCode |
| pi-intercom | 0.19.0 | 2026-12-25 | ❌ Removed from PiCode: gentle-pi already sends messages between local sessions (ADR-033, addendum 4). Profiles that have it lose it at startup and on update |
| engram | 3.9.0 | 2026-12-22 | ✅ Memory search finds more: a memory no longer has to contain every word of the query, and a question in Spanish can find a memory saved in English. Long prompts are no longer cut at 2,000 characters, nested private blocks are removed completely and `ENGRAM_DATA_DIR` accepts forward slashes on Windows again. Searches take about twice as long (still tens of milliseconds). 🖥️ Homebrew, `engram setup …` and the OpenCode and Claude Code plugins belong to other programs |
| gentle-engram | 0.10.0 | 2026-12-22 | ✅ Goes with engram 3.9.0: asks agents for 2-3 keywords in the language of the memories and sends whole prompts. No new commands or anything to adapt |
| gentle-pi | 5.5.0 | 2026-12-24 | ✅ Delegation checks that the subagent works in the folder the request names. ❌ New `/gentle:intercom` links sessions between computers through Gentle Shell, which PiCode does not include: left out of the chat |
| gentle-ai | 5.4.0 | 2026-12-24 | ✅ Corrections after verification repeat while they make progress; review contract 1.8.0. Nothing to adapt: PiCode does not use its installer |
| engram | 3.8.0 | 2026-12-19 | ✅ Memory responds and starts better on Windows, stops waiting on abandoned requests, warns when two projects share a name and brings many fixes. 🖥️ The optional six-tool profile, the MCP-only install and the Claude Code, Codex, OpenCode and engram cloud parts belong to other programs: PiCode keeps the full tool set |
| gentle-engram | 0.9.0 | 2026-12-19 | ✅ Goes with engram 3.8.0: keeps server errors without repeating a save, recovers the state after repairing itself and full diagnostics have more margin. No new commands or anything to adapt |
| pi-web-access | 0.49.0 | 2026-12-19 | ✅ Search with Gemini returns, reads PDFs from the machine, DeepSeek uses the session already signed in, DuckDuckGo no longer fails on the first try, keys are no longer visible on the command line and it takes less space. Removes fourteen search providers that resold Google or Bing: anyone who had one written in their configuration will see an error with how to recover it (PiCode does not offer any). 🖥️ Custom search providers and readers and the model-less mode are written by hand in a file |
| gentle-pi | 5.4.0 | 2026-12-16 | ✅ Try a profile's changes only in one session, new NaN models (GLM 5.4, Claude Haiku, Sonnet and Opus 5.5), Fast mode for GPT-6.3 Astra, and a profile is no longer overwritten between sessions. 🖥️ Answering dialogs and granting review permission from Gentle Desktop, `/gentle:review-session-permission` and the Windows inventory script: they belong to the terminal or to programs outside the editor. Ships with Gentle AI 5.3.1 |
| gentle-ai | 5.3.1 | 2026-12-16 | ✅ Review checks line quotes better and respects the configured branch, and `sync` removes duplicate notices. 🖥️ The Windows updates part and Shell startup belong to the installer and the terminal |
| pi | 1.11.0 | 2026-12-21 | ✅ Claude Opus 5.6 and Sonnet 5.6, Gemini Helium as the Google AI Ultra default, `@` file completion inserts plain paths (PiCode already did this in 4.0.6), file tools keep a leading `@` and Unicode spaces in paths, adaptive thinking levels no longer show token budgets, and fixes for model lists after signing in to several providers. 🖥️ Faster long transcripts and prompts, clickable Markdown file links, the compaction box and the Radius footer and sign-in page are for the terminal screen. 🧩 Decision and image models declared in `models.json` (`"type": "classifier"` or `"image"`) stay out of the chat model list and are kept when a provider is saved |
| pi | 1.10.0 | 2026-12-13 | ✅ GPT-6.3 Astra, llama.cpp reasoning levels, slow MCPs now only hold up what uses them, and fixes (right model after switching, `AGENTS.md` without repeats, Qwen). 🖥️ Faster rendering of long conversations and without the Radius presentation: they are for the terminal screen. Nothing to adapt: neither PiCode nor its packages use `reachesTools`, and PiCode's cache notice is its own |
| pi | 1.9.1 | 2026-12-11 | Starting point. 🧩 Google AI Ultra among the subscriptions and two new parts in *Context* |
| gentle-pi | 5.3.0 | 2026-12-12 | Starting point. 🧩 Background work on by default |
| gentle-ai | 5.3.0 | 2026-12-12 | Starting point |
| gentle-engram | 0.8.0 | 2026-11-14 | Starting point |
| pi-intercom | 0.19.0 | 2026-11-28 | Starting point. ✅ Messages between sessions confirm they have arrived |
| pi-web-access | 0.48.0 | 2026-12-12 | Starting point |
| engram | 3.7.2 | 2026-11-14 | Starting point |

## ⏳ Pending

- **Dictation: choose the microphone and list words to favour** (gentle-pi 5.7.0). PiCode has its own dictation, so both would be built here.
