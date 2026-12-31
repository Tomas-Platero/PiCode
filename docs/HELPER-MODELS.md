# 🧩 Auxiliary models

> *"pues quiero todas o.o me gustaría que pudieramos añadirlas todas"* — 2026-12-31, about the auxiliary models of Hermes

Small tasks around the chats can use another model, usually a cheaper one. They are all in *Settings › Your agent ›
Auxiliary models*: one model for all of them on top and, below, one selector per task.

## What each one does

| Task | What it does | Starts as |
| --- | --- | --- |
| Chat titles | Names a new chat from its first message | Same for all |
| Summaries | Summarizes a long chat so it can go on, `/compact` included | Same for all |
| Improve your message | The rewrite of *Enhance* | Same for all |
| Images | Describes attached images, and those the agent opens, when the chat's model can't see them | Off |
| Memory searches | Turns a sentence into up to three searches, added to the original one | Off |
| Risky actions | Looks at what publishes or deletes before it runs | Off |
| Requests from MCP servers | Answers servers that ask for a model (MCP sampling) | Off |
| Spoken answers | Rewrites an answer to be heard (*Read Aloud*, Windows) | Same for all |
| Tone of voice | Marks where the voice sounds warm, excited, serious or calm | Off |
| Add detail to an issue, Split an issue | Two buttons in the issue window | Same for all |
| Commit messages | *Write it for me* in Review | Same for all |
| Profile descriptions | *Write a description* in *Agents › Profiles* | Same for all |
| Find skills, Review your skills | In the menu of the button on *Skills* | Same for all |
| Subagents and code reviewers | Already had their own models, in *Agents* | Link |

## Rules

- **Nothing chosen, nothing changes.** Without a shared model, titles are the first message and the rest use the chat's model.
- **The ones that start off don't follow the shared model.** They add requests or share data without anyone pressing a button.
- **A helper never costs the answer.** If its model fails, the chat's does it. Titles, images, searches and voice carry on without help.
- **Suggestions are only suggestions.** An issue changes when the person accepts the text; the skill review never changes a skill; finding one opens its page in the browser and installs nothing.

## Details worth knowing

- **Risky actions** only add a question. Gentle AI already asks before a few commands (`git push`, `git rebase`, `npm publish`…) and keeps
  doing so, whatever this model says; the rest (deleting files, sending with `curl`, connected apps that write) runs without asking unless a model is picked here. The model has to answer exactly `SAFE`; a doubt, an error or 20 seconds without an answer ask the person, and with nobody
  to ask the action doesn't run. It recognizes the same commands as [a goal](GOAL-MODE.md), with the same blind spot (a script under
  an ordinary name). It doesn't look at subagents, and a running goal keeps asking always, whatever the model says.
- **MCP servers** get at most 10 answers a minute each and 4,096 tokens an answer, text only. The model doesn't see the chat, the
  files or the tools. A server learns that it can ask when it connects, so turning it on applies to new chats; turning it off, at once.
- **Images**: if any attached image can't be described, they are all sent as they are.
- **Reading aloud** uses the voices installed on the computer. The tone only changes their speed and pitch.
- **Skill searches** send skills.sh only the search words. The review counts, on the computer, how many times each skill was used in
  the last 90 days and sends the model the names, descriptions and counts.
- **Cost**: titles, summaries, Enhance, images and permission checks count in the spend of their chat. The others don't belong to a chat and aren't shown there.

## Code

`extensions/picode/src/helper-models.ts` (which model does what, prompts and how answers are read; no editor imports),
`helper-run.ts` (asks the models, and the commands for the pages), `mcp-sampling.ts`, `light-model.ts` (summaries) and, in the
editor, `common/picodeReadAloud.ts`. Settings: `picode.chat.lightModel` (shared) and `picode.chat.helperModels`
(`{ task: 'provider/model' | 'chat' | 'off' }`).
