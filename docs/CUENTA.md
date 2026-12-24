# 👤 The account

> *"Quiero un panel a parte solo para «Account» como el que tenemos de «Chat Settings» donde poder ver todo lo que se sincroniza bien, a parte todo lo «pro» de la app que quiero añadir debería ir ahí no solo la sync."* — 2026-11-06

**One place for everything account-related.** Since 2026-11-20 it is the *Account* group in the *Settings* window (ADR-046), not a separate window. It is reached with *PiCode: Open Account*, the avatar or the accounts menu, which open *Settings* on the right page.

## What is inside

| Page | What it is for |
|---|---|
| 👤 **Overview** | Email, plan (Free / Pro), sign in, *Upgrade* or *Manage plan*, sign out, and what Pro brings with an *Open* to each page (it used to be the *Pro features* page). |
| ☁️ **Cloud sync** | The only door to sync (2026-11-20): the gear menu (*Cloud Sync...*), the palette and the VS Code notices open this page instead of VS Code's own list (`userDataSync.ts`, marked PiCode; `picode.account.open sync`). Next to the drawing, the state (off, up to date with the last time and the account, syncing, session expired with *Sign in*, changes in two places with *Resolve*) with *Sync now* and *Turn off*. Above, a drawing of where everything goes (this computer, the cloud, the other computers on the account; the lines move while syncing). Below, two groups of rows with their switch and a green mark when it is already in the cloud: *Agents and chats* (agents, subagents, skills, agent profiles, MCP servers, models and providers, agent settings, memory notes and *Chats*, the last 7 days with *Restore*; setting `picode.sync.chats`, off by default) and *Editor* (editor profiles with each one's agent profile, settings, shortcuts, extensions, snippets, tasks and layout; since 3.1.23 without *Editor MCP* or prompt files, which never stored anything: MCPs go with agents). Keys and sign-ins do not travel (ADR-041, addendum 1). At the bottom, earlier copies (the server gives each copy with its full address, and the editor keeps its last segment: `refFromUrl`, 3.1.23) and delete from the cloud. Without Pro, the page explains it. |
| 🛡️ **Privacy** | What PiCode sends and what it never sends, with *Help improve PiCode* (ADR-045). How often it checks for updates now lives in *Preferences › Updates*. |

If there are many changes in a row, PiCode groups them before syncing. **Sync now** gives priority to a manual sync. If this computer reaches its request limit, PiCode warns and syncs again when the pause ends. Local changes are kept; there is no need to restart.

- **Status.** *Cloud sync* shows pending changes, a pause and the retry time when it is known. The last successful sync is kept if a cycle fails partially.
- **Turning off.** On this computer it applies immediately, even offline. PiCode retries removing the computer from the original account. For all computers, it waits for the server to confirm the operation.
- **Conflicts and diagnosis.** *Resolve* lets you compare or choose the version of each file and, in Settings, decide key by key. *Show sync log* shows the origin of the cycle, the requests made during that cycle and the resources stored in the cloud. The per-resource detail also shows local updates.
- **Between computers.** PiCode checks when returning to its window or regaining the connection. On desktop, going to the background brings the upload forward if there are pending changes and spaces the periodic backup to fifteen minutes. Pending categories are remembered on close and checked again on start.
- **Retrying a category.** The notice next to a category says that it was left pending and lets you try again. If there were changes from other computers since then, PiCode checks them too.
- **Recovering a version.** In *Earlier copies*, open the category and the date. The compare icon shows the difference with the computer's copy. On confirming *Restore*, the chosen version becomes the current one for that category on the computer and in the cloud. PiCode loads the versions of a category when it is unfolded.

## How a new Pro feature is added

1. It is declared with `registerProFeature` (`picodeProEntitlement.ts`): name, sentence, icon and whether it is already available.
2. If it needs its own page, it is registered with `registerAccountSection` (`picodeAccountSections.ts`).
3. If it is a connector, it is also declared in `picodeConnectors.ts` and appears in *Connectors* as a card with the *Pro* badge (since 2026-12-24 there is no *Connections* page).
4. Before acting, ask `IPicodeProEntitlement`: one single answer for "is this account Pro?".

## The Pro gate

`IPicodeProEntitlement` reads the stored email and plan. **It is a reflection for the screen, not a lock:** the server is in charge, and it answers `402` to any account that is not Pro (ADR-017). The editor asks for the plan again on start and when returning to its window, at most once a minute (`picodePlanRefresh.ts`), because Pro is bought and cancelled in the browser. **If the plan is unknown** (no network, or until the first answer), nothing is blocked: the screen stays open and the server decides, so as not to show a closed gate to someone who does pay. If someone tampered with the local value, they would only see a different screen: the server would still deny the service.

### What prevents using Pro without paying (2026-11-08)

> *"revisa que las cosas pro solo se puedan usar en una cuenta pro"*, *"protégelo anti hacks"*, *"Sí, en el servidor"*

Everything on a person's computer can be read or changed, so **no control in the editor protects anything**: it only decides what is shown. What protects is on the server.

| Feature | Who decides | Can it be bypassed by touching the app? |
|---|---|---|
| Sync | The server on every request (402), and the data is there | No |
| Connecting GitHub or Jira | The server (402), which also keeps the tokens | No |
| Reading and editing issues | The server on **every call** (402): the editor has no token and cannot talk to GitHub or Jira | No |

**The plan** lives on the server: Firestore rules forbid any client from writing it and only Stripe's signed notice changes it.

**The tokens** (`host/cloud/sync-api/src/lib/connect-seal.ts`, `connect-store.ts`): in `/users/{uid}/connectors/{service}`, encrypted with AES-256-GCM with its own key derived from the server's, tied to its owner and its service. Without a key nothing is stored. They are deleted on disconnect, on account deletion and as soon as an account without Pro calls. The editor never receives a token.

**Only the necessary calls** (`connect-proxy.ts`): the server only makes the ones the panels use, always to the service's fixed address. A stolen session is no use for reading a repository's code or changing its settings. If the editor needs a new call, **it has to be added to that list**.

**What is still possible:** someone can use their own GitHub token with their own tool to see their issues, just as they can open github.com. That is not bypassing PiCode, and inside the editor it is of no use to them.

**Accepted cost:** storing third-party credentials is a new responsibility (it has to be said in the privacy policy), and every call goes through the server, so offline or with the server down issues only show the last list.

## GitHub and Jira issues (Pro only)

> *"que se conectara a github y te mostrara que fallos te han reportado de tus repos y desde ahi le pudieras pedir a tu sistema agentico que te lo solucionara?"* — 2026-11-06
>
> *"OAuth en los dos"* — 2026-11-06

> *"no me gusta como está eso de github issues y jira issues en el de la izq, lo quiero en connections. Luego quiero un panel para cada uno visible en status. El login que sea en connections"* — 2026-11-06

Sign-in lives in the GitHub and Jira cards of *Connectors* (badge *Pro*, filter *Pro*) and issues are seen in the *Status* column: there are no pages of their own in the side list. With a free account the card comes locked with a single button, *Upgrade to Pro*.

**What the user sees**

1. In *Connectors*, each card (GitHub, Jira) has *Connect* in its corner. On GitHub, the editor copies a code, opens the GitHub page and leaves the code in the card in case it is needed again. At the end, if the PiCode App is not installed yet on their repositories (without installing, none are seen), it opens the installation page by itself and issues appear as soon as it is installed; if it is still missing later, the panel says so with an *Install on GitHub* button. On Jira the Atlassian page opens and, on accepting, a PiCode page shows the account it will connect to and asks for *Connect*; the editor finds out by itself, without depending on the browser opening it. Once connected, the card moves to *Your apps*, says *Connected* (on Jira, to which site) and has *Disconnect* in its ⋯ menu. Old links to *Account › Connections* (`picode.account.open connections`) open *Connectors*. A failed attempt says so in one sentence.
2. In *Status* there is one panel per connected service (*GitHub issues*, *Jira issues*): the 5 most recent open issues, with *Show N more*, and *Refresh*. Those of the open project come first; on GitHub, up to 15 repos. Without connecting, the panel says *Not connected* and its *Connect* button opens the Account window. Without a Pro plan or without registered identifiers, the panel does not appear.
3. Clicking an issue opens the viewer (see below). Each issue takes two lines: the whole title (up to two lines) and below, in small, its label (if the title starts with `[algo]`, it shows as a label and does not take space), the key, the age and *Outside report* if someone outside the team wrote it. On the right, *Fix with pi* is an icon-only button (the text shows on hover). The panel title carries the total of open issues.
4. *Fix with pi* opens a new chat and **writes** the issue without sending it. The user reads it and sends it. Without an open folder, with the folder untrusted or with an issue from another repo, the button comes greyed out with its reason.
5. Without network the last list is shown, warning that it is the last one. The list is read again every 5 minutes while the column is open.

**Issues in the *Editor* layout** (2026-11-08): the panel is the same and lives as one more view (*Issues*) of the PiCode container, next to *Tasks* and *Memory*. It only exists for Pro accounts: without Pro the view is not even listed (context key `picode.account.isPro`) and the Account window explains the plan.

**Which project each Status panel shows**

> *"sería factible que solo se vean los issues del proyecto en el que estamos"* — 2026-11-07

Each panel is limited to **the open folder**, and the choice is remembered per folder. **GitHub:** only the folder's repository (known by its `origin`); a dropdown attached to the title button (with the current option ticked) switches between *This repository* and *All repositories*, and only appears if the folder is a GitHub repository. If the App is not installed on **the account that owns that repository** (installing it on another account of yours does not help: each account or organisation has its own installation), it says so and offers to install it. **Jira:** a folder is not tied to any space, so one is **linked once**: the title button (*All projects*) opens a dropdown with the site's Jira spaces, attached to the button itself and with the chosen one ticked; choosing one remembers it for that folder and the panel only shows its issues. If the current branch is named like an issue (`feature/ATW-52-…`) and that space exists, it is linked automatically the first time. The last item in the dropdown, *Create a space in Jira…*, opens Jira's spaces page to create one; creating it from PiCode would need Jira administrator permissions that have not been checked. On returning, it is chosen in the same dropdown.

**The issue viewer**

> *"Me gustaría que cuando le des a una issue se abra un visualizador. Dependiendo si es de github o jira se verán x cosas."* — 2026-11-07

Clicking an issue in *Status* opens an editor tab with the whole project and the clicked issue in a **floating window** in the centre (it closes with X, `Esc` or by clicking outside): summary, description, status, type, priority, assignee, reporter, labels and dates, with *Fix with pi* and *Open in browser*. Clicking another issue of the same project reuses the tab.

**Editing an issue:** in the window everything is changed in place and each change is saved as it is made, shows instantly and, if the service rejects it, goes back and says so. **Jira:** summary, description, type, priority, assignee, reporter and labels. **GitHub:** title, description, labels (suggesting the repository's) and assignee. Jira's assignee and reporter are chosen from a list that already brings the project's people and searches Jira for whoever is typed (asks for a separate permission, see below). Jira's description is only edited if it is plain text; if it has lists, links, code or mentions it is shown as is and it says it is edited in Jira, so it is not flattened on save. On Jira the same write permission as dragging cards is asked for (*Allow* the first time); on GitHub, that the App has issue write permission (see below).

| | Jira | GitHub |
|---|---|---|
| What it opens | The issue's project (*Space*) | The issue's repository |
| View | **Board** (Kanban) for software spaces, **List** for the rest; a switch changes between them | **List**, with *Open* and *Closed* and their count |
| Columns | Jira board's columns, in their order and including empty ones (reads the board configuration; asks for a separate permission, see below) | — |
| Card / row | Title, labels, type, key, priority and assignee | Number, title, labels, assignee, comments and age |
| Search | By key, title, status, assignee, type or label | Same |

**Jira permissions asked separately (only when needed):** reading the board, to draw its columns (*Allow* in the board notice: `read:board-scope:jira-software`, `read:board-scope.admin:jira-software`, `read:project:jira`), and changing issues (`write:jira-work`) together with searching for people (`read:jira-user`), the first time a card is dragged or a field is edited. A new *Allow* keeps what was already allowed. The names come from Atlassian's own console lists and its specification; `read:jira-user` for searching users could not be confirmed in their documentation, so if Atlassian rejected it, the viewer would say so.

**Moving cards (Jira only):** on the board, dragging a card to another column changes the issue's status in Jira. The first time the viewer asks for permission to change issues (*Allow*, reopens the Atlassian page) and retries the move on accepting. The card moves instantly; if Jira does not allow that step from the current status, it goes back to its column and says so. It only changes status: it does not comment, edit or create.

Limits: up to 300 issues per project (it warns); without the boards permission the viewer says so and uses the project's statuses, without passing them off as Jira columns; GitHub's description is edited as Markdown with no preview.

**How it works inside**

| Piece | Where |
|---|---|
| Service (connect, renew, read) | `account/issues/picodeConnectorService.ts` |
| Login (Pro cards in Connectors) | `picodeConnectors.ts` (`drawProCard`) |
| Status panels and *Fix with pi* | `account/issues/picodeStatusIssues.ts`, `picodeIssueActions.ts` |
| Viewer (editor tab) | `account/issues/picodeIssuesEditor.ts`, `picodeIssuesEditorInput.ts`, `picodeIssues.contribution.ts` (command `picode.issues.open`) |
| Pure logic with tests | `picodeConnectorAuth.ts`, `picodeIssueSources.ts`, `picodeIssueBoard.ts`, `picodeIssuePrompt.ts` |
| Server (Atlassian secrets and renewal) | `host/cloud/sync-api`: `POST /api/v1/connect/atlassian`, `GET` and `POST /api/v1/connect/atlassian/callback`, `POST /api/v1/connect/github` (and `POST /api/v1/connect/token` for versions before 2.0.1) |
| Public identifiers | `product.json` → `picode.connectors` |

- **GitHub:** GitHub App with one-time code sign-in. GitHub's login pages do not accept calls from the editor window (no cross-origin permission: «Failed to fetch», seen on 2026-11-06), so the editor requests the code and waits through the server (`connect/github`), which stores nothing. Minimum permissions: *Issues: read*. Repos are the ones the user chose when installing it (`/user/installations`).
- **Jira:** OAuth 2.0 (3LO) with the `read:jira-work` and `offline_access` permissions. The secret is kept by the server; the editor never sees it. The token renews itself (and changes on every renewal).
- **Server:** requires session and Pro plan (`402` if not). Does not store tokens.
- **User tokens:** encrypted in the editor's secret store.

**To enable it (the owner does it once)**

1. Register a **GitHub App** (*Settings → Developer settings*): permission *Issues: Read and write* (*Read-only* is enough to see issues; to edit them from the viewer, write is needed, and the owner of each installation must accept the change), enable *Device flow* (and leave tokens with expiry). **Make it public** (*Advanced → Make public*), because otherwise only its owner can install it. Copy the *Client ID* to `product.json` → `picode.connectors.github.clientId` and its public address name (`github.com/apps/<name>`) to `appSlug` (today `picode-editor`), which is where installation is sent and, to renew, the *Client secret* to the server variable `GITHUB_CLIENT_SECRET` (together with `GITHUB_CLIENT_ID`).
2. Register an **OAuth 2.0 (3LO)** app in the Atlassian console. In *Permissions → Jira API → Configure*: in **Classic scopes** `read:jira-work`, `write:jira-work` and `read:jira-user`; in **Granular scopes** `read:board-scope:jira-software`, `read:board-scope.admin:jira-software` and `read:project:jira`. As *Callback URL* `https://www.getpicode.app/api/v1/connect/atlassian/callback`. Copy the *Client ID* to `product.json` → `picode.connectors.atlassian.clientId`, and in the server `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET` and `ATLASSIAN_REDIRECT_URI`. Write, people-search and board permissions are only asked of the user when needed (ADR-042, addenda 4 to 7).
3. Deploy `host/cloud/sync-api` (`vercel deploy --prod`).

While the identifier is missing, the connector shows as *Coming soon*.

**Tested (2026-11-06, portable build `experimental` 1.144.8, layout with login in Connections and panels in Status)**

- ✅ The window's side list only has *Overview*, *Cloud sync*, *Connections* and *Pro features*.
- ✅ Pro account, no registered identifiers: both cards say *Coming soon* and *Status* shows no panels.
- ✅ With a fake GitHub identifier only in the compiled copy: the GitHub card changes to *Connect*, the *Status* panel appears with *Not connected* and its button opens the Account window (checked with the *Status* tab open and a real click). *Connect* on the card makes the real request and, when GitHub rejects it, the card says so in one sentence.
- ✅ Without a Pro plan (tested in the previous version of the screen, empty profile): locked with a single button, *Upgrade to Pro*. The card uses the same component.
- ✅ Automatic tests: 31 editor tests (issue mapping, text cleanup, callback with `state`, one-time code) and 8 server tests. Client types, translations into the 13 languages and documentation green.
- ❌ **Not tested end to end:** actually connecting, the issue list, *Show N more*, *Fix with pi* (including that the new chat receives the text), Jira's token exchange and renewal. They need both apps registered and the server deployed with its secrets (see above).

**Known limits**

- Command confirmation is not forced for external reports (the chat command does not set the session permission): the defence is not sending by itself, cleaning the text and marking it as third-party data (ADR-042).
- Jira uses the first site the account has access to.
- GitHub: up to 15 repos per read and 30 issues per repo.
- Pi does not comment on or close issues. The only thing written to Jira is the status change when dragging a card, and only with the permission the user gives the first time.

## What is missing

- Uploading only the part of conversations that grows at the end (today the whole file is uploaded when it changes). Per-file sync of the profile does not pay off: what it uploads weighs less than 1 MB. See ADR-041.
- The account summary line in the *Status* column.
- Choosing a Jira site when the account has several.
