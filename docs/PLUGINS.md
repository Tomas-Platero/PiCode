# Plugins: connecting PiCode to other apps

Status: **phases 0 to 3 built** (2026-12-23, branch `feat/plugins`, not released). Phase 4 is a plan.

## Goal

A person picks an app from a list, presses *Install*, signs in if the app asks, and PiCode can use it.
There is one main list kept by PiCode and any number of personal ones. Plugins are downloaded on demand,
so adding one does not grow the installer or need a release.

## What a plugin is

A folder in the open *Agent Plugins v1* format:

```
my-plugin/
  plugin.json        name, description, version, icon
  mcp.json           the connection to the app (MCP servers)
  skills/<name>/SKILL.md   how PiCode should use it
```

The editor already reads this format, plus the Copilot, Claude and Open Plugin ones
([`AGENTS_PLUGINS.md`](../src/vs/workbench/contrib/chat/common/plugins/AGENTS_PLUGINS.md)).

The first version supports **`skills` and `mcp.json` only**. Hooks, commands and agents are ignored, and the
page says so for a plugin that brings them.

## What the editor already has

| Piece | Where |
|---|---|
| Lists read from git repositories (`marketplace.json`) | `chat.plugins.marketplaces` |
| Single plugin folders on disk | `chat.pluginLocations` |
| Install from `owner/repo`, a git URL or a folder | plugin install service |
| Trust prompt per list before installing | plugin marketplace service |
| Update check about once a day | plugin marketplace service |
| Installed plugins with their skills and MCP servers | `IAgentPluginService.plugins` |

## What was missing

Before phase 1 the connector read none of this: nothing under `extensions/picode` or
`src/vs/workbench/contrib/picode` used the plugin service, so an installed plugin did not reach the built-in agent.

## Where plugins live

| Kind | Where | Cost |
|---|---|---|
| Main list | [`Tomas-Platero/picode-plugin`](https://github.com/Tomas-Platero/picode-plugin), with `marketplace.json`. MIT. Public since 2026-12-23 | Free |
| Personal | A folder on the computer, or the person's own repository (public or private) | Free |

A private repository uses the git sign-in the computer already has.

## How it reaches the agent

1. A small core contribution in `contrib/picode` watches `IAgentPluginService.plugins` and keeps the
   enabled ones.
2. It hands the connector, for each one, its skill folders and MCP server definitions.
3. **Skills:** added to `additionalSkillPaths` next to PiCode's own (`extensions/picode/src/agent.ts`,
   where the session services are created).
4. **MCP servers:** *Status* and *Connectors* show the app, not the servers it brings
   (`extensions/picode/src/app-connectors.ts`). A plugin never overwrites a server the person already has, and removing the plugin removes only
   what it added.
5. A change (install, remove, turn off) applies to the next message, without restarting PiCode.

Plugins apply to the built-in agent only, not to the one installed on the computer.

## Checked on 2026-12-22

A local plugin folder with one skill and one MCP server, declared in `chat.pluginLocations`, in a copy of
the local build (1.151.2) with empty data and no account:

| What | Result |
|---|---|
| The editor discovers the plugin | Yes |
| Its server appears in *MCP: List Servers*, marked with the plugin | Yes (stopped, autostart off) |
| Its server appears in *Status* | No |
| Its skill appears in the chat `/` menu | Yes |
| The agent receives the skill | Not tried (no provider). From the code, it does not |

So the menu can already offer a skill the agent does not have; phase 1 fixes that.

Not tried: installing from a repository or a list, and the trust prompt.

**MCP servers go to pi in memory.** pi has `pi.registerMcpServer(name, config)` for extensions: same shape
as an `mcp.json` entry, only for the session, and a server in `mcp.json` with the same name wins. Nothing
is written into the person's file. Read in the documentation of pi 1.10.0, not run.

## Phases

### Phase 0: done

See *Checked on 2026-12-22*.

### Phase 1: done

The command `picode.plugins.list` (`contrib/picode/browser/picodePlugins.ts`) answers the enabled plugins,
and `extensions/picode/src/plugins.ts` turns them into skill paths and `pi.registerMcpServer` calls.

Tried on a local build with empty data, a fake local model and the test plugin: the skill reached the model,
`/plugin:skill` worked, the server connected and counted in *Status*, and with the plugin turned off a new
chat had neither.

Rules added after review:

- Only plugins the person installed here: from a list or repository, or a folder written with its full path.
  Plugins other programs installed are ignored.
- Header and environment values are sent as written; pi would otherwise run `!…` and fill `$NAME` in.
- A server that needs `${…}` variables, an `envFile` or SSE is left out and logged.

Known limits:

- Turning off a single server of a plugin in the editor's MCP list does not reach the agent.
- A plugin server the editor itself starts may reach the agent twice (not checked).
- *Status* and *Settings* do not say which plugin a server comes from.
- A conversation started with a skill is titled `<skill name=…` in the list (seen; not checked whether
  any skill does the same).

### Phase 2: the main list

Ten plugins are in
[`Tomas-Platero/picode-plugin`](https://github.com/Tomas-Platero/picode-plugin) (public, pushed on 2026-12-23): Notion,
Todoist, Linear, Atlassian, monday.com, Airtable, Canva, Zapier, Sentry and Supabase, plus a template and a
guide for making one. On 2026-12-22 each server announced self-registration for sign-in; **no sign-in was
tried**. Loaded as folders, the ten skills and servers reached the agent.

Nine Google plugins (Gmail, Calendar, Drive, Docs, Sheets, Slides, Chat, Tasks, Contacts) use Google's own
servers. They are written locally and not pushed. Google does not let an app register itself
([guide](https://developers.google.com/workspace/guides/configure-mcp-servers)), so PiCode needs a registered
desktop app. The owner made one, in testing mode. PiCode reads its key from `google-client.json` in its
profile and adds it only to the nine Google addresses, with the permissions of Google's guide. No release carries the key yet. Since 2026-12-24 the Connectors page asks the connector which registered apps this
PiCode has keys for (`picode.plugins.apps`, yes or no only) and shows a connector whose app is missing as *Coming
soon*, with nothing to install; one already installed keeps its card, so it can still be removed. Gmail and Google
Chat left the main list that day: their permissions are restricted ones, outside the Google review. Slack, GitHub and HubSpot need a
registered app too.

Apps you register (2026-12-24). Asana and Box publish no self-registration either: their sign-in needs a client
ID and secret. The owner registers the app with the service, with the return address
`http://localhost:47123/callback`, and writes the keys to `app-clients.json` in PiCode's profile:

```json
{ "asana": { "clientId": "...", "clientSecret": "..." }, "box": { "clientId": "...", "clientSecret": "..." } }
```

`extensions/picode/src/app-clients.ts` adds those keys, with that fixed return address, only to the addresses it
lists (`https://mcp.asana.com/v2/mcp`, `https://mcp.box.com`) and only for plugins from the main list. Empty or
`PASTE_HERE` values count as no keys, and then the card says *Coming soon*. The file is not in the cloud
sync allowlist, so it stays on the computer. Asana is in the main list; Box is not, because it may need a paid
plan and no keys were tried. Figma publishes self-registration, but it refused PiCode ("Forbidden") on
2026-12-24: it only lets in apps it approved.

Asana: the app must be of the *MCP* type (*Asana MCP* in the console), not an *API app*. An API app signs in
but the MCP server refuses its token ("Token audience must be 'mcp-service'"). Checked on 2026-12-24: signed in
from the Connectors page, the chat read the workspace and the tasks assigned (52 tools).

Sign-in: the agent's `mcp login` reads only `mcp.json`, so PiCode calls the agent's sign-in function itself
(`extensions/picode/src/plugin-accounts.ts`). Google sign-in was checked by hand on 2026-12-23: sign-in, a
refresh token and one Calendar call worked. Google lists its tools without sign-in, so "connected" does not
mean signed in.

Start time with a used profile: 12.8 s with the ten plugins, 8.2 s without (one run each). The first start on
an empty profile with the ten took 116 s once; the cause was not checked.

It is the default list. Left: sign in to each one from the page and make one real request (not tried), and
decide how releases carry the Google key.

**Done when:** each one installs from the list, signs in and answers one real request.

The list grew to 71 on 2026-12-23. Each new remote address was asked, without signing in or registering,
whether it answers: it either works without an account or publishes a sign-in that lets an app register
itself. That is what each one announces, not a sign-in that was tried; a service can still refuse PiCode.
Azure is a local program (`@azure/mcp`, pinned) and was not run. A server that answers without an account
shows *Installed* and asks for no sign-in.

### Phase 3: done

The **Connectors** page (`contrib/picode/browser/picodeConnectors.ts`) opens from the sessions column, the
quick search and the command *PiCode: Show Connectors*. It lists the person's apps first and the rest of the
list below, with search, *Install*, *Sign in* (with *Cancel*), *Turn on*, *Sign out* and *Remove*. Installing
from the main list asks no trust question; an entry of that list that points elsewhere is asked about. Texts are translated into the 13 languages; the description of each app comes from the list
and is in English. Not built: updates on the page.

In the Editor layout the page has its own icon in the activity bar, between Extensions and Artifacts, and an
entry in the View menu (2026-12-26).

Known limits, from the review of 2026-12-23:

- Removing a plugin from the editor's Extensions view does not sign it out.
- The editor's own plugin update check applies to the main list, so an update can arrive without a question
  (read in the code, not tried).

### Questions from a connected app

Some servers ask before they change something (MCP *elicitation*): Google Calendar asks before it creates an
event, with *Allow once*, *Always allow this tool*, *Don't allow*. The agent's MCP client does not offer this,
so `mcp-confirm.ts` adds it to every client the chat starts and shows the question as a dialog with the
server's own options. Only the person's click says yes; anything the dialog cannot show is answered *no*.

Google's servers keep nothing between requests, so the question only reaches them on the newer protocol:
Google plugins are started with `protocol: "2026-07-28"` (not Contacts, which does not speak it).

Google's sign-ins are kept encrypted in `plugin-auth.json` (`token-vault.ts`), with the key in the editor's
secret storage. Other servers keep theirs in `mcp-auth.json`, as before.

### Phase 4: personal plugins

*Create plugin* (a form that writes the folder), *Add from folder or repository*, and syncing the list of
installed plugins with the cloud. Keys are never synced.

## Security

- A plugin can start programs on the computer and can tell the agent what to do. Every project folder is
  trusted and the agent acts without asking, so installing is the moment to stop.
- Only a plugin whose files are in the main list is trusted and gets PiCode's Google key. A project's
  settings cannot add a list.
- The main list is trusted. For any other list the editor asks before installing; it does not yet show what
  the plugin will run.
- The main list accepts changes only after review.
- No plugin file holds a key or a token.

## Open decisions

1. **The name.** *Plugins* already means installed agent packages in *Customization*. Recommendation: call the
   new page **Connectors** and leave *Plugins* as it is.
2. **Who can add to the main list.** Recommendation: only PiCode at first.
3. **Free or Pro.** Recommendation: free, since it works on the computer. Syncing personal plugins is Pro
   with the rest of the cloud sync.

### Cloud files in the chat

The chat's **+** menu lists the cloud services the person can use: *Add from Google Drive…* and *Add from
Dropbox…* (their connectors) open a centered file window with search, folders and a preview column
(`contrib/picode/browser/picodeCloudFiles.ts`, `extensions/picode/src/cloud-files.ts`).

Two services have no server PiCode can use, so PiCode signs in and calls them itself
(`extensions/picode/src/cloud-native.ts`, OAuth with PKCE and a loopback address; tokens in the editor's
encrypted secret storage):

- **OneDrive** (personal accounts) through Microsoft Graph, read only (`Files.Read`). It opens in the same file
  window; a picked file is saved to `cloud-files/` in the profile and added as a local file (up to 50 MB).
  Microsoft's own OneDrive server is for work accounts with a Copilot licence. The app key is read from
  `microsoft-client.json` in the profile (`{ "clientId": "…" }`); the owner registered the app on 2026-12-23.
  Microsoft accepted the sign-in request; a full sign-in was not tried.
- **Google Photos** through Google's picker: since 31 March 2025 an app can only list the photos it
  uploaded, so the person picks photos on Google's page and PiCode saves them and adds them as images. It
  uses the Google app (`google-client.json`) and needs the *Photos Picker API* enabled and the
  `photospicker.mediaitems.readonly` permission on its consent screen. Not tried yet.

Google Drive's server uses `drive.file`: it sees only files PiCode created or opened.
