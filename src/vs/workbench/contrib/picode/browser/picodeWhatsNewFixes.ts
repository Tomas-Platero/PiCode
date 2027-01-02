/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';

/**
 * One thing a release fixed, written for the person using PiCode. The text is Markdown (a bold
 * lead, then one or two sentences) and is translated with the rest of the editor, unlike the
 * release page, which is only in English.
 */
export interface IWhatsNewFix {
	/** The version that first carries the fix (`2.0.1`). */
	readonly since: string;
	readonly text: string;
}

/**
 * What each release fixed, newest first. A fix release adds its entries here with `since` set to its
 * own version; the "Bugs fixed" page shows all of the current line (2.0.x), so a person who skipped
 * a fix release still sees it.
 */
export function whatsNewFixes(): readonly IWhatsNewFix[] {
	return [
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.fastStart', "**PiCode no longer freezes while it starts.** You can use the window while the agent gets ready."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.manyChats', "**Chats working at the same time aren't cut off.** With more than six open, PiCode could stop one that was still working. Each chat now also keeps its own tasks, agents and commands."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.addProject', "**Adding a project doesn't stop your chats.** PiCode no longer restarts to do it, and each chat goes on with its conversation."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.cloudMemory', "**A large memory now reaches the cloud.** With Pro, up to 10 MB compressed fits, instead of 3. If yours is larger, PiCode tells you."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.updateData', "**An interrupted update no longer blocks the next ones.** PiCode keeps both copies of your data and recovers what is missing when it opens."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.dictationStart', "**The first dictation no longer turns itself off.** It happened after opening PiCode or after five minutes without dictating. Words also keep all their letters while you speak."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.phoneNames', "**Chat names from your phone stay.** The first message no longer changes them, and you can rename a chat that is open on the computer."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.pagesUnder', "**Web pages no longer cover PiCode's windows.** An open page stays behind when you look at an image or answer a question."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.longChats', "**Long chats are summarized sooner.** PiCode now does it at 200,000 tokens, so they use less. You can change it in *Settings › Your agent*."),
		},
		{
			since: '5.2.0',
			text: localize('picodeWhatsNew.fix.unfinished', "**PiCode goes over unfinished tasks.** If it leaves any open, it looks at them again before finishing. You can turn this off in *Settings › Chat*."),
		},
		{
			since: '5.1.9',
			text: localize('picodeWhatsNew.fix.smallerUpdates', "**Updates download less.** From the next version on, PiCode downloads only what changed, whether you installed it or use the portable version, and even if you skipped a few versions. If a new version doesn't open, PiCode puts back the one you had."),
		},
		{
			since: '5.1.9',
			text: localize('picodeWhatsNew.fix.packageWayBack', "**Your packages can go back too.** PiCode now keeps the previous version of the packages you added yourself. If a new one doesn't load, PiCode puts back the one you had and tells you."),
		},
		{
			since: '5.1.8',
			text: localize('picodeWhatsNew.fix.portableInstall', "**The portable version updates itself again.** When you updated, PiCode closed and didn't come back with the new version. Now it updates, keeps your data and opens again when it finishes. If something goes wrong, it opens the version you had."),
		},
		{
			since: '5.1.8',
			text: localize('picodeWhatsNew.fix.chatModelsOnly', "**Models for other uses, out of the chat list.** If a model is set up for something else, like creating images, it no longer shows up when you choose one to chat with. Chat models that can also see images are still there."),
		},
		{
			since: '5.1.8',
			text: localize('picodeWhatsNew.fix.gentle560', "**Messages between chats without asking you.** Your agents can now write to other chats on this computer without asking you first. If you have code review on, it also starts without asking. Both come with the new version of Gentle AI."),
		},
		{
			since: '5.1.8',
			text: localize('picodeWhatsNew.fix.updateCutShort', "**A clearer message when an update is cut short.** If you close PiCode while its agent is updating, it goes back to the version you had when you open it again. The message used to say the new version didn't work. It now says the update didn't finish and that you can update again."),
		},
		{
			since: '5.1.7',
			text: localize('picodeWhatsNew.fix.updateLeftovers', "**Updates no longer take up disk space.** The portable version of PiCode could leave a copy of about 900 MB next to its folder after each update. It now deletes the ones it left and doesn't leave new ones."),
		},
		{
			since: '5.1.7',
			text: localize('picodeWhatsNew.fix.failureCause', "**Failed updates say why.** If a package, the memory engine or the built-in agent can't be updated, \"Copy details\" and \"Report on GitHub\" in the notice now include the cause. Your folders, accounts and keys are left out, and you can read the report before sending it."),
		},
		{
			since: '5.1.6',
			text: localize('picodeWhatsNew.fix.phoneConnectors', "**Connectors on your phone.** PiCode Mobile 1.2 shows your connected apps and whether any needs you to sign in again. With Pro, you can also attach GitHub and Jira issues to a message."),
		},
		{
			since: '5.1.6',
			text: localize('picodeWhatsNew.fix.memoryUpdate', "**The memory engine updates again.** After one update, the next ones could stop with \"could not be updated\". They now install normally, and your memories stay as they are."),
		},
		{
			since: '5.1.5',
			text: localize('picodeWhatsNew.fix.connectorsIcon', "**Connectors in one click in the Editor layout.** A new icon on the left, below Extensions, opens the page where you connect your apps."),
		},
		{
			since: '5.1.4',
			text: localize('picodeWhatsNew.fix.otherChats', "**Messages from your other chats now show up.** The chat that receives one shows the message and what PiCode answered, also when you open it again later. If it arrives while that chat is answering, you see it when you reopen it."),
		},
		{
			since: '5.1.4',
			text: localize('picodeWhatsNew.fix.agent1120', "**A newer built-in agent.** It fixes a moderate security problem, and a command that runs out of time now shows the right duration."),
		},
		{
			since: '5.1.3',
			text: localize('picodeWhatsNew.fix.cutUpdate', "**An update that was cut off no longer leaves the chat waiting.** PiCode now undoes it while it starts and tells you it is doing so. It can take a few minutes."),
		},
		{
			since: '5.1.3',
			text: localize('picodeWhatsNew.fix.gentle550', "**A new version of Gentle AI.** With gentle-pi 5.5.0 and Gentle AI 5.4.0, agents keep correcting what a check finds for as long as they are making progress."),
		},
		{
			since: '5.1.3',
			text: localize('picodeWhatsNew.fix.oneMessaging', "**One way for your chats to send each other messages.** PiCode now uses Gentle AI's own and removes the pi-intercom package. It asks your permission before sending, and /alias, /handover and /intercom-pool are gone."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.checkNow', "**Check now tells you what it found.** In *Settings › Updates* it shows that it is checking, then whether everything is up to date, what is new, or that it couldn't check."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.removeSkipped', "**You can remove packages PiCode doesn't load.** A package in PiCode's folder that the agent skips now has its own remove button in *Packages*."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.noStatusPage', "**One page less in Settings.** *Status* repeated what *Updates*, *Chat and agent* and *Providers & Models* already show. *Restart Agent* is still in the palette."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.openSite', "**PiCode asks before opening a website.** Its own window shows the site's logo and name, the full link, *Copy link*, and a box to always open links from that site."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.settingsTexts', "**Settings reads more clearly.** About sixty sentences were rewritten without file paths, and every error now says what to do."),
		},
		{
			since: '5.1.0',
			text: localize('picodeWhatsNew.fix.memory390', "**Memory engine 3.9.0.** PiCode's memory gets the latest fixes from engram 3.9.0 and gentle-engram 0.10.0."),
		},
		{
			since: '5.0.8',
			text: localize('picodeWhatsNew.fix.folderAccount', "**A project's settings can no longer change your account.** Who is signed in and whether your chats are copied to the cloud are now read only from your own settings. If you open projects from other people, update."),
		},
		{
			since: '5.0.7',
			text: localize('picodeWhatsNew.fix.commandCards', "**Command cards in the chat remember how they ended.** Open an old conversation and each command still shows whether it worked and the end of its output. A card also stops showing *Running* if the message it belonged to fails."),
		},
		{
			since: '5.0.7',
			text: localize('picodeWhatsNew.fix.agent1110', "**A new version of the built-in agent.** Claude Opus 5.6 and Claude Sonnet 5.6 are now available with an Anthropic account, and the Google AI Ultra plan starts with Gemini Helium."),
		},
		{
			since: '5.0.6',
			text: localize('picodeWhatsNew.fix.liveOutput', "**Background jobs and commands show their output while they run.** Starting a long job or a shell command now draws a card in the chat from the start, with the time and the output it prints. When it ends, the same card says how it went, and *Show output* opens it in a panel that keeps updating."),
		},
		{
			since: '5.0.5',
			text: localize('picodeWhatsNew.fix.discord', "**PiCode is now on Discord.** You'll find a Discord button in the About window, next to GitHub, and links on the website and in PiCode Mobile. Join the community to share what you build, get help and follow releases."),
		},
		{
			since: '5.0.4',
			text: localize('picodeWhatsNew.fix.nanModels', "**Every NaN model is now in the list.** The GPT models are back in the picker and work with tools, and each model shows the name NaN sends for it."),
		},
		{
			since: '5.0.3',
			text: localize('picodeWhatsNew.fix.phoneTasks', "**Tasks are now part of each chat on your phone.** The PiCode Mobile app shows the running and finished tasks of the conversation you have open, right above the message box. Tap one to see a command's live output or what an agent is doing, with its transcript. Chats you start from the phone report their own tasks too."),
		},
		{
			since: '5.0.3',
			text: localize('picodeWhatsNew.fix.tasksOpenLive', "**Tasks open with one click in Status.** A running command opens its live output and an agent opens its transcript; finished work folds into its own list."),
		},
		{
			since: '5.0.2',
			text: localize('picodeWhatsNew.fix.planSwitchNarrow', "**The Plan switch stays in sight in a narrow chat.** In the Editor layout the chat box can be quite narrow and Plan ended up under the «…» button. The chat bar now fits its controls in one row, with Plan always there."),
		},
		{
			since: '5.0.2',
			text: localize('picodeWhatsNew.fix.tasksInStatus', "**Tasks are back in Status.** The plan, the agents and the commands a chat is running show again next to Context and Memory, in both layouts. If you prefer them above the chat box as before, turn on *Show tasks and agents above the chat* in *Settings › Chat and agent*."),
		},
		{
			since: '5.0.0',
			text: localize('picodeWhatsNew.fix.debuggerUpdate', "**A few improvements in the debugger.** The JavaScript debugger is updated, *Clear Condition* removes a breakpoint's condition in one step, and the editor's menu no longer offers *Run to Cursor* in files that can't have breakpoints."),
		},
		{
			since: '5.0.0',
			text: localize('picodeWhatsNew.fix.updateFailure', "**When an update fails, you can share what happened.** The notice has *Copy details* and *Report on GitHub*. They include only the message, the editor version and your system."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.clickablePaths', "**Paths in answers are links now.** When PiCode writes the path of a folder or a file, like `D:\\projects\\notes`, you can click it: a folder opens in File Explorer and a file opens with the program that handles it."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.contextPerSession', "**Each conversation shows its own context.** Opening another chat no longer shows the context and the cost of the one you had before: Status follows the chat you have in front of you."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.planPerSession', "**A plan stays with its conversation.** A plan made in Plan mode no longer follows you into other chats: each plan shows up only in the session it was made in."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.draftAndThinking', "**What you typed and what the agent thought are still there.** Close PiCode or move to another chat and come back: the message you hadn't sent yet and the reasoning of the answer are back where you left them."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.switchKeepsWorking', "**Changing conversations doesn't stop the work.** If you move to another chat while the agent is busy, it keeps going in the background and the answer is waiting for you when you come back."),
		},
		{
			since: '4.0.10',
			text: localize('picodeWhatsNew.fix.extensionsShortcut', "**Extensions, one shortcut away.** Ctrl+Shift+X opens the Extensions page. In the Agent layout its icon is no longer in the right-hand bar, since the page is already under *Customization*."),
		},
		{
			since: '4.0.9',
			text: localize('picodeWhatsNew.fix.refreshProviders', "**Refresh your providers' models.** *Settings › Providers and models* has a *Refresh* button that asks each connected service for its current list and adds what is new, without touching the models you already had. That is how NaN now shows Claude Opus 5.5, Sonnet 5.5 and Haiku 5.5, GPT 6 Astra, GPT 6.1 Sol and Terra, and GLM 5.4; and when a service has no key or refuses it, Refresh tells you which."),
		},
		{
			since: '4.0.9',
			text: localize('picodeWhatsNew.fix.removeProvider', "**Any connected provider can be removed now.** The card of each connected provider has a *Remove* button with a confirmation: its models and its saved key leave PiCode, and the chat stops offering them. Before, providers like `omni` only let you change the key."),
		},
		{
			since: '4.0.9',
			text: localize('picodeWhatsNew.fix.modelFacts', "**Models now show their tools.** The list no longer marks everything as taking images and tools: it follows what each service says. GLM 5.3 and DeepSeek V4 Pro no longer show *Vision*, the GPT 6 models no longer show *Tools*, and some output sizes are corrected: GLM 5.3 and MiMo V2.6 Flash go from 33K to 131K, and Gemma 4 shows its 32K."),
		},
		{
			since: '4.0.9',
			text: localize('picodeWhatsNew.fix.extensionsOnRestart', "**Extensions and Artifacts no longer reopen on their own.** In the Agent layout, if you close PiCode while one of those pages is open, it is closed when you come back: only the chat, with no empty space beside it. Open them again from *Customization*."),
		},
		{
			since: '4.0.8',
			text: localize('picodeWhatsNew.fix.cutOffAnswer', "**An interrupted answer says so.** If you close PiCode while it is working, the conversation now tells you that the answer was cut off. Send another message to carry on."),
		},
		{
			since: '4.0.8',
			text: localize('picodeWhatsNew.fix.openChatWaiting', "**Needs attention leaves out the chat in front of you.** A new chat no longer shows up there while you are in it. It does when you move to another one and there is something for you to see."),
		},
		{
			since: '4.0.7',
			text: localize('picodeWhatsNew.fix.extensionsPage', "**Extensions have their own page.** Search, browse the popular categories, see what you have installed and update it. Open it with *Extensions* under *Customization*, or with its icon on the left in *Editor*."),
		},
		{
			since: '4.0.7',
			text: localize('picodeWhatsNew.fix.artifactsIcon', "**Artifacts, one click away in Editor.** A new icon on the left opens everything PiCode has made for you."),
		},
		{
			since: '4.0.6',
			text: localize('picodeWhatsNew.fix.pickedFileName', "**A cleaner message when you pick a file with @.** Choose a file from the list and you'll see just its name in your message. If you press ✨ to improve it, PiCode now takes those files into account too."),
		},
		{
			since: '4.0.6',
			text: localize('picodeWhatsNew.fix.shorterAtList', "**A shorter @ list.** It no longer shows the editor's internal tools, such as *@agent* or *@execute*, which did nothing in PiCode. You'll find your files sooner."),
		},
		{
			since: '4.0.6',
			text: localize('picodeWhatsNew.fix.byVersion', "**What's New, version by version.** The fixes are grouped under the version that brought them, and the list on the left marks what's new with a label."),
		},
		{
			since: '4.0.5',
			text: localize('picodeWhatsNew.fix.projectFiles', "**Files from your project when you type @ in the chat.** Type @ and your project's files show up right away. Keep typing and the list gets shorter until you find the one you want. If the session works in its own worktree, you'll see the files it has there."),
		},
		{
			since: '4.0.5',
			text: localize('picodeWhatsNew.fix.agentsKeepModel', "**Agents keep the model you chose for them.** With several chats open, starting a new one could leave some agents without their model and show an error in the chat. Now each agent keeps its own."),
		},
		{
			since: '4.0.5',
			text: localize('picodeWhatsNew.fix.gptAstra', "**GPT-6.3 Astra.** You can choose OpenAI's new model with a ChatGPT plan or an OpenAI key. It always thinks before it answers, so its reasoning can't be turned off."),
		},
		{
			since: '4.0.4',
			text: localize('picodeWhatsNew.fix.looseUpdates', "**Updates for Gentle AI, the memory and the built-in agent between versions.** PiCode wasn't offering them, so you had to wait for the next PiCode. Now they show up in *Settings › Updates* once they've been tested. Some Gentle AI versions will still arrive with a new PiCode."),
		},
		{
			since: '4.0.3',
			text: localize('picodeWhatsNew.fix.secondChat', "**Starting a second chat no longer gets in the way of the first.** The first chat could lose its temporary files while it was still working, and a technical error showed up. A technical note about searches no longer appears in replies either."),
		},
		{
			since: '4.0.3',
			text: localize('picodeWhatsNew.fix.backgroundOn', "**Background work is on from the start.** Gentle AI 5.3 lets your agents leave long jobs running while you keep chatting, and you'll find them in *Tasks*. If you turned it off, it stays off. You can change it in *Settings › Gentle AI*."),
		},
		{
			since: '4.0.2',
			text: localize('picodeWhatsNew.fix.realExamples', "**The examples in What's New are real.** The 4.0 pages now show requests, files and answers from PiCode itself, with the same buttons and messages you see when you use it."),
		},
		{
			since: '4.0.1',
			text: localize('picodeWhatsNew.fix.clearerNews', "**What's New is easier to read.** The 4.0 pages now say what each feature does, what its limits are and where to find it."),
		},
		{
			since: '3.2.1',
			text: localize('picodeWhatsNew.fix.googleUltra', "**Google AI Ultra joins the list.** If you pay for it, you can now sign in with it from Providers. Keep in mind that Google may review those chats and asks you to sign in again every 7 days."),
		},
		{
			since: '3.2.1',
			text: localize('picodeWhatsNew.fix.contextParts', "**A clearer picture of your context.** The newest parts of PiCode's instructions are now counted where they belong, so you can better see what is filling a chat."),
		},
		{
			since: '3.2.1',
			text: localize('picodeWhatsNew.fix.agentUpdate', "**A fresher agent inside.** The agent built into PiCode is up to date, with its latest improvements and fixes."),
		},
		{
			since: '3.2.0',
			text: localize('picodeWhatsNew.fix.setupClose', "**Closing the setup is just closing it.** Opening the setup again and closing it no longer brings back the reminder of steps you had already finished."),
		},
		{
			since: '3.2.0',
			text: localize('picodeWhatsNew.fix.nan', "**Replies with NaN models stay steady.** Gentle AI 5.2 fixes at its source the problem that could stop them."),
		},
		{
			since: '3.2.0',
			text: localize('picodeWhatsNew.fix.plainErrors', "**Problems in plain words.** When something doesn't work, PiCode says what happened and what to do, instead of showing a technical message."),
		},
		{
			since: '3.1.28',
			text: localize('picodeWhatsNew.fix.updateRecovery', "**Safer updates.** If an update doesn't work or is interrupted, PiCode can return to the previous version and keep your answers working."),
		},
		{
			since: '3.1.27',
			text: localize('picodeWhatsNew.fix.cloudSyncRef', "**Cloud sync keeps working.** PiCode no longer stops with \"Invalid ref\" when it resumes a sync: it reads the identifier the way the server sends it and repairs the one it had already saved, so your settings, agents and skills keep travelling between computers."),
		},
		{
			since: '3.1.26',
			text: localize('picodeWhatsNew.fix.gentleUpdateSafety', "**Updates that can't break PiCode.** PiCode now offers only the versions it has already tested, and if a new one still doesn't work, it goes back to the previous one on its own, so your answers keep working, also with NaN models."),
		},
		{
			since: '3.1.25',
			text: localize('picodeWhatsNew.fix.leanAgents', "**Agents start sooner.** Each agent now starts with only what it needs, so it's ready to work in about half the time it took before."),
		},
		{
			since: '3.1.24',
			text: localize('picodeWhatsNew.fix.agentPage', "**See what an agent thought.** Opening an agent from its card shows its reasoning right away, in the same soft amber as the chat. Each tool folds under its name, and inside it the command and its output, on light green when it worked and light red when it failed."),
		},
		{
			since: '3.1.24',
			text: localize('picodeWhatsNew.fix.syncFileIcons', "**Each file with its own icon.** In Cloud sync › Earlier copies, files no longer show a folder icon beside their own."),
		},
		{
			since: '3.1.23',
			text: localize('picodeWhatsNew.fix.syncBackups', "**Earlier copies open again.** In Settings › Cloud sync › Earlier copies, opening a saved copy no longer shows an error: you can look through what each copy holds again."),
		},
		{
			since: '3.1.23',
			text: localize('picodeWhatsNew.fix.syncRows', "**A tidier Cloud sync list.** The rows that could never hold anything, the editor's own MCP servers and prompt files, are gone: your MCP servers already travel with Agents. And the list's folder icons no longer show a broken symbol."),
		},
		{
			since: '3.1.22',
			text: localize('picodeWhatsNew.fix.reviewCard', "**Code review in one place.** Settings › Gentle AI now has a single Code review card: one switch for all your projects, an exception for the project you have open, and your four reviewers with their models, with a warning when one is missing. Changes apply right away, without opening a chat."),
		},
		{
			since: '3.1.22',
			text: localize('picodeWhatsNew.fix.commandColon', "**Chat commands keep their name.** Picking a command like `/gentle:yolo` from the `/` menu now writes it as it is, with its colon, instead of `/gentle yolo`."),
		},
		{
			since: '3.1.21',
			text: localize('picodeWhatsNew.fix.escapeFocus', "**Escape closes Settings straight away.** Open Settings and press Esc: it closes at once, with no need to click inside the window first."),
		},
		{
			since: '3.1.21',
			text: localize('picodeWhatsNew.fix.settingsPlain', "**A cleaner Settings window.** Pages no longer sit on a grey panel: lists like Packages blend with the window."),
		},
		{
			since: '3.1.21',
			text: localize('picodeWhatsNew.fix.importKeepsYours', "**Importing never takes anything away.** Bringing providers, models, sign-ins or settings over from the agent installed on your computer only adds what you don't have yet: your own sign-ins, models and default model stay as they were, and the model list updates right after."),
		},
		{
			since: '3.1.20',
			text: localize('picodeWhatsNew.fix.settingsEscape', "**Escape closes Settings.** Press Esc and the Settings window closes, even right after opening it. With text in its search box, the first Esc clears it."),
		},
		{
			since: '3.1.20',
			text: localize('picodeWhatsNew.fix.layoutKeepsChat', "**Switching layouts keeps your conversation.** Going between Agent and Editor no longer opens a new chat: the one you had open stays."),
		},
		{
			since: '3.1.20',
			text: localize('picodeWhatsNew.fix.editorSessionsList', "**The sessions list opens in Editor.** The button that shows your sessions next to the chat now always opens them."),
		},
		{
			since: '3.1.20',
			text: localize('picodeWhatsNew.fix.nanCredits', "**NaN usage is right again.** NaN now bills in credits, and Usage limits and the usage ring show what you really spent of your account's credits, and when they renew."),
		},
		{
			since: '3.1.19',
			text: localize('picodeWhatsNew.fix.mcpSignIn', "**Atlassian and Vercel stay signed in.** PiCode no longer asks you to sign in to them each time you open it: it renews the sign-in on its own. For Vercel, sign in once more after this update and it keeps working from then on."),
		},
		{
			since: '3.1.18',
			text: localize('picodeWhatsNew.fix.latestMarked', "**See at a glance what this update brings.** What's New puts this version's news first with a *New* label, and the list of fixes shows the latest ones apart from those of earlier updates."),
		},
		{
			since: '3.1.18',
			text: localize('picodeWhatsNew.fix.quickOpen', "**Jump to any conversation with Ctrl+P.** Pick *Go to Session* (or type `session `) to reopen a chat from the keyboard. In the Agent layout the list keeps to what you use, and background job output no longer crowds your recent files."),
		},
		{
			since: '3.1.17',
			text: localize('picodeWhatsNew.fix.profilesScroll', "**Agent profiles stay where you are.** Change a model or how much an agent thinks, and the page keeps its place instead of jumping back to the top."),
		},
		{
			since: '3.1.16',
			text: localize('picodeWhatsNew.fix.memoryInChat', "**See PiCode use its memory.** Every time PiCode searches, reads or saves its memory, the chat shows a row with a 🧠 that says what it did, like how many memories a search found."),
		},
		{
			since: '3.1.16',
			text: localize('picodeWhatsNew.fix.enhanceSparkle', "**A livelier ✨ button.** The button that improves your message twirls when you point at it and keeps twinkling while it works, instead of turning into a plain spinner."),
		},
		{
			since: '3.1.14',
			text: localize('picodeWhatsNew.fix.superYolo', "**Super YOLO, one click away.** Settings › Gentle AI now offers Super YOLO for new chats: PiCode never asks, except before touching private files like keys and passwords."),
		},
		{
			since: '3.1.14',
			text: localize('picodeWhatsNew.fix.outsideFolder', "**No more pile of permission cards.** When your workspace has several projects, PiCode looks into any of them without asking. For other folders it asks once, even if several steps need the same place."),
		},
		{
			since: '3.1.14',
			text: localize('picodeWhatsNew.fix.settingsReview', "**Settings that speak plainly.** We went through every Settings page: each option now says what it does, nothing technical gets in the way, and it all reads naturally in your language."),
		},
		{
			since: '3.1.13',
			text: localize('picodeWhatsNew.fix.thinkingColor', "**Thinking and answers, easy to tell apart.** PiCode's thinking now reads in a soft amber with a thin line beside it, so it never looks like the answer."),
		},
		{
			since: '3.1.13',
			text: localize('picodeWhatsNew.fix.colonCommands', "**/gentle:profiles works from the list.** Picking a command like /gentle:profiles from the slash list wrote \"/gentle profiles\", which PiCode didn't know. Both ways work now."),
		},
		{
			since: '3.1.13',
			text: localize('picodeWhatsNew.fix.reviewAgents', "**Code review agents in your profiles.** Agent profiles now list the agents that review your changes, under Code review. Give each one a model and reviews can start."),
		},
		{
			since: '3.1.13',
			text: localize('picodeWhatsNew.fix.readPlans', "**Read every plan in full.** Click the plan in Status or Tasks to open it as a document. Each plan is kept with its conversation, and Open Plan on a session lists them all."),
		},
		{
			since: '3.1.13',
			text: localize('picodeWhatsNew.fix.quietIssues', "**Issues only when connected.** GitHub and Jira issues no longer take room in Status until you connect them in Connectors."),
		},
		{
			since: '3.1.12',
			text: localize('picodeWhatsNew.fix.readableAnswers', "**Answers that are easier to read.** PiCode gets to the point first, then uses short paragraphs and lists, so you see what happened at a glance."),
		},
		{
			since: '3.1.12',
			text: localize('picodeWhatsNew.fix.gluedSentences', "**No more run-together sentences.** Every idea in PiCode's answers gets its own paragraph, so nothing blurs together."),
		},
		{
			since: '3.1.11',
			text: localize('picodeWhatsNew.fix.roomierChat', "**A roomier chat box.** The box where you write is taller, and its buttons and choices are bigger and easier to hit. They play their own little scene too, like the icons in Status."),
		},
		{
			since: '3.1.11',
			text: localize('picodeWhatsNew.fix.playfulIcons', "**Icons come alive.** Point at an icon in Settings, the top bar, the side tabs or the sessions column and it plays its own little scene: the sliders slide, the brush paints the palette, the pages turn, the side bar slides in. Don't want it? Turn off *Playful animations* in Accessibility, and the chat's robot stays still too."),
		},
		{
			since: '3.1.11',
			text: localize('picodeWhatsNew.fix.waveHello', "**PiCode says hello.** When you start a new chat, the little robot hops in, floats and blinks, and waves at you, again whenever you point at it. With Reduce motion on, it stays still."),
		},
		{
			since: '3.1.10',
			text: localize('picodeWhatsNew.fix.mcpLatest', "**PiCode speaks the newest MCP.** It talks to the newest MCP servers on its own. If a server asks for it, its menu in Settings › MCP servers has Use the newest MCP version, and the agent's own files now check themselves while you edit them."),
		},
		{
			since: '3.1.10',
			text: localize('picodeWhatsNew.fix.argvLocale', "**No more warning about a startup file on first launch.** Picking a language other than English in setup could leave a small settings file broken, and PiCode warned about it on every start. It now stays correct, and a file already affected is fixed for you."),
		},
		{
			since: '3.1.10',
			text: localize('picodeWhatsNew.fix.mcpOneLine', "**Local MCP servers keep starting.** A server written on one line, like npx -y …, now has its parts saved apart, so PiCode starts it on Windows too."),
		},
		{
			since: '3.1.9',
			text: localize('picodeWhatsNew.fix.layoutAfterClose', "**Closing your last folder keeps your layout.** The window no longer ends up half rearranged, with Status on the left and the status bar back. It stays just as you had it."),
		},
		{
			since: '3.1.8',
			text: localize('picodeWhatsNew.fix.loadingSkeletons', "**Loading looks like loading.** While PiCode starts up, Status, your conversations and your account show soft placeholders instead of blank spaces or a \"Nothing running\" nobody had checked, and nothing jumps when the real content arrives."),
		},
		{
			since: '3.1.7',
			text: localize('picodeWhatsNew.fix.agentsCard', "**Your agents, at a glance.** When PiCode hands work to other agents, the chat shows one card with each of them, what it's doing in plain words and how long it's been at it. Open in Tasks takes you to the full detail."),
		},
		{
			since: '3.1.7',
			text: localize('picodeWhatsNew.fix.carriedOn', "**What PiCode does on its own reads like it.** When PiCode picks up again after a background job, the chat shows a quiet line across the conversation instead of a message that looked like yours, with the job, its folded steps and what PiCode wrote."),
		},
		{
			since: '3.1.7',
			text: localize('picodeWhatsNew.fix.busySessions', "**Busy conversations say so.** In Sessions, a conversation whose agents are still working shows a spinner and how many are at it."),
		},
		{
			since: '3.1.7',
			text: localize('picodeWhatsNew.fix.inputCorners', "**The chat box keeps its rounded corners** while PiCode is working."),
		},
		{
			since: '3.1.6',
			text: localize('picodeWhatsNew.fix.artifactsNotes', "**Artifacts shows what PiCode made for you.** The notes PiCode writes to organise its own work, like its task lists and plans, no longer appear as cards in Artifacts."),
		},
		{
			since: '3.1.5',
			text: localize('picodeWhatsNew.fix.cacheNotice', "**No more false cache notices.** The notice that the prompt cache was missed no longer appears when you come back to an old conversation with another model: each provider keeps its own cache, so there was nothing to reuse. Nor does it appear for the small leftover every request has."),
		},
		{
			since: '3.1.5',
			text: localize('picodeWhatsNew.fix.changesCard', "**The changed-files card reads better.** The card under an answer shows its added and removed lines in its header, each file has its own row with its counts (new files too), and **Undo these changes** is now a quiet button under it."),
		},
		{
			since: '3.1.5',
			text: localize('picodeWhatsNew.fix.mcpOnce', "**Each MCP server shows once.** Servers with hyphens in their name no longer appear twice in Status, once with their logo and once with their initials."),
		},
		{
			since: '3.1.4',
			text: localize('picodeWhatsNew.fix.resumeSaved', "**Old conversations go on where they were.** Writing in a conversation you opened from Sessions started a new one instead of continuing it, so the reply forgot everything before. Now your message is added to that same conversation, with all its history."),
		},
		{
			since: '3.1.4',
			text: localize('picodeWhatsNew.fix.packagesList', "**Packages fill the page and read at a glance.** The list in Settings › Packages now uses all the room it has instead of stopping after a few rows. Each package shows its initial on a colour of its own when it has no picture, and its state has a colour: green when PiCode loads it, amber when it does not."),
		},
		{
			since: '3.1.3',
			text: localize('picodeWhatsNew.fix.sessionTransport', "**No more \"Session transport startup failed\" in the chat.** If you came over from beta or experimental, a folder PiCode uses to let your chats reach each other was copied without its private permissions, so every new chat warned about it. PiCode now sets it up again, and your chats can message each other as before."),
		},
		{
			since: '3.1.2',
			text: localize('picodeWhatsNew.fix.reviewTabs', "**The tabs on the right are back in Agent.** Files, search, changes, terminal and the rest are back as tabs on top of the right bar, so you can switch between them in one click, also after opening Extensions from the menu."),
		},
		{
			since: '3.1.1',
			text: localize('picodeWhatsNew.fix.shareOneClick', "**Sharing is one click away.** Every card in Artifacts has a link button to share it, or to copy its link once it’s shared, and shows when the link is on its way. The page your link opens looks better too: pictures go full screen, documents read like a page, and phones get a big Download button."),
		},
		{
			since: '3.1.1',
			text: localize('picodeWhatsNew.fix.viewerTitleBar', "**The picture preview keeps clear of the window buttons.** Its top bar used to slide under minimize, maximize and close. Now it sits just below, so Add to chat and the other buttons are easy to reach."),
		},
		{
			since: '3.0.3',
			text: localize('picodeWhatsNew.fix.pi170', "**A newer agent and JavaScript debugger come built in.** If a model file has a typo, the chat now tells you instead of just saying the model was not found. The agent no longer sends its own install report, so Help make PiCode better is now only about PiCode."),
		},
		{
			since: '3.0.2',
			text: localize('picodeWhatsNew.fix.layoutPerWindow', "**Each window keeps its own layout.** With two PiCode windows open, one can be in Agent and the other in Editor: switching one no longer switches the other. Each folder remembers its layout, and a new window opens in the one you picked last."),
		},
		{
			since: '3.0.2',
			text: localize('picodeWhatsNew.fix.startName', "**PiCode shows its own name in Start.** Pinned to the Start menu, PiCode appeared under a borrowed name. Now it says PiCode, as it should."),
		},
		{
			since: '3.0.1',
			text: localize('picodeWhatsNew.fix.imageAfterSwitch', "**Pictures stay whole when you switch chats.** Coming back to a conversation with a generated image no longer leaves just a thin strip of it: the whole picture is there, right where you left it."),
		},
		{
			since: '3.0.1',
			text: localize('picodeWhatsNew.fix.cropClear', "**Cropping looks clean.** While you pick the part to keep, the picture just dims a little, and only what falls outside your selection stays dimmed. No more chat showing through the photo."),
		},
		{
			since: '3.0.1',
			text: localize('picodeWhatsNew.fix.moveToStable', "**Moving to the one PiCode brings everything along.** If you had tried the stable version before, coming over from beta or experimental now brings your account, your layout and your agent setup in full. The old stable copy is kept aside, nothing is deleted."),
		},
		{
			since: '2.4.15',
			text: localize('picodeWhatsNew.fix.generatedImages', "**Every generated image shows up in the chat.** Whatever tool or model makes it, the picture appears right in the chat with its preview, also when the tool only saves a file or hands back a link."),
		},
		{
			since: '2.4.6',
			text: localize('picodeWhatsNew.fix.gentlePage', "**Gentle AI has a page of its own.** In Settings, right under Agents: how your agents talk to you, what they may do without asking, and a new switch to let them keep long jobs running while you chat."),
		},
		{
			since: '2.4.6',
			text: localize('picodeWhatsNew.fix.jobCards', "**Finished background jobs look right again.** When a job ends, the chat shows its card with how it went and its last lines of output, without the odd boxes that terminal colours used to leave behind."),
		},
		{
			since: '2.4.5',
			text: localize('picodeWhatsNew.fix.fasterStart', "**PiCode gets going much sooner.** Opening a window used to get the agent ready up to three times over, and everything froze while it did. Now it gets ready once, and your model list and slash commands appear right away."),
		},
		{
			since: '2.4.5',
			text: localize('picodeWhatsNew.fix.updateMemoryLock', "**Updates no longer get stuck on \"Access denied\".** If an update installs when you close PiCode, the memory helper now closes first, so the installer can finish."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.autoEverything', "**Automatic covers everything.** PiCode, its agent, packages and your extensions now update on their own, without opening a console window, and never in the middle of an answer."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.memoryInPlace', "**Check your memory right where you are.** The check now answers on the same page, with a clear verdict and only what needs a look."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.profilesInAgents', "**Profiles live with your agents.** Choosing the model each agent works with is now the first tab of Agents, right next to your own agents."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.shortcutList', "**All your shortcuts at a glance.** The Keyboard page lists every shortcut, with a search box to find one fast."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.moreAccessibility', "**More ways to make PiCode comfortable.** Underlined links, a thicker cursor, dimmed panels, smooth scrolling and more, in Accessibility."),
		},
		{
			since: '2.4.4',
			text: localize('picodeWhatsNew.fix.noDeadEnds', "**No dead ends.** Using your own agent is greyed out until there's one on your computer, and it tells you why."),
		},
		{
			since: '2.4.3',
			text: localize('picodeWhatsNew.fix.settingsLabels.warm', "**Settings that speak your language.** Options are named the way you already know them from other editors, so there's nothing new to learn."),
		},
		{
			since: '2.4.3',
			text: localize('picodeWhatsNew.fix.editorStatus.warm', "**Status in the Editor layout too.** Everything at a glance, the same panel whichever layout you prefer."),
		},
		{
			since: '2.4.2',
			text: localize('picodeWhatsNew.fix.piProblems.warm', "**PiCode lets you know when something's off.** If an extension can't load or a saved chat can't get its model back, you'll see a short note in the chat instead of wondering what happened."),
		},
		{
			since: '2.4.2',
			text: localize('picodeWhatsNew.fix.thinkingLevels.warm', "**Only the options your model really has.** If a model can't think at a certain level, that choice is greyed out, so what you pick is what you get."),
		},
		{
			since: '2.4.2',
			text: localize('picodeWhatsNew.fix.toolsReal.warm', "**Tools shows PiCode's real tools.** Each one has its own switch, and turning it off really turns it off."),
		},
		{
			since: '2.4.2',
			text: localize('picodeWhatsNew.fix.packageInstalls.warm', "**No more endless waiting.** Installing a package that needs a password now tells you clearly instead of hanging."),
		},
		{
			since: '2.4.1',
			text: localize('picodeWhatsNew.fix.shareUsage.warm', "**You decide whether to help.** Sharing anonymous counts to improve PiCode is your choice, and you can change it anytime in your account. Your code and chats always stay yours."),
		},
		{
			since: '2.4.0',
			text: localize('picodeWhatsNew.fix.keysStayHome.warm', "**Your keys stay with you.** Your provider and server keys never travel to the cloud; everything else still syncs."),
		},
		{
			since: '2.3.2',
			text: localize('picodeWhatsNew.fix.questionFreeze', "**The chat no longer freezes when PiCode asks you something.** A question or a confirmation arriving while PiCode was answering could hang the whole window before the question was shown. It now appears and waits for your answer."),
		},
		{
			since: '2.3.1',
			text: localize('picodeWhatsNew.fix.windowAlerts', "**Usage alerts belong to each window.** Every limit (5-hour, weekly, billing period…) has its own bell: set an alert on the weekly window without the 5-hour one going off too. The alerts you had are copied to each window of their model."),
		},
		{
			since: '2.3.1',
			text: localize('picodeWhatsNew.fix.updateSpinner', "**Update all no longer spins its cloud.** While PiCode updates, the button shows a progress spinner instead, and the memory engine is restarted once instead of twice."),
		},
		{
			since: '2.3.1',
			text: localize('picodeWhatsNew.fix.stillIcons', "**What's New icons stay still.** The step you pick in a demo kept its icon spinning; now only progress spinners turn."),
		},
		{
			since: '2.2.7',
			text: localize('picodeWhatsNew.fix.engineOrphan', "**The memory engine closes with PiCode.** When PiCode was opened and closed quickly, the memory engine could stay running on its own and keep files busy. Now the last window to close always stops the engine PiCode started, and so does PiCode itself when it quits."),
		},
		{
			since: '2.2.7',
			text: localize('picodeWhatsNew.fix.statusTidy', "**Status is tidier.** The cards line up in rows, an Updates card no longer shows up empty, and every colour follows your theme."),
		},
		{
			since: '2.2.7',
			text: localize('picodeWhatsNew.fix.updateNotice', "**The update notice speaks your language.** It said \"memory engine\" in English; it now uses your language."),
		},
		{
			since: '2.2.4',
			text: localize('picodeWhatsNew.fix.contextEditor', "**Context is also in the Editor layout.** The PiCode panel now opens with Context, drawn the same as in Status, and Compact session is a single button that explains itself when you point at it."),
		},
		{
			since: '2.2.3',
			text: localize('picodeWhatsNew.fix.updateRestart', "**Updates install when PiCode restarts again.** The new version was downloaded but the switch never happened, because the helper that lets chats message each other kept your profile busy. PiCode now closes it first, and the installer waits for the profile to be free."),
		},
		{
			since: '2.0.4',
			text: localize('picodeWhatsNew.fix.lostFolder', "**Conversations whose folder is gone now ask first.** Opening one lets you continue in the folder that is open or copy the conversation into it, instead of carrying on silently."),
		},
		{
			since: '2.0.4',
			text: localize('picodeWhatsNew.fix.cacheCost', "**The cost in Status counts the cache warm-ups.** What PiCode spends between turns to keep the prompt cache warm is now added, so the total is no longer too low."),
		},
		{
			since: '2.0.3',
			text: localize('picodeWhatsNew.fix.language', "**What's New now speaks your language.** The list of fixes is translated, and the window keeps the news of this version line together with every fix since."),
		},
		{
			since: '2.0.2',
			text: localize('picodeWhatsNew.fix.whatsNew', "**What's New opens after every update.** Updates that only fix things now show their fixes here, and the window no longer opens blank."),
		},
		{
			since: '2.0.2',
			text: localize('picodeWhatsNew.fix.updateAccess', "**Updating no longer stops at \"Access denied\".** The memory engine that PiCode carries now closes right before the update replaces its folder."),
		},
		{
			since: '2.0.1',
			text: localize('picodeWhatsNew.fix.jira', "**Connecting Jira no longer depends on your browser.** Some browsers never opened PiCode again after you agreed on Atlassian's page. Now a PiCode page shows which account gets the connection, you confirm it there, and the editor notices by itself."),
		},
	];
}
