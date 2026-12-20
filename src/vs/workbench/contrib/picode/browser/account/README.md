# Account

The account pages (*Account* in the **Settings** window): email, plan and what Pro includes, cloud sync, connections and privacy.

- `picodeProEntitlement.ts`: the `IPicodeProEntitlement` service (signed in? Pro?) and the registry of Pro features. It is a display mirror: the server is what decides (`402`).
- `picodeAccountSections.ts`: puts the pages in the *Account* group of Settings and translates old links (`picode.account.open sync`). A new Pro feature adds its page with `registerAccountSection`.
- `picodeAccount*Section.ts`, `picodeConnectionsSection.ts`: the pages.
- `issues/`: the GitHub and Jira connectors: the service, the *Status* panels and *Fix with pi*. Sign-in lives in the cards of `picodeConnectionsSection.ts`.
- `picodeAccount.contribution.ts`: the `picode.account.open` command, which opens Settings on the account page.
