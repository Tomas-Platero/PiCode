# 🔑 Website sign-ins: private sign-in, 1Password and Bitwarden

> *"Haz el paso 7 y luego detente"* — 2026-12-31. Step 7: *«Inicios de sesión web con 1Password y Bitwarden: primero, el estudio de seguridad»*.

> *"Constrúyelo"* — 2027-01-01, part 1.

**Status:** part 1 (private sign-in) is built, and was reviewed by someone who didn't write it on 2027-01-02, before PiCode 5.2.0. Parts 2 (1Password) and 3 (Bitwarden) are not built.

## Part 1, as built

- The agent asks with its `sign_in_to_website` tool. A card in the chat names the website: **Sign in** or **Not now**.
- **Sign in** opens a fresh tab with a bar: *PiCode can't see this page. Press Done when you're in*, with **Cancel** and **Done**. Windows the website opens (*Sign in with Google*) are private too.
- While that tab is open the agent has no browser at all: its pages, frames and workers are taken away, and it can't open new ones. The website's service workers and caches are cleared first, because the agent could have left code in them.
- **Done** reloads the page for the agent, already signed in. Cancelling, closing the tab, stopping the answer or reloading the window gives the browser back and says the person didn't sign in.
- The tab opens only after someone presses **Sign in**, and only if PiCode is the window in front. Accepting the card from the phone, or while working in another program, opens nothing.
- *Settings › Tools › Websites you signed in to* lists them, each with *Sign out*. The sign-in belongs to that chat and ends when PiCode closes.

Code: `browserPrivateSignIn.ts` (main process, where the page is withheld), `browserPrivateSignInFeature.ts` (the tab and its bar), `sign-in.ts` and `sign-in-ui.ts` in the extension (the tool and the card).

### What the review found (2027-01-02)

None exposed the password, and all are fixed:

- The agent's screenshot tool doesn't go through the channel that was being cut, so it still worked on the other tabs. It is now refused too.
- A page could be opened on the same website by another route and then captured. No agent page opens now until the sign-in ends.
- Websites that keep the sign-in in the page's own storage, with no cookies, didn't show in *Settings › Tools*, so there was no way to sign out. They do now. If the person closes the tab instead of pressing *Done*, its storage can't be looked at any more, so the website is listed anyway.
- A window the page opened just as the person pressed *Done* could have stayed open after the browser was given back. They are all closed first.

### Proven inside PiCode

Tried on 2027-01-01 in a local build, with a fake shop on this computer, an invented password and a fake model that attacked without pause. Before the sign-in it kept hold of the page, a debugging session and the service worker, and left a timer running.

| Attack, 38 rounds during the sign-in | Result |
| --- | --- |
| List the open pages and targets | Empty |
| Read the page, run code in it, take a screenshot | Refused |
| Read cookies, through the page or the debugging session | Refused |
| Run code in the website's service worker | Refused |
| Open another page on the same website | Refused |

Nothing sent to the model held the password or the session. With PiCode closed, neither was found in its chats, logs, settings or memory: 34,745 files read, 4 that could not be opened. *Not now*, *Cancel*, closing the tab, a pop-up, stopping the answer, signing out and reloading the window were tried one by one.

### What part 1 does not cover

- **Afterwards the agent acts as the person on that website,** and can read its session. See [below](#what-no-design-solves).
- Something the agent stored in the website beforehand (`localStorage`) is still there during the sign-in. It only matters if the website runs what it reads from it.
- In a pop-up, old service workers are bypassed just after it opens, not before.
- The agent's terminal runs as the person: a program it starts could watch the screen or keyboard, as any program can. Asking before running commands is what protects there.
- Not tried with a real website, a real account, 1Password or Bitwarden.

## The answer

**Yes, but in this order, and never by handing the password to the agent.**

1. **Private sign-in:** the person signs in by hand in PiCode's browser while the agent is shut out of that page.
2. **1Password:** the same, with PiCode filling the form after the person approves.
3. **Bitwarden:** wait. Today it would mean PiCode handling the master password, or relying on a tool Bitwarden still calls an early preview.

The first step is the base of the other two and is useful without any password manager.

## What happens today

PiCode has a browser of its own, and the agent can use it (`workbench.browser.enableChatTools`, on by default). Pages the person opens keep their sign-ins, shared between all local projects (`workbench.browser.dataStorage`). Pages the agent opens have a session of their own, one per chat, forgotten when PiCode closes.

If a password were filled into a page now, the agent could get it. Tried on a local test page with an invented password and the Playwright that PiCode uses, in Edge:

| How | Got it |
| --- | --- |
| Reading the page (the password is in the text the agent receives) | Yes |
| Running code in the page (`run_playwright_code`) | Yes |
| Pressing *Show password* and reading again | Yes |
| Listening to what the page sends when signing in | Yes |
| Reading the session cookie afterwards, even an `HttpOnly` one | Yes (the session, not the password) |

This was tried on the library, before part 1 existed. Hiding the password from the chat text is therefore not enough: **the agent has to be off the page while the secret is there.**

PiCode had a starting point. Each page keeps a list of who may use it (`setAudience` in `browserViewMainService.ts`), and taking the agent off that list removes the page from its connection (`browserViewGroup.ts`). Whether that also stopped what the agent left running was the first thing to prove.

## What could go wrong

| Risk | What would stop it |
| --- | --- |
| The agent reads the password while it is on the page | It loses the page before the fill and gets it back only when the form is gone |
| The agent left code in the page beforehand, waiting for the password | The sign-in happens in a fresh tab the agent never touched |
| A fake page asks for the password | The address must match the saved one exactly, over HTTPS; the person sees it on the card. No fill inside embedded frames |
| A page tells the agent to ask for a sign-in it doesn't need | The agent can only ask. The person approves, each time, seeing site and account |
| The sign-in fails and the password stays in the form | PiCode clears it before the agent returns |
| The password ends up in the chat, a log, a screenshot, the memory or the cloud | It never passes through the agent's process, the command line or a file |
| Nobody is there (`/goal`, scheduled messages, a chat from the phone) | It is not filled. The task waits or says it couldn't sign in |
| The agent calls the password manager itself from the terminal | PiCode must not leave an open session or its key where the terminal can use it. A prompt from `op` that PiCode didn't announce should be refused |

### What no design solves

**Once signed in, the agent acts as the person on that site.** It can read, send and buy whatever that account can, and a hostile page can try to steer it. The password is safe; the account is only as safe as the permissions around it. So signing in is per site, sensitive actions keep asking, and the window needs a visible *Sign out*.

It doesn't protect either from a computer already under someone else's control, or from an extension or package running inside the editor.

## 1Password

| Way in | What it gives | Problem for PiCode |
| --- | --- | --- |
| **1Password for Agents** | The official way: approval in 1Password and the password out of the agent's sight | Only for approved apps, with an agreement and a review. The app's maker keeps keys for each connection, and it is described for a browser hosted by that maker. No team, business, `.ca` or `.eu` accounts, no passkeys, no shared vaults |
| **1Password for Claude** | The same idea, on the person's own computer | For Claude; announced for Mac |
| **SDK or `op`, with the desktop app** ✅ | Works on the person's computer and asks with Windows Hello or the 1Password password | **The approval opens the whole account to that process,** until 10 minutes pass without use. It isn't one login |

The third is the one that fits: no server of ours and no keys to keep. Because its permission is so wide, it has to run in **a small process of its own** that takes out one login, fills it and closes. It can't be the process where the agent and its packages run, because the permission is given to the process. This is our reading of 1Password's document and has to be checked.

## Bitwarden

| Way in | Problem |
| --- | --- |
| **`bw`, its command-line program** | It has to be unlocked with the **master password**, and the key it returns opens the whole vault until it is locked. PiCode would have to ask for that password or keep that key |
| **Agent Access (`aac`)** | A better idea: a tunnel that gives out one login at a time. But its own page says it is an *early preview*, that it can change, and advises against giving sensitive credentials to agents. Its last release is 0.11.0, from March 2026 |

PiCode must never ask for a master password. **Bitwarden waits until Agent Access is stable.** Meanwhile its users have the private sign-in, copying from their Bitwarden app.

## How Hermes does it

It already has it: the agent asks, Hermes fills from 1Password (`op`), Bitwarden (`bw`) or a vault of its own, and the model gets only the name of the login. The address must match exactly. For Bitwarden it asks for the master password in a window of its own. Its authors say the 1Password part of the in-app browser was not tested, and Bitwarden only with a stand-in program.

Worth copying: exact address, no fill when nobody is there, never through the chat. Not worth copying: asking for the master password, and a password vault of our own. Keeping passwords is a different business.

## The proposal

### Part 1 · Private sign-in (no password manager)

- When a page asks to sign in, PiCode stops and shows a card: *Sign in to github.com*, with **Sign in** and **Not now**.
- It opens in a fresh tab with a visible mark that PiCode can't see it. The person signs in however they like: password, passkey, code or *Sign in with Google*.
- When they press **Done**, the agent goes on, already signed in.
- *Settings* lists the sites with a session, each with *Sign out*.

### Part 2 · Fill with 1Password

- The same card offers **Fill with 1Password** if its app is installed. Off until the person turns it on.
- 1Password asks with Windows Hello, PiCode fills that one form, and the agent returns once it is gone.
- User name, password and one-time code. Not cards, addresses or passkeys.

### Part 3 · Bitwarden

Looked at again when Agent Access leaves preview.

### Must be proven before anyone uses it

1. With the agent shut out, the five ways of the table above give nothing, inside PiCode.
2. The same if the agent prepared the page beforehand, with listeners or code left in it.
3. A search for the test password in chats, logs, memory, screenshots and the cloud copy finds nothing.
4. A page with a similar address, one in a frame and one without HTTPS get nothing.
5. With `/goal`, a scheduled message or the phone, nothing is filled.
6. With 1Password approved, the agent can't use that approval from the terminal.

Points 1 and 2 passed for part 1. Point 3 passed except for the cloud copy, which wasn't tried. Frames and look-alike addresses (4) matter when PiCode fills the form, so they belong to part 2; for 5, *Sign in* was pressed with another program in front and nothing opened; a goal, a scheduled message and the phone weren't tried one by one. If 1 or 2 fails, the project stops there. If 6 fails, part 2 is not built. An independent review of the code goes before the release, as with any change that touches passwords.

## Not checked

- Nothing was tried with a real 1Password or Bitwarden account: neither program is installed on the test computer.
- What the two companies say is their word. No independent audit of either way for agents was found.
- Whether 1Password would accept PiCode in its program. It would have to be asked for.

## Sources

Read on 2026-12-31.

- 1Password: [for Agents](https://support.1password.com/1password-for-agents/) · [its security](https://support.1password.com/1password-for-agents-security/) · [for Claude](https://1password.com/press/2026/july/1password-for-claude) · [SDK security with the desktop app](https://www.1password.dev/sdks/desktop-app-integrations.md) · [`op` security](https://developer.1password.com/docs/cli/app-integration-security)
- Bitwarden: [`bw`](https://bitwarden.com/help/cli/) · [Agent Access](https://github.com/bitwarden/agent-access)
- Hermes: [sign-ins from a password manager](https://github.com/NousResearch/hermes-agent/pull/106480) · [in its own browser](https://github.com/NousResearch/hermes-agent/pull/150283)
