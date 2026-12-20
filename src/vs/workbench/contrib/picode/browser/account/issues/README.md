# Issues

GitHub issues and Jira tickets (Pro only): connect from *Connections*, see them in a *Status* panel and hand one to the chat with *Fix with pi*.

- `picodeConnectorService.ts`: the `IPicodeConnectorService` service. It connects (one-time code on GitHub; browser on Jira) and reads and edits issues **through the PiCode server**: it stores no tokens and does not talk to GitHub or Jira directly. Without a network it shows the last list.
- `picodeStatusIssues.ts`: one panel per service in the *Status* column (list, *Show N more*, *Refresh*, *Fix with pi*).
- `picodeIssuesView.ts`: the same panel as one more view in PiCode's container in the *Editor* layout, for Pro accounts only (context key `picode.account.isPro`).
- `picodeIssueActions.ts`: what *Fix with pi* does, when it is disabled and the failure messages.
- `picodeConnectorAuth.ts`, `picodeIssueSources.ts`, `picodeIssuePrompt.ts`: the pure logic (reading responses, callback with `state`, cleaning issue text). No editor imports, so it can be tested with `node --test` (`extensions/picode/test/picode-issue-*.test.ts`, `picode-connector-auth.test.ts`).
- `picodeIssuesEditor.ts`, `picodeIssuesEditorInput.ts`, `picodeIssues.contribution.ts`: the viewer, one editor tab per Jira project or GitHub repository (board or list, with the selected issue on the right). Opened with the `picode.issues.open` command.
- `picodeIssueBoard.ts`: the pure logic of the viewer (project statuses, columns, filters, initials). `extensions/picode/test/picode-issue-board.test.ts`.
- `picodeIssues.css`: styles for the connection code, the *Status* rows and the viewer.

Details and limits: [`docs/CUENTA.md`](../../../../../../../docs/CUENTA.md) · decision: ADR-042.
