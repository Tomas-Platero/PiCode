# "Changes" page (review and commit)

> «Me gustaría cambiar el "control de código fuente" por algo más moderno y que se vea mejor […]
> quiero que sea fácil e intuitivo» — 2026-12-17. Out of three designs he chose **B1: list and diff**.

## What it does

It follows Fork's structure, which the owner gave as a reference («básate en él»).

- **Top:** *Fetch*, *Pull* (fast-forward only), *Push*, *Stash*, *Branch*, the project and its
  branch, *Pull Request* (GitHub) and *New Window*, which leaves it floating.
- **Left:** *Local Changes*, *All Commits*, branches, remotes, tags and stashes; at the bottom, the robot.
- **Local Changes:** *Unstaged* and *Staged* tree (double click moves a file), diff with line
  numbers, and subject, description, *Amend*, *Write the message for me* and *Commit*.
- **All Commits:** colour graph with tags, author, code and date; below, the detail with
  each file expandable.

## Pull requests (Pro)

*Pull Requests* view: the open ones from the folder's GitHub repository, with the state of their
checks, and in each one its checks and comments. *Fix with PiCode* writes the task
in a new chat without sending it; what other people wrote is cleaned and marked as data (same as in
issues). Read only. Creating and merging are the next phases.

**Before it works** (the owner does this):

1. In the GitHub App, read-only permissions *Pull requests*, *Checks* and *Commit statuses*. Anyone who already
   installed it has to accept them.
2. Deploy `host/cloud/sync-api`, which is what lets the new queries through.

## How to get there

The source control icon, the *Changes* row in the sessions column in *Agent* and the command
*PiCode: Review Changes*. The classic view stays in *View: Show Source Control* (`Ctrl+Shift+G`),
for what the page does not cover: staging parts of a file, resolving conflicts, etc.

## Rules

- *Discard Changes* is only available on unstaged changes, asks for confirmation and leaves staged changes as they were.
  A new file goes to the trash.
- With unresolved conflicts, committing is not possible.
- *Pull* does not merge or rewrite: if it is not a fast-forward, it says so and touches nothing.
- In *Agent*, moving the page to its own window returns the chat to the main one.

## Where it is

- Page: `src/vs/workbench/contrib/picode/browser/picodeReview.ts`.
- Pull requests: `picodeReviewPulls.ts`; the queries, in `account/issues/picodeConnectorService.ts` and
  `picodePulls.ts`; what is allowed, in `host/cloud/sync-api/src/lib/connect-proxy.ts`.
- Git: `extensions/picode/src/review-repo.ts` and `review-git.ts` (with their tests) and
  `review-commands.ts`; the automatic message, in `agent.ts`.

## Debug and the bar pages (*Editor* layout)

* **Debug** is its own page (`picodeDebug.ts`). When not debugging, one card for each thing that can be started: your
  configurations; if there are none, the project scripts and the web; and if not that either, the open file;
  when debugging, controls, stack, breakpoints, code, values, watch and console. *Explain it to me* and *Fix it* leave the message written in a new chat, unsent.
  When the program ends, the page stays on the same view, with the console, code and breakpoints, and the controls change to *Start again* and *Close*.
* The code is a real editor (colours, values on hover and next to lines, breakpoints in the margin, *Run to here* on right click).
  Also: enable, disable or remove breakpoints (also before starting); several parts of the program at once; library calls
  collapsed; change a value or watch it (watched values are pinned above the values); a single switch to break on errors;
  the exception in red; the console with errors and warnings in colour, history with the arrows and a button to clear it;
  keyboard shortcuts on the controls.
* The editor's red error notice (when debugging with the file open) also carries *Fix it* and *Explain it to me*
  (`picode.debug.askAboutPause`). All those buttons, and *Fix with PiCode* in pull requests, open the chat with the model you had
  (`picodeChatDraft.ts`).
* The model you choose in the chat bar becomes the one for new chats (`chat.defaultModel`); the other
  open chats keep theirs.
* *Fix it* and *Explain it to me* use the existing unused new chat before opening another one.
* While the page is in front, debugging does not open its side panel or the file on top (`picodeDebugPageShown`).
* Pages opened from the bar (*Changes*, *Debug*, *Memory*, *Artifacts*, *Extensions*) appear without tabs,
  with the sidebar hidden and their icon highlighted (`picodeActivityPageMode.ts`). Clicking the icon again, or another one, closes them.
* The magnifying glass opens the new search; the text one is still on Ctrl+Shift+F. In *Agent* the right bar no longer has a *Search* tab.

## PC control

PiCode can look at a window of another program and click and type in it. Off by default (*Settings › Chat and agent*), Windows only, free. Brakes, bans and pending items: [`CONTROL-DEL-PC.md`](CONTROL-DEL-PC.md).
