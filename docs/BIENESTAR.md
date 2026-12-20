# 💚 Wellbeing: breaks, quiet hours and a report

Goal: a **Wellbeing** page in *Settings*, like the one in Claude's desktop app, with three
blocks: break reminders, quiet hours and a report on how pi is used.
Decision: ADR-051 in [`DECISIONS.md`](DECISIONS.md).

> *"Me gustaría algo de esto"* — 2026-12-01, on Claude's *Settings › Wellbeing* page
> (break reminders, quiet hours and *Your report*).

## What the person sees

In **Settings › Preferences › Wellbeing** (heart icon, after *Keyboard*):

| Block | What it does |
| --- | --- |
| ☕ **Break reminders** | *Remind me after* (Off, 30 min, 45 min, 1 h, 90 min, 2 h) and *Then remind me every* (10–60 min). After that stretch with pi, a gentle notice appears with **Snooze 15 min** and **Change reminders**. Off by default. |
| 🔕 **Quiet hours** | Seven round buttons with the days (in the editor's language) and *From → To* every half hour. The row says *Off*, *On* or *Quiet now*. If you write to pi during those hours, a notice reminds you **once per span**, with **Change quiet hours**. It never blocks. |
| 📈 **Your report** | *View* opens the report below, without leaving the page: last 7 or 30 days, four figures (conversations, time together, messages sent, days with pi), one bar per day, a 24-hour strip with the most active hour and the late-night percentage, and three lists: projects, models and conversations that took the most time. If more than 20 % of the time was between 22:00 and 06:00, it suggests setting quiet hours. |

Everything works the same in *Agent* and *Editor*: the *Settings* window is the same in both layouts, and
the notices are the editor's.

## How it works

- **Time with pi** (`picodeWellbeingData.ts`): activity counts as sending a message and every minute
  pi is working (response, queued messages or background jobs, the same as the status
  pill). Ten minutes without activity are a break: the next activity starts a new span. The notice waits until the window has focus and, with two windows open, only one shows it
  (shared mark in the application storage).
- **Quiet hours**: a span that crosses midnight belongs to the day it starts (Friday
  22:00–08:00 covers Saturday's early hours even if Saturday has no hours of its own).
- **Report** (`extensions/picode/src/wellbeing-report.ts`, order `picode.wellbeing.report`): reads
  pi's transcripts in the PiCode profile (`<perfil>/sessions/*/*.jsonl`) that changed in the period.
  Active time is the sum of gaps between entries of up to 5 minutes; longer gaps are
  pauses. Only conversations with at least one message from the person are counted, and
  delegations to other agents are left out (header with `parentSession`). Topics are the titles pi gives
  its conversations. Only figures, folder names, model names and titles reach the editor: never the
  text of conversations, and nothing leaves the machine.

## Settings

| Key | Default value |
| --- | --- |
| `picode.wellbeing.breakReminders.after` | `0` (off) |
| `picode.wellbeing.breakReminders.every` | `30` |
| `picode.wellbeing.quietHours.days` | `[]` (0 Sunday … 6 Saturday) |
| `picode.wellbeing.quietHours.start` | `"22:00"` |
| `picode.wellbeing.quietHours.end` | `"08:00"` |

## Tests

- `src/vs/workbench/contrib/picode/browser/test/picodeWellbeingData.test.ts`: when the notice is due,
  the break that restarts the span, snoozing, turning off, quiet hours (daytime, nighttime, no days) and
  the report figures.
- `extensions/picode/test/wellbeing-report.test.ts` (part of `npm run test:connector`): active time
  without long pauses, rankings, delegations and period, a day by day, and that only
  transcripts from the period are opened.

## Known limits

- Time with pi is counted per window; the shared mark only prevents a double notice.
- The report does not distinguish time reading a response from time waiting: it counts what lies
  between entries in the conversation.
- The website (`PiCode-Website`) has the page for this feature in *What's New*.
