# Google verification

How to get PiCode's Google app approved so anyone can connect the nine Google plugins
([`PLUGINS.md`](PLUGINS.md)). Status on 2026-12-23: **not submitted**. Rules read the same day.

## The free way

Verification costs nothing for the other permissions, but Gmail, Drive and Chat also need the yearly paid
assessment. The way to reach them at no cost, for anyone: each person creates their own Google client
(Google's *personal use*, [exceptions](https://support.google.com/cloud/answer/13464323?hl=en)) and gives
PiCode the downloaded file as `google-client.json` in its profile. PiCode reads it today; there is no button
for it yet. In *Testing* that sign-in lasts seven days; *In production*, unverified, it warns once and stays.
The rest of this page is for one shared app.

## Before sending

| What | Why | State |
|---|---|---|
| Privacy section and Limited Use sentence on getpicode.app | Required, the sentence also outside the policy | Written in the website repository, not published |
| Sign-in keys encrypted on disk | Google requires tokens encrypted at rest | Done: Google's go to `plugin-auth.json`, encrypted (`token-vault.ts`) |
| Security assessment (CASA) | Only for restricted permissions | **Not needed:** the shared app asks for none. Gmail, Drive and Chat work with a person's own key |
| AI providers and training | Workspace data may not train general models, and PiCode cannot promise that for every provider a person picks | **Open.** Ask Google, or limit Google plugins to providers that do not train |
| Releases carry the app's key | Today it is read from `google-client.json` in the profile | Do after approval |

## Steps (Google Cloud console, the owner's account)

1. Verify `getpicode.app` in [Search Console](https://search.google.com/search-console) with the same account.
2. *Google Auth Platform › Branding*: name **PiCode**, logo, home page `https://www.getpicode.app`, privacy
   `https://www.getpicode.app/legal/privacy`, terms `https://www.getpicode.app/legal/terms`, contact address.
3. *Data Access*: add the permissions below. The console labels each one sensitive or restricted.
4. *Audience*: publish the app (*In production*).
5. *Verification Center*: paste the justifications, the video link and submit.
6. Answer Google's emails.

## Justifications

| Permissions | Text to paste |
|---|---|
| `drive.file` | The agent creates and updates the files the user asks for. |
| `documents`, `documents.readonly` | Read a document the user names and make the edits they ask for. |
| `spreadsheets`, `spreadsheets.readonly` | Read ranges and write the values the user asks for. |
| `presentations`, `presentations.readonly` | Read a presentation and make the changes the user asks for. |
| `calendar.calendarlist.readonly`, `calendar.events.freebusy`, `calendar.events.readonly` | Tell the user what they have and when they are free. |
| `calendar.events` | Create, move and cancel the events the user asks for. |
| `tasks`, `tasks.readonly` | Show, add and complete the user's tasks. |
| `contacts.readonly`, `directory.readonly`, `userinfo.profile` | Find the address or details of the person the user names. |

Every permission asked for is one more thing to justify.

## Video (unlisted on YouTube, in English)

1. getpicode.app, then its privacy page at *Data from your Google account*.
2. In PiCode, *Connectors › Google Calendar › Install › Sign in*. The browser's address bar must show the client id,
   and the Google screen the app name and every permission.
3. One real use per permission: create a file in Drive, edit a document, a sheet and a
   slide, list and create an event, add a task, find a contact.
4. *Sign out*, then *Remove*.

Use a test account with made-up content.
