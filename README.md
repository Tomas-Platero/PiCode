<!-- markdownlint-disable MD033 MD041 -->
<div align="center">

<img src="./resources/picode/picode-banner.png" alt="PiCode — Agentic Code Editor" width="100%" />

<h3>Bring your idea. Let's build it together.</h3>

<p>PiCode is a free, open-source code editor for Windows, with an AI partner by your side.<br />Talk an idea through, plan it, write it and test it together, and have the final say on every change.<br />Use the ChatGPT, Claude or Copilot plan you already pay for, or your own API key.</p>

<p>Write as much of the code as you like, and ask for a hand whenever you want one.</p>

<p>
<a href="https://github.com/Tomas-Platero/PiCode/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87_Download_for_Windows-3B9BFF?style=for-the-badge" alt="Download for Windows" /></a>
&nbsp;
<a href="https://www.getpicode.app"><img src="https://img.shields.io/badge/getpicode.app-1E1E1E?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
</p>

<p>
<a href="https://github.com/Tomas-Platero/PiCode/releases/latest"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FTomas-Platero%2FPiCode%2Fmaster%2Fproduct.json&query=%24.picodeVersion&label=PiCode&color=3B9BFF&style=flat-square" alt="PiCode version" /></a>
<a href="#-install-in-three-steps"><img src="https://img.shields.io/badge/Platform-Windows-1E1E1E?style=flat-square" alt="Platform: Windows" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B9BFF?style=flat-square&logo=opensourceinitiative&logoColor=white" alt="License: MIT" /></a>
<a href="https://github.com/Tomas-Platero/PiCode/wiki"><img src="https://img.shields.io/badge/docs-wiki-3B9BFF?style=flat-square&logo=readthedocs&logoColor=white" alt="Wiki" /></a>
</p>

<p>
<a href="https://www.getpicode.app/features">Features</a> ·
<a href="https://www.getpicode.app/compare">Compare</a> ·
<a href="https://www.getpicode.app/guides">Guides</a> ·
<a href="https://www.getpicode.app/faq">FAQ</a>
</p>

<br />

<img src="./resources/picode/screenshots/layout-agent.png" alt="PiCode with the chat in the center and the work it is doing beside it" width="100%" />

</div>

<br />

<table>
<tr>
<td align="center" width="33%">

### 🆓
**Free, for real**<br />
<sub>The whole editor and its agent are yours to use. No account, no trial.</sub>

</td>
<td align="center" width="33%">

### 🔌
**Bring your own AI**<br />
<sub>Already paying for ChatGPT, Claude or Copilot? Use that plan here, or any API key.</sub>

</td>
<td align="center" width="33%">

### 🧠
**It gets to know your project**<br />
<sub>It remembers what you've decided together, so you don't have to explain it all again.</sub>

</td>
</tr>
</table>

<img src="./resources/picode/divider.svg" width="100%" alt="" />

## ⚡ Install in three steps

1. **Download PiCode.** Head to the [latest release](https://github.com/Tomas-Platero/PiCode/releases/latest) and pick the file ending in `-setup.exe`. If you'd rather not install anything, grab the `.zip` and run it from any folder.
2. **Open it.** A short setup, right inside PiCode, walks you through your account, your layout, your AI and your phone. Each choice applies as you make it, and you can come back to it from the Welcome page.
3. **Ask for something.** Open one of your projects and tell the agent what you'd like to change. Something small is a lovely way to start.

> [!NOTE]
> PiCode runs on Windows for now. It isn't code-signed yet, so Windows may show you a SmartScreen warning the first time you open it.

<img src="./resources/picode/divider.svg" width="100%" alt="" />

## 🪟 Two ways to work

Some days you want to hand over the whole job. Other days you just want to write code in peace. PiCode has a layout for each, and you can switch between them with one click at the top right, with no restart.

<table>
<tr>
<td width="50%" valign="top">

#### 🤖 Agent
**For when the AI does the heavy lifting.** You explain what you need, the agent builds it, and you look over what changed. The chat takes center stage, as in the picture above.

</td>
<td width="50%" valign="top">

#### 🧑‍💻 Editor
**For when you're the one typing.** Your files and your code take center stage, with the chat by your side for whenever you want a hand. You can see it just below.

</td>
</tr>
</table>

<img src="./resources/picode/screenshots/layout-editor.png" alt="PiCode in the Editor layout, with the chat beside the code" width="100%" />

<img src="./resources/picode/divider.svg" width="100%" alt="" />

## ✨ What it's like to work with

### 🔍 You can trust what it writes

An AI that writes fast is only useful if you can keep up with it. So PiCode helps you see what it did:

- **⏪ Go back in time.** Undo any request, even days later, and even a file it deleted with a command.
- **👀 Nothing slips past you.** Files the agent changed stay marked until you've looked at them, like unread mail.
- **✅ Checked, point by point.** When it finishes, you see what you asked for and which command proved it.
- **📊 Pulse and savings.** See which AI works best for you, how much you've saved, and get a heads-up before switching models costs you more.

### 💬 It shares out the work, and checks with you first

When you ask for something big, like a review or a refactor, the agent can pass parts of it to specialist agents. A card in the chat tells you what each one is doing, in plain words, and you can keep chatting while they work.

And when something needs your go-ahead, like deleting a file or stopping a server, it asks you first. You can say yes, say no, or tell it what you'd prefer instead.

<img src="./resources/picode/screenshots/chat.png" alt="A specialist agent reviewing code while the chat carries on" width="100%" />

### 🌐 It looks at its own work

After changing a web page, the agent opens it in PiCode's built-in browser, tries out what it changed and fixes anything that looks wrong. By the time it tells you it's done, it has already had a look. You can also ask it to check any other page, including the one running on your `localhost`.

### 📋 It can plan before it builds

If you'd like to talk things through first, turn on **Plan** in the chat, or type `/plan`. The agent explores your project without changing anything and comes back with a plan for you to approve. The plan is saved with the conversation, so you can always go back to it.

### 🧠 It remembers how you like things

PiCode keeps the decisions you make along the way, so tomorrow's chat already knows what you agreed on today. If you have preferences, such as the language it should answer in or what to check with you first, write them in *Settings › Your agent › Your instructions*. Or simply say "from now on…" in the chat, and it will offer to remember it for you. For rules that belong to a single project, add an `AGENTS.md` file.

### 🎚️ You choose the AI behind it

You can use one model for everything, or give each agent its own, with a backup for when one fails. Once you find a mix you like, save it as a profile. You might keep one for every day, a cheaper one for small things and another for the hard problems, and switch from the chat in one click.

<img src="./resources/picode/screenshots/chat-settings.png" alt="The window where you set up your AI" width="100%" />

<details>
<summary><b>There's plenty more to discover</b></summary>

<br />

**In the chat**

- **Help finding the words.** Type a quick note, tap the ✨ next to Send, and PiCode turns it into a clear request. Nothing is sent until you say so, and Ctrl+Z brings your own words back.
- **Pictures too.** On a ChatGPT model, the agent can create and edit images with the plan you already pay for.
- **A memory you can see.** Whenever PiCode searches, reads or saves something in its memory, a small row in the chat tells you.
- **No surprises in the background.** If the agent picks up again after a background job, a quiet line lets you know, and Sessions shows which chats are still working.
- **Every conversation, saved.** Find an old chat, open it and carry on where you left off.
- **A goal to work towards.** Type `/goal` and what you want to achieve, and PiCode keeps going until it's done. You can pause or stop it at any time, and it always asks before publishing or deleting.
- **Skills from your own chats.** Type `/learn` and PiCode turns what you just did together into a skill it can repeat. You read it before it's saved.
- **Say it out loud.** Dictate with the microphone you choose, and list the names and terms it should recognize.

**Around the editor**

- **Everything at a glance.** The Status column shows what changed, what's still running, which tools are connected and which issues are waiting for you.
- **A home for what the agent makes.** Reports, web pages, pictures, PDFs, spreadsheets, Word documents, video and audio, all opened right inside the Library, with favorites, collections and a search that looks inside your files.
- **Settings in one place.** Your preferences, your account and your AI share one window with a search box, in five short groups. Every advanced setting is still there when you need it.
- **Themes you can try on.** Hover over a theme to see how it looks, and install it from Open VSX with a click.
- **Shortcuts you can look up.** The Keyboard page lists them all, with a search box.

**Making it yours**

- **A store for everything.** Apps, skills, extensions and themes in one page, with packs for what you want to do. Each page says whether PiCode's team has reviewed it.
- **Connect your apps.** The Connectors page adds Notion, Linear, Todoist, Sentry and other apps in a click, and you sign in from their card. Google apps and Asana are coming soon.
- **Connect your tools.** Add your own MCP servers in Connectors so the agent can use your docs, your databases or your favorite services.
- **Sign in without sharing your password.** When a website asks for your account, you sign in yourself in a private tab PiCode can't see, and it carries on from there.
- **Bring your setup with you.** Import instructions, skills, agents, commands and MCP servers from Claude Code, Codex, Cursor and other apps.
- **Always at hand on Windows.** Press Alt+Shift+Space to write to PiCode from any program, or Alt+Shift+K to search.
- **Start a chat from another app.** A task board or a script on your computer can hand the agent a job. Only your own Windows account can connect, and each job starts just once.
- **PiCode on your phone.** With the PiCode Mobile app on Android, you can start or continue a chat on your computer, answer its questions and read what it made. It also shows your connected apps and, with Pro, attaches GitHub and Jira issues to a message. It is off until you turn it on in *Settings › Remote Mobile*, it only works in the folders you allow, and each phone is paired with a QR and can be revoked.
- **A profile for each project.** Pin a set of models to a project, or let each editor profile bring its own.
- **Updates that stay out of your way.** PiCode, the agent, its packages and your extensions update on their own, and never in the middle of an answer.
- **A tour of what's new.** Each update shows you what changed, with demos you can try right there.
- **Your own language.** PiCode speaks English and 13 other languages, from Spanish to Japanese.

<table>
<tr>
<td width="60%" valign="top"><img src="./resources/picode/screenshots/settings.png" alt="The Settings window" width="100%" /></td>
<td width="40%" valign="top"><img src="./resources/picode/screenshots/status.png" alt="The Status column" width="100%" /></td>
</tr>
</table>

</details>

<img src="./resources/picode/divider.svg" width="100%" alt="" />

## ☁️ Free to use, Pro when you want more

Everything that runs on your computer is free, and you don't need an account to use it. Pro adds the things that live in the cloud, like finding your setup waiting for you on a new computer.

| | Free | Pro |
| --- | :---: | :---: |
| The editor, the chat and the agent | ✅ | ✅ |
| A PiCode account | Optional | ✅ |
| Your setup on every computer (your keys stay on yours) | — | ✅ |
| Last week's chats, wherever you are | — | ✅ |
| Your GitHub and Jira issues in the editor | — | ✅ |
| Share what the agent made with a link | 3 links | Up to 200 |
| Get comments back on what you share | — | ✅ |
| Safe copies in the cloud of the files the agent changes | — | ✅ |
| Your memory on every computer | — | ✅ |

You'll find the prices on the [plans page](https://www.getpicode.app/pricing).

With Pro, your GitHub and Jira issues come to you. Read what people report, move cards across your board and, when you're ready, hand one to the agent with *Fix with PiCode*.

<img src="./resources/picode/screenshots/issues.png" alt="A Jira board in PiCode" width="100%" />

<img src="./resources/picode/divider.svg" width="100%" alt="" />

## 🤝 Come say hello

Stuck on something, found a bug, or have an idea? We'd love to hear from you.

- **Want to learn how something works?** The [wiki](https://github.com/Tomas-Platero/PiCode/wiki) explains it.
- **Found a bug, or have an idea?** [Open an issue](https://github.com/Tomas-Platero/PiCode/issues/new/choose) and tell us about it.
- **Noticed a security problem?** Please report it privately, following our [security policy](SECURITY.md).
- **Want to help build PiCode?** Welcome! The [contributing guide](CONTRIBUTING.md) shows you where to start.

<details>
<summary><b>🔏 Your privacy, and how releases are built</b></summary>

<br />

It's fair to wonder what an editor with AI sends over the internet. PiCode connects to:

- **The AI providers you set up**, to send them your prompts.
- **`getpicode.app`**, to check for updates, sign you in to your account and share the links you create. With Pro, it also syncs your settings and chats and brings in your GitHub and Jira issues.
- **Open VSX**, for extensions, themes and languages, and the services its agent packages and updates come from.
- **The tools and pages you or the agent use**, such as MCP servers and websites.

Each update check also carries anonymous usage counts: your PiCode version, your system, and whether you used it today, this week or this month. They never include your code, chats, files or account, or anything that identifies you. If you'd rather not send them, turn them off during setup or in *Settings › Account › Privacy*. The [privacy policy](https://www.getpicode.app/legal/privacy) has the full story.

**About the releases.** Every one is built from this repository by GitHub Actions, never on a personal machine, and the update notices PiCode receives are signed. The Windows files themselves aren't code-signed yet.

</details>

<details>
<summary><b>🛠️ Building from source</b></summary>

<br />

One clone has everything. On Windows you'll need Git Bash, the Node version in [`.nvmrc`](.nvmrc), Python 3.11, Rustup, and Visual Studio 2022 with the Spectre-mitigated libraries. Not sure what you already have? The first command below tells you what's missing. Run them all from Git Bash:

```bash
node build/build-helpers.mjs requirements   # what this computer is missing
./build/build.sh -o                         # quick check: nothing installed or compiled
./build/build.sh                            # full build
```

If you prefer buttons, [`build/build-window.cmd`](build/build-window.cmd) opens a small window that runs the same build.

For more detail, see the [contributing guide](CONTRIBUTING.md), the [build guide](build/README.md), [howto-build](docs/howto-build.md) and [docs/CI.md](docs/CI.md). The internal docs in `docs/` are written in English.

**Why are there two version numbers?** The one you see on each release is PiCode's own. The editor reports VS Code's number, so that extensions keep installing. Both live in [`product.json`](./product.json), and [ADR-016](./docs/DECISIONS.md) explains why.

</details>

<br />

<div align="center">

### 🙏 Built on open source

<p><a href="https://github.com/VSCodium/vscodium"><img src="https://img.shields.io/badge/VSCodium-2F80ED?style=for-the-badge&logo=vscodium&logoColor=white" alt="VSCodium" /></a> <a href="https://pi.dev"><img src="https://img.shields.io/badge/Pi_coding_agent-1E1E1E?style=for-the-badge" alt="Pi" /></a> <a href="https://github.com/Gentleman-Programming/gentle-ai"><img src="https://img.shields.io/badge/Gentle_AI-1E1E1E?style=for-the-badge&logo=github&logoColor=white" alt="Gentle AI" /></a> <a href="https://github.com/Gentleman-Programming/engram"><img src="https://img.shields.io/badge/Engram-1E1E1E?style=for-the-badge&logo=github&logoColor=white" alt="Engram" /></a> <a href="https://www.electronjs.org"><img src="https://img.shields.io/badge/Electron-1E1E1E?style=for-the-badge&logo=electron&logoColor=9FEAF9" alt="Electron" /></a></p>

<sub>PiCode wouldn't exist without them. The editor comes from [VSCodium](https://github.com/VSCodium/vscodium) / [VS Code](https://github.com/microsoft/vscode), the agent from [Pi](https://pi.dev), and the way it works and remembers from [Gentle AI](https://github.com/Gentleman-Programming/gentle-ai) and [Engram](https://github.com/Gentleman-Programming/engram) by [Gentleman Programming](https://github.com/Gentleman-Programming). Thank you. Full attribution in [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md). PiCode is an independent project.</sub>

<br /><br />

Made with ❤️ by [Tomás Platero](https://tomasplatero.com)

</div>
