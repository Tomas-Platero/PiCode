# 💡 Learning a skill from a chat

> *"Aprender una skill de un chat"* — 2026-12-31

When something went well in a chat, PiCode can write down how it was done as a **skill** and do it the same way next time.

## How it's asked

- `/learn` in the chat, or `/learn` followed by what to learn. Asking in your own words works too («guarda esto como skill»).
- **+ › Learn a skill from this chat**, the menu of the button on *Skills*, and the palette. The three write `/learn` in the chat box; you send it.

## What happens

1. The chat's model writes the skill: when to use it, the steps, the commands that worked and how to check the result.
2. The draft opens next to the chat, and it can be edited.
3. A card asks: *Save for all projects*, *Save for this project* or *Not now*. An answer in your own words asks for changes.
4. The skill works from the next message, in the same chat, as `/name` or when the task calls for it.

## Rules

- **Nothing is saved without a click.** Without an answer, the draft goes.
- **A skill that is already there is never replaced.** The model has to choose another name.
- **No keys.** A draft with something that looks like a key or a password is sent back to be written without it. It recognizes the usual formats, not any secret, so it's worth reading the draft.
- PiCode doesn't offer it by itself: it only does it when asked.
- It needs PiCode's own agent. With the one installed on the computer, there is nowhere of ours to save it.

## Code

`extensions/picode/src/learn-skill.ts` (the `save_skill` tool, no editor imports), `learn-skill-ui.ts` (the draft's tab and the
words) and `picodeLearnSkill.ts` in the editor. Skills are saved in `<profile>/skills` or in the project's `.pi/skills`. Decision: ADR-067.
