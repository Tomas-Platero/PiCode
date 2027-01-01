# 🗺️ Repository map

> **Generated** with `node build/docs.mjs map` — do not edit by hand.
> Each folder is described by **the first line of its own `README.md`**:
> if it says "no README" here, the gap is listed below.

## 📊 Status

- **28** folders documented · **22** without a README.
- Root files described: 14.

## 🌳 Tree

```text
├── .github/ — ⚠️ no README
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── build_failure.yml
│   │   ├── config.yml
│   │   ├── feature_request.yml
│   │   └── question.yml
│   ├── workflows/
│   │   ├── ci.yml
│   │   ├── pins.yml
│   │   └── release.yml
│   └── PULL_REQUEST_TEMPLATE.md
├── build/ — build/ builds PiCode from its own source tree, and the source tree is this repository. There is no picode-source/ folder and no download: the…
│   ├── agent-sdk/ — Per-platform agent SDK production. Each VS Code build (darwin-arm64, linux-x64, Alpine REH, etc.) uploads its own platform's SDK tarballs to…
│   │   ├── agents/
│   │   │   ├── claude/
│   │   │   │   ├── package-lock.json
│   │   │   │   └── package.json
│   │   │   └── codex/
│   │   │       ├── package-lock.json
│   │   │       └── package.json
│   │   ├── test/
│   │   │   └── versionSync.test.ts
│   │   ├── common.ts
│   │   ├── package.ts
│   │   ├── produce.ts
│   │   ├── README.md
│   │   └── upload.ts
│   ├── checker/ — ⚠️ no README
│   │   ├── layersChecker.ts
│   │   ├── layersTypeCheck.ts
│   │   ├── tsconfig.browser.json
│   │   ├── tsconfig.electron-browser.json
│   │   ├── tsconfig.electron-main.json
│   │   ├── tsconfig.electron-utility.json
│   │   ├── tsconfig.node.json
│   │   └── tsconfig.worker.json
│   ├── checksums/ — ⚠️ no README
│   │   ├── electron.txt
│   │   ├── explorer-dll.txt
│   │   ├── nodejs.txt
│   │   └── vscode-sysroot.txt
│   ├── codex/ — ⚠️ no README
│   │   ├── test/
│   │   │   └── checkProtocolSync.test.ts
│   │   ├── check-protocol-sync.ts
│   │   ├── codex-version.txt
│   │   ├── generate-protocol.d.mts
│   │   └── generate-protocol.mjs
│   ├── dictation-runtime/ — ⚠️ no README
│   │   ├── common.ts
│   │   ├── nuget.ts
│   │   ├── package.ts
│   │   ├── produce.ts
│   │   └── upload.ts
│   ├── distribution/ — Operator guide for build/distribution/. The strategy behind these files is in docs/DISTRIBUTION.md; this file is the short runbook.
│   │   ├── engram.json
│   │   ├── gentle-ai.json
│   │   ├── LICENSE-engram.txt
│   │   ├── picode-icon.svg
│   │   ├── picode.ico
│   │   ├── picode.svg
│   │   ├── README.md
│   │   ├── runtime.json
│   │   └── settings.json
│   ├── lib/
│   │   ├── gulp/
│   │   │   ├── facade.ts
│   │   │   └── task.ts
│   │   ├── mangle/
│   │   │   ├── index.ts
│   │   │   ├── renameWorker.ts
│   │   │   └── staticLanguageServiceHost.ts
│   │   ├── policies/
│   │   │   ├── basePolicy.ts
│   │   │   ├── booleanPolicy.ts
│   │   │   ├── copyPolicyDto.ts
│   │   │   ├── exportPolicyData.ts
│   │   │   ├── numberPolicy.ts
│   │   │   ├── objectPolicy.ts
│   │   │   ├── policyData.jsonc
│   │   │   ├── policyDataMerge.ts
│   │   │   ├── policyGenerator.ts
│   │   │   ├── render.ts
│   │   │   ├── stringEnumPolicy.ts
│   │   │   ├── stringPolicy.ts
│   │   │   └── types.ts
│   │   ├── stylelint/
│   │   │   ├── validateDesignTokens.ts
│   │   │   ├── validateHasSelectors.ts
│   │   │   ├── validateVariableNames.ts
│   │   │   └── vscode-known-variables.json
│   │   ├── test/
│   │   │   ├── fixtures/
│   │   │   │   └── policies/
│   │   │   │       ├── darwin/
│   │   │   │       │   ├── en-us/
│   │   │   │       │   ├── fr-fr/
│   │   │   │       │   └── com.visualstudio.code.oss.mobileconfig
│   │   │   │       ├── linux/
│   │   │   │       │   └── policy.json
│   │   │   │       └── win32/
│   │   │   │           ├── en-us/
│   │   │   │           ├── fr-fr/
│   │   │   │           └── CodeOSS.admx
│   │   │   ├── agentHostDependencies.test.ts
│   │   │   ├── booleanPolicy.test.ts
│   │   │   ├── checkCyclicDependencies.test.ts
│   │   │   ├── copilot.test.ts
│   │   │   ├── extensionTarget.test.ts
│   │   │   ├── hygiene.test.ts
│   │   │   ├── i18n.test.ts
│   │   │   ├── layersChecker.test.ts
│   │   │   ├── npmInstallCommand.test.ts
│   │   │   ├── numberPolicy.test.ts
│   │   │   ├── objectPolicy.test.ts
│   │   │   ├── osProxyResolver.test.ts
│   │   │   ├── policyConversion.test.ts
│   │   │   ├── policyDataMerge.test.ts
│   │   │   ├── render.test.ts
│   │   │   ├── rootAnchoredHas.test.ts
│   │   │   ├── stringEnumPolicy.test.ts
│   │   │   ├── stringPolicy.test.ts
│   │   │   └── stylelint.test.ts
│   │   ├── tsb/
│   │   │   ├── builder.ts
│   │   │   ├── index.ts
│   │   │   ├── transpiler.ts
│   │   │   └── utils.ts
│   │   ├── typings/
│   │   │   ├── @vscode/
│   │   │   │   └── gulp-electron.d.ts
│   │   │   ├── asar.d.ts
│   │   │   ├── cgmanifest.json
│   │   │   ├── chromium-pickle-js.d.ts
│   │   │   ├── event-stream.d.ts
│   │   │   ├── gulp-azure-storage.d.ts
│   │   │   ├── gulp-bom.d.ts
│   │   │   ├── gulp-buffer.d.ts
│   │   │   ├── gulp-gunzip.d.ts
│   │   │   ├── gulp-vinyl-zip.d.ts
│   │   │   ├── rcedit.d.ts
│   │   │   ├── stream.d.ts
│   │   │   ├── ternary-stream.d.ts
│   │   │   └── vscode-gulp-watch.d.ts
│   │   ├── watch/
│   │   │   ├── index.ts
│   │   │   ├── watch-win32.ts
│   │   │   └── watcher.exe
│   │   ├── asar.ts
│   │   ├── azureFeed.ts
│   │   ├── builtInExtensions.ts
│   │   ├── builtInExtensionsCG.ts
│   │   ├── bundle.ts
│   │   ├── checkCyclicDependencies.ts
│   │   ├── compilation.ts
│   │   ├── copilot.ts
│   │   ├── date.ts
│   │   ├── dependencies.ts
│   │   ├── electron.ts
│   │   ├── esbuild.ts
│   │   ├── extensions.ts
│   │   ├── extensionTarget.ts
│   │   ├── extractExtensionPoints.ts
│   │   ├── fetch.ts
│   │   ├── formatter.ts
│   │   ├── getVersion.ts
│   │   ├── git.ts
│   │   ├── i18n.resources.json
│   │   ├── i18n.ts
│   │   ├── inlineMeta.ts
│   │   ├── monaco-api.ts
│   │   ├── nls-analysis.ts
│   │   ├── nls.ts
│   │   ├── node.ts
│   │   ├── npmPackage.ts
│   │   ├── optimize.ts
│   │   ├── osProxyResolver.ts
│   │   ├── preLaunch.ts
│   │   ├── propertyInitOrderChecker.ts
│   │   ├── reporter.ts
│   │   ├── screenshotBlocksCi.ts
│   │   ├── screenshotDiffReport.ts
│   │   ├── standalone.ts
│   │   ├── stats.ts
│   │   ├── treeshaking.ts
│   │   ├── tsconfigUtils.ts
│   │   ├── tsgo.ts
│   │   ├── typeScriptLanguageServiceHost.ts
│   │   └── util.ts
│   │   └── … 41 files in total
│   ├── linux/
│   │   ├── debian/
│   │   │   ├── calculate-deps.ts
│   │   │   ├── dep-lists.ts
│   │   │   ├── install-sysroot.ts
│   │   │   └── types.ts
│   │   ├── rpm/
│   │   │   ├── calculate-deps.ts
│   │   │   ├── dep-lists.ts
│   │   │   └── types.ts
│   │   ├── dependencies-generator.ts
│   │   └── libcxx-fetcher.ts
│   ├── monaco/ — ⚠️ no README
│   │   ├── LICENSE
│   │   ├── monaco.d.ts.recipe
│   │   ├── monaco.usage.recipe
│   │   ├── package.json
│   │   ├── README-npm.md
│   │   ├── README.md
│   │   ├── ThirdPartyNotices.txt
│   │   └── version.txt
│   ├── next/ — ⚠️ no README
│   │   ├── devTunnelsShims/
│   │   │   ├── buffer.js
│   │   │   ├── empty.cjs
│   │   │   ├── process.js
│   │   │   └── vscodeJsonrpc.cjs
│   │   ├── test/
│   │   │   ├── build-fast.test.ts
│   │   │   ├── nls-sourcemap.test.ts
│   │   │   ├── private-to-property.test.ts
│   │   │   └── transpile.test.ts
│   │   ├── build-fast.ts
│   │   ├── devTunnelsWeb.ts
│   │   ├── devTunnelsWebEntry.js
│   │   ├── index.ts
│   │   ├── nls-plugin.ts
│   │   ├── private-to-property.ts
│   │   └── transpile.ts
│   ├── npm/ — ⚠️ no README
│   │   ├── gyp/
│   │   │   ├── custom-headers/
│   │   │   │   └── v8-source-location.h
│   │   │   ├── package-lock.json
│   │   │   └── package.json
│   │   ├── check-allow-scripts.ts
│   │   ├── dirs.ts
│   │   ├── fast-install.ts
│   │   ├── installCommand.ts
│   │   ├── installStateHash.ts
│   │   ├── mixin-telemetry-docs.ts
│   │   ├── postinstall.ts
│   │   ├── preinstall.ts
│   │   ├── update-all-grammars.ts
│   │   ├── update-distro.ts
│   │   └── update-localization-extension.ts
│   ├── release-notes/ — The description that sits above the changelog on each release page. The summary grouped by kind of change (new features, fixes, performance…) is…
│   │   ├── README.md
│   │   └── stable.md
│   ├── rspack/ — ⚠️ no README
│   │   ├── cssSourceMarkerLoader.mts
│   │   ├── package-lock.json
│   │   ├── package.json
│   │   ├── rspack.serve-out.config.mts
│   │   └── workbench-rspack.html
│   ├── vite/ — ⚠️ no README
│   │   ├── index-workbench.ts
│   │   ├── index.html
│   │   ├── index.ts
│   │   ├── mobile-multi-diff-worker.ts
│   │   ├── mobile-multi-diff.html
│   │   ├── mobile-multi-diff.ts
│   │   ├── package-lock.json
│   │   ├── package.json
│   │   ├── setup-dev.ts
│   │   ├── style.css
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   ├── workbench-electron.ts
│   │   ├── workbench-vite-electron.html
│   │   └── workbench-vite.html
│   ├── win32/
│   │   ├── i18n/
│   │   │   ├── Default.zh-cn.isl
│   │   │   ├── Default.zh-tw.isl
│   │   │   ├── messages.de.isl
│   │   │   ├── messages.en.isl
│   │   │   ├── messages.es.isl
│   │   │   ├── messages.fr.isl
│   │   │   ├── messages.hu.isl
│   │   │   ├── messages.it.isl
│   │   │   ├── messages.ja.isl
│   │   │   ├── messages.ko.isl
│   │   │   ├── messages.pt-br.isl
│   │   │   ├── messages.ru.isl
│   │   │   ├── messages.tr.isl
│   │   │   ├── messages.zh-cn.isl
│   │   │   └── messages.zh-tw.isl
│   │   ├── code.iss
│   │   ├── inno_updater.exe
│   │   ├── signature.ts
│   │   ├── update-data.test.mjs
│   │   └── vcruntime140.dll
│   ├── archive-staging.test.mjs
│   ├── auto-release.mjs
│   ├── auto-release.test.mjs
│   ├── branding.mjs
│   ├── build-builder.cmd
│   ├── build-cli.sh
│   ├── build-cli.test.mjs
│   ├── build-connector.sh
│   ├── build-fast.sh
│   ├── build-helpers.mjs
│   ├── build-installer.sh
│   ├── build-live.sh
│   ├── build-run.sh
│   ├── build-window.cmd
│   ├── build-window.ps1
│   ├── build.mjs
│   ├── build.sh
│   ├── buildConfig.ts
│   ├── buildfile.ts
│   ├── check-picode-ui.mjs
│   ├── checks.mjs
│   ├── data-hold.sh
│   ├── dev.mjs
│   ├── docs.mjs
│   ├── engram-runtime.sh
│   ├── filters.ts
│   ├── gentle-runtime.sh
│   ├── gulpfile.cli.ts
│   ├── gulpfile.compile.ts
│   ├── gulpfile.editor.ts
│   ├── gulpfile.extensions.ts
│   ├── gulpfile.hygiene.ts
│   ├── gulpfile.ts
│   ├── gulpfile.vscode.ts
│   ├── gulpfile.vscode.web.ts
│   ├── gulpfile.vscode.win32.ts
│   ├── hotfix.mjs
│   ├── hotfix.test.mjs
│   ├── hygiene.ts
│   ├── l10n.mjs
│   ├── package-lock.json
│   ├── package.json
│   ├── pi-runtime.sh
│   ├── piece-lists.mjs
│   ├── pin-smoke-specs.mjs
│   ├── pin-smoke.ps1
│   ├── pins.mjs
│   ├── pins.test.mjs
│   ├── README.md
│   ├── release.mjs
│   ├── release.test.mjs
│   ├── setup-npm-registry.ts
│   ├── smoke-lists.mjs
│   ├── smoke-pins.mjs
│   ├── smoke-pins.test.mjs
│   ├── stage-distribution.sh
│   ├── stylelint.ts
│   ├── test-deps.mjs
│   ├── tested-pins.mjs
│   ├── tested-pins.test.mjs
│   ├── ts-resolve-loader.mjs
│   ├── tsconfig.json
│   └── verify-gentle-runtime.mjs
│   └── … 63 files in total
├── cli/ — Upstream folder: files are not documented one by one here. It is the source of the code command (the VS Code CLI) as it descends from… · ⬆️ upstream, no breakdown
├── docs/ — The papers that decide how everything fits together. The owner's own words live in AGENTS.md, and their dated log in REGISTRO.md; the public face…
│   ├── examples/ — Examples you can run as they are to try PiCode features from outside the editor.
│   │   ├── README.md
│   │   └── start-pi-session.ps1
│   ├── AGENT-PROFILES.md
│   ├── AGENTE-DIARIO.md
│   ├── AJUSTES.md
│   ├── ALWAYS-AT-HAND.md
│   ├── APRENDER-SKILLS.md
│   ├── ARCHITECTURE.md
│   ├── ARTEFACTOS.md
│   ├── BIENESTAR.md
│   ├── CAMBIOS.md
│   ├── CI.md
│   ├── CONTROL-DEL-PC.md
│   ├── CUENTA.md
│   ├── DECISIONS.md
│   ├── DISENO.md
│   ├── DISTRIBUTION.md
│   ├── ENGRAM.md
│   ├── ENHANCE.md
│   ├── ENTRADA-LOCAL.md
│   ├── ESCRIBIR.md
│   ├── gentle-pi-nan-issue-draft.md
│   ├── GITHUB.md
│   ├── GOAL-MODE.md
│   ├── GOOGLE-VERIFICATION.md
│   ├── HARNESS.md
│   ├── HELPER-MODELS.md
│   ├── HOTFIX.md
│   ├── howto-build.md
│   ├── IDIOMAS.md
│   ├── IMPORTAR.md
│   ├── INICIOS-DE-SESION.md
│   ├── INSTRUCCIONES.md
│   ├── MAPA.md
│   ├── MAQUINA-DEL-TIEMPO.md
│   ├── MOBILE-RELE.md
│   ├── mobile-remote-control.md
│   ├── MOBILE-SYNC.md
│   ├── MOBILE.md
│   ├── NOVEDADES-MOTOR.md
│   ├── PANEL-DE-CONTROL.md
│   ├── PERMISOS.md
│   ├── PICODE-4.md
│   ├── PINS.md
│   ├── PLUGINS.md
│   ├── PRO-NUBE.md
│   ├── README.md
│   ├── relay-test-vectors-v2.json
│   ├── RELEASE-4.0.0.md
│   ├── RELEASES.md
│   ├── RENDIMIENTO.md
│   ├── SESION-NUEVA.md
│   ├── SETTINGS.md
│   ├── TAREAS.md
│   ├── TIENDA.md
│   ├── UN-CANAL.md
│   ├── VISION.md
│   ├── VOZ.md
│   └── VSCODE-1148.md
│   └── … 57 files in total
├── extensions/ — Almost everything here is upstream: the extensions VS Code ships with (git, json, markdown, typescript-language-features…), as they descend from…
│   ├── picode/ — The piece that makes the chat exist. It is the bridge between the editor and pi: it registers the agent in the chat, discovers providers and models,…
│   │   ├── askpass/ — The helper git, ssh and sudo -A ask for a password when a pi command needs one: it asks the PiCode window, which prompts for it in a masked box, and…
│   │   │   ├── picode-askpass.cmd
│   │   │   ├── picode-askpass.js
│   │   │   ├── picode-askpass.sh
│   │   │   └── README.md
│   │   ├── computer/ — The Windows helper PiCode uses to look at and drive a window (docs/CONTROL-DEL-PC.md).
│   │   │   ├── helper.cs
│   │   │   ├── helper.ps1
│   │   │   └── README.md
│   │   ├── l10n/ — Everything the connector says to the user, in all 13 PiCode languages. The code asks for the sentence with vscode.l10n.t(''); the editor looks that…
│   │   │   ├── bundle.l10n.cs.json
│   │   │   ├── bundle.l10n.de.json
│   │   │   ├── bundle.l10n.es.json
│   │   │   ├── bundle.l10n.fr.json
│   │   │   ├── bundle.l10n.it.json
│   │   │   ├── bundle.l10n.ja.json
│   │   │   ├── bundle.l10n.json
│   │   │   ├── bundle.l10n.ko.json
│   │   │   ├── bundle.l10n.pl.json
│   │   │   ├── bundle.l10n.pt-br.json
│   │   │   ├── bundle.l10n.ru.json
│   │   │   ├── bundle.l10n.tr.json
│   │   │   ├── bundle.l10n.zh-cn.json
│   │   │   ├── bundle.l10n.zh-tw.json
│   │   │   └── README.md
│   │   ├── media/
│   │   │   ├── picode-activity.svg
│   │   │   ├── picode-light.svg
│   │   │   ├── picode-status.svg
│   │   │   └── picode.svg
│   │   ├── schemas/ — The JSON schemas pi publishes for its files (mcp.json, models.json, settings.json), copied as they are from the pi package pinned in…
│   │   │   ├── mcp.schema.json
│   │   │   ├── models.schema.json
│   │   │   ├── README.md
│   │   │   └── settings.schema.json
│   │   ├── skills/ — Skills that PiCode gives pi on top of the ones in its profile, one folder each with its SKILL.md. They travel inside the editor and pi loads them for…
│   │   │   ├── castilian-humanizer/
│   │   │   │   ├── references/
│   │   │   │   │   ├── fuentes.md
│   │   │   │   │   ├── palabras-delatan.md
│   │   │   │   │   └── patrones-estructurales.md
│   │   │   │   └── SKILL.md
│   │   │   ├── chat-visuals/
│   │   │   │   └── SKILL.md
│   │   │   ├── go-testing/
│   │   │   │   ├── references/
│   │   │   │   │   └── examples.md
│   │   │   │   └── SKILL.md
│   │   │   ├── humanizer/
│   │   │   │   ├── LICENSE
│   │   │   │   └── SKILL.md
│   │   │   ├── systemic-issue-triage/
│   │   │   │   └── SKILL.md
│   │   │   ├── web-preview/
│   │   │   │   └── SKILL.md
│   │   │   └── README.md
│   │   ├── src/
│   │   │   ├── agent-bridge-task.ts
│   │   │   ├── agent-cards.ts
│   │   │   ├── agent-preload-worker.ts
│   │   │   ├── agent-preload.ts
│   │   │   ├── agent-profiles-live.ts
│   │   │   ├── agent-profiles-ui.ts
│   │   │   ├── agent-profiles.ts
│   │   │   ├── agent-progress-live.ts
│   │   │   ├── agent-todo.ts
│   │   │   ├── agent-transcript-panel.ts
│   │   │   ├── agent-transcript.ts
│   │   │   ├── agent-warmup.ts
│   │   │   ├── agent.ts
│   │   │   ├── agents.ts
│   │   │   ├── answer-text.ts
│   │   │   ├── app-clients.ts
│   │   │   ├── app-connectors.ts
│   │   │   ├── artifacts.ts
│   │   │   ├── ask-permission.ts
│   │   │   ├── askpass.ts
│   │   │   ├── background-cards.ts
│   │   │   ├── background-jobs.ts
│   │   │   ├── bundled-skills.ts
│   │   │   ├── chat-commands.ts
│   │   │   ├── chat-edits.ts
│   │   │   ├── chat-images.ts
│   │   │   ├── chat-recovery.ts
│   │   │   ├── chat-style.ts
│   │   │   ├── child-trace.ts
│   │   │   ├── cloud-bundle.ts
│   │   │   ├── cloud-copies.ts
│   │   │   ├── cloud-files.ts
│   │   │   ├── cloud-memory.ts
│   │   │   ├── cloud-native.ts
│   │   │   ├── command-card-files.ts
│   │   │   ├── command-output.ts
│   │   │   ├── command-registry.ts
│   │   │   ├── commands.ts
│   │   │   ├── compaction-limit.ts
│   │   │   ├── compare-models.ts
│   │   │   ├── computer-control.ts
│   │   │   ├── computer-helper.ts
│   │   │   ├── computer-labels.ts
│   │   │   ├── computer-policy.ts
│   │   │   ├── context-breakdown.ts
│   │   │   ├── context.ts
│   │   │   ├── control-panel.ts
│   │   │   ├── customizations.ts
│   │   │   ├── declarations.ts
│   │   │   ├── diff-stat.ts
│   │   │   ├── display-language.ts
│   │   │   ├── distribution-root.ts
│   │   │   ├── editor-context.ts
│   │   │   ├── endpoint.ts
│   │   │   ├── engram-activation.ts
│   │   │   ├── engram-leases.ts
│   │   │   ├── engram.ts
│   │   │   ├── extension-notices.ts
│   │   │   ├── extension.ts
│   │   │   ├── failure-details.ts
│   │   │   ├── fetch-retry.ts
│   │   │   ├── folder-trust.ts
│   │   │   ├── generated-images.ts
│   │   │   ├── gentle-agents-store.ts
│   │   │   ├── gentle-models-ui.ts
│   │   │   ├── gentle-models.ts
│   │   │   ├── gentle-review-runtime.ts
│   │   │   ├── gentle-settings.ts
│   │   │   ├── goal-guard.ts
│   │   │   ├── goal-mode-ui.ts
│   │   │   ├── goal-mode.ts
│   │   │   ├── google-plugins.ts
│   │   │   ├── helper-models.ts
│   │   │   ├── helper-run.ts
│   │   │   ├── image-generation.ts
│   │   │   ├── import-assistants.ts
│   │   │   ├── import-catalog.ts
│   │   │   ├── import-extensions.ts
│   │   │   ├── import-project.ts
│   │   │   ├── import-toml.ts
│   │   │   ├── import-yaml.ts
│   │   │   ├── instruction-proposal.ts
│   │   │   ├── instructions-ui.ts
│   │   │   ├── instructions.ts
│   │   │   ├── l10n.ts
│   │   │   ├── late-turn.ts
│   │   │   ├── learn-skill-ui.ts
│   │   │   ├── learn-skill.ts
│   │   │   ├── learned-commands.ts
│   │   │   ├── left-behind-packages.ts
│   │   │   ├── light-model.ts
│   │   │   ├── live-output-panel.ts
│   │   │   ├── log-line.ts
│   │   │   ├── login.ts
│   │   │   ├── mcp-add.ts
│   │   │   ├── mcp-confirm.ts
│   │   │   ├── mcp-cwd.ts
│   │   │   ├── mcp-health.ts
│   │   │   ├── mcp-notice.ts
│   │   │   ├── mcp-provider.ts
│   │   │   ├── mcp-sampling.ts
│   │   │   ├── mcp-scopes.ts
│   │   │   ├── mcp.ts
│   │   │   ├── mcpServers.ts
│   │   │   ├── mcpTools.ts
│   │   │   ├── memory-cards.ts
│   │   │   ├── memory-client.ts
│   │   │   ├── memory-paging.ts
│   │   │   ├── memory-tools.ts
│   │   │   ├── memory-update.ts
│   │   │   ├── memory-view.ts
│   │   │   ├── model-info.ts
│   │   │   ├── models-cache.ts
│   │   │   ├── new-session-offer-ui.ts
│   │   │   ├── new-session-offer.ts
│   │   │   ├── npm-run.ts
│   │   │   ├── office-preview-panel.ts
│   │   │   ├── office-preview.ts
│   │   │   ├── onboarding-addons.ts
│   │   │   ├── onboarding-host.ts
│   │   │   ├── onboarding-settings.ts
│   │   │   ├── onboarding.ts
│   │   │   ├── outside-path.ts
│   │   │   ├── package-warnings.ts
│   │   │   ├── packages-data.ts
│   │   │   ├── packages-install.ts
│   │   │   ├── packages-manage.ts
│   │   │   ├── packages-registry.ts
│   │   │   ├── packages-updates.ts
│   │   │   ├── past-conversations-window.ts
│   │   │   ├── past-conversations.ts
│   │   │   ├── perf-timings.ts
│   │   │   ├── permissions.ts
│   │   │   ├── phone-chat-sync.ts
│   │   │   ├── pi-notices.ts
│   │   │   ├── piConfig.ts
│   │   │   ├── piLocate.ts
│   │   │   ├── piSdk.ts
│   │   │   ├── plan-mode-ui.ts
│   │   │   ├── plan-mode.ts
│   │   │   ├── plan-steps.ts
│   │   │   ├── plugin-accounts.ts
│   │   │   ├── plugins.ts
│   │   │   ├── product-env.ts
│   │   │   ├── product-inner.ts
│   │   │   ├── product-mcp.ts
│   │   │   ├── product-packages.ts
│   │   │   ├── profile-import.ts
│   │   │   ├── profile-models-signature.ts
│   │   │   ├── progress.ts
│   │   │   ├── project-trust.ts
│   │   │   ├── prompt-enhance.ts
│   │   │   ├── provider-auth.ts
│   │   │   ├── provider-models.ts
│   │   │   ├── provider-stream.ts
│   │   │   ├── providerIds.ts
│   │   │   ├── providers-list.ts
│   │   │   ├── providers.ts
│   │   │   ├── pulse-live.ts
│   │   │   ├── pulse.ts
│   │   │   ├── replace-file.ts
│   │   │   ├── report-checks.ts
│   │   │   ├── review-commands.ts
│   │   │   ├── review-git.ts
│   │   │   ├── review-mode.ts
│   │   │   ├── review-repo.ts
│   │   │   ├── reviewed-packages.ts
│   │   │   ├── runtime.ts
│   │   │   ├── schedule-tool.ts
│   │   │   ├── session-actions.ts
│   │   │   ├── session-branch-commands.ts
│   │   │   ├── session-cwd.ts
│   │   │   ├── session-folder.ts
│   │   │   ├── session-git.ts
│   │   │   ├── session-problems.ts
│   │   │   ├── session-transcript.ts
│   │   │   ├── session-usage.ts
│   │   │   ├── session-worktree.ts
│   │   │   ├── sessions-backup.ts
│   │   │   ├── sessions-digest.ts
│   │   │   ├── sessions-provider.ts
│   │   │   ├── sessions-register.ts
│   │   │   ├── sessions-resume.ts
│   │   │   ├── share-comments-live.ts
│   │   │   ├── share-comments.ts
│   │   │   ├── shared-work.ts
│   │   │   ├── sign-in-ui.ts
│   │   │   ├── sign-in.ts
│   │   │   ├── startup-status.ts
│   │   │   ├── status-contract.ts
│   │   │   ├── status-data.ts
│   │   │   ├── store-run.ts
│   │   │   ├── store-skills.ts
│   │   │   ├── subagent-failure.ts
│   │   │   ├── subagent-model-fallback.ts
│   │   │   ├── subscription-usage.ts
│   │   │   ├── subscriptions.ts
│   │   │   ├── tasks-rows.ts
│   │   │   ├── tasks-view.ts
│   │   │   ├── tested-versions.ts
│   │   │   ├── theme-catalog.ts
│   │   │   ├── theme-gallery.ts
│   │   │   ├── theme-types.ts
│   │   │   ├── time-machine-live.ts
│   │   │   ├── token-vault.ts
│   │   │   ├── turn-snapshots.ts
│   │   │   ├── unfinished-work.ts
│   │   │   ├── unread-changes.ts
│   │   │   ├── unread-live.ts
│   │   │   ├── update-recovery.ts
│   │   │   ├── updates-check.ts
│   │   │   ├── usage-data.ts
│   │   │   ├── usage-history.ts
│   │   │   ├── user-data-path.ts
│   │   │   ├── voice-controller.ts
│   │   │   ├── voice-engine.ts
│   │   │   ├── voice-fork.ts
│   │   │   ├── voice-install.ts
│   │   │   ├── voice-model.ts
│   │   │   ├── voice-session.ts
│   │   │   ├── voice-worker.ts
│   │   │   ├── wellbeing-report.ts
│   │   │   ├── wizard-models.ts
│   │   │   └── workspace-area.ts
│   │   │   └── … 224 files in total
│   │   ├── test/
│   │   │   ├── fixtures/ — Test programs the tests compile and open themselves: computer-test-window.cs is the dedicated window used to test computer control without touching…
│   │   │   │   ├── computer-test-window.cs
│   │   │   │   └── README.md
│   │   │   ├── account-access.test.ts
│   │   │   ├── agent-bridge-task.test.ts
│   │   │   ├── agent-cards.test.ts
│   │   │   ├── agent-preload.test.ts
│   │   │   ├── agent-prepare.test.ts
│   │   │   ├── agent-profiles-live.test.ts
│   │   │   ├── agent-profiles.test.ts
│   │   │   ├── agent-progress-live.test.ts
│   │   │   ├── agent-todo.test.ts
│   │   │   ├── agent-transcript.test.ts
│   │   │   ├── agent-warmup.test.ts
│   │   │   ├── agents.test.ts
│   │   │   ├── answer-text.test.ts
│   │   │   ├── app-connectors.test.ts
│   │   │   ├── artifacts.test.ts
│   │   │   ├── ask-permission.test.ts
│   │   │   ├── askpass.test.ts
│   │   │   ├── background-cards.test.ts
│   │   │   ├── background-jobs.test.ts
│   │   │   ├── bundled-skills.test.ts
│   │   │   ├── chat-commands.test.ts
│   │   │   ├── chat-edits.test.ts
│   │   │   ├── chat-images.test.ts
│   │   │   ├── chat-recovery-agent.test.ts
│   │   │   ├── chat-recovery.test.ts
│   │   │   ├── chat-style.test.ts
│   │   │   ├── child-trace.test.ts
│   │   │   ├── cloud-bundle.test.ts
│   │   │   ├── cloud-files.test.ts
│   │   │   ├── cloud-memory.test.ts
│   │   │   ├── cloud-native.test.ts
│   │   │   ├── command-output.test.ts
│   │   │   ├── command-registry.test.ts
│   │   │   ├── compaction-limit.test.ts
│   │   │   ├── compare-models.test.ts
│   │   │   ├── computer-control-live.test.ts
│   │   │   ├── computer-control.test.ts
│   │   │   ├── context-breakdown.test.ts
│   │   │   ├── context.test.ts
│   │   │   ├── control-panel.test.ts
│   │   │   ├── customizations.test.ts
│   │   │   ├── declarations.test.ts
│   │   │   ├── diff-stat.test.ts
│   │   │   ├── disabled-tools.test.ts
│   │   │   ├── display-language.test.ts
│   │   │   ├── distribution-root.test.ts
│   │   │   ├── editor-tools.test.ts
│   │   │   ├── engram-leases.test.ts
│   │   │   ├── engram-runtime.test.ts
│   │   │   ├── engram.test.ts
│   │   │   ├── extension-notices.test.ts
│   │   │   ├── failure-details.test.ts
│   │   │   ├── generated-images.test.ts
│   │   │   ├── gentle-agents-store.test.ts
│   │   │   ├── gentle-models.test.ts
│   │   │   ├── gentle-review-runtime.test.ts
│   │   │   ├── gentle-settings.test.ts
│   │   │   ├── goal-guard.test.ts
│   │   │   ├── goal-mode.test.ts
│   │   │   ├── helper-models.test.ts
│   │   │   ├── image-generation.test.ts
│   │   │   ├── import-assistants.test.ts
│   │   │   ├── import-catalog.test.ts
│   │   │   ├── instruction-proposal.test.ts
│   │   │   ├── instructions.test.ts
│   │   │   ├── late-turn.test.ts
│   │   │   ├── learn-skill.test.ts
│   │   │   ├── learned-commands.test.ts
│   │   │   ├── left-behind-packages.test.ts
│   │   │   ├── light-model.test.ts
│   │   │   ├── log-line.test.ts
│   │   │   ├── mcp-add.test.ts
│   │   │   ├── mcp-command.test.ts
│   │   │   ├── mcp-confirm.test.ts
│   │   │   ├── mcp-cwd.test.ts
│   │   │   ├── mcp-discovered.test.ts
│   │   │   ├── mcp-health.test.ts
│   │   │   ├── mcp-notice.test.ts
│   │   │   ├── mcp-provider.test.ts
│   │   │   ├── mcp-signin-scope.test.ts
│   │   │   ├── mcp-signin.test.ts
│   │   │   ├── memory-cards.test.ts
│   │   │   ├── memory-client.test.ts
│   │   │   ├── memory-paging.test.ts
│   │   │   ├── memory-tools.test.ts
│   │   │   ├── memory-update.test.ts
│   │   │   ├── model-info.test.ts
│   │   │   ├── models-cache.test.ts
│   │   │   ├── new-session-offer.test.ts
│   │   │   ├── npm-run.test.ts
│   │   │   ├── office-preview.test.ts
│   │   │   ├── onboarding-addons.test.ts
│   │   │   ├── onboarding-cloud-sync.test.ts
│   │   │   ├── onboarding-local-flow.test.ts
│   │   │   ├── onboarding-settings.test.ts
│   │   │   ├── onboarding-sync-account.test.ts
│   │   │   ├── onboarding-sync-session.test.ts
│   │   │   ├── onboarding-sync-window.test.ts
│   │   │   ├── outside-path.test.ts
│   │   │   ├── package-warnings.test.ts
│   │   │   ├── packages-data.test.ts
│   │   │   ├── packages-install.test.ts
│   │   │   ├── packages-manage.test.ts
│   │   │   ├── packages-registry.test.ts
│   │   │   ├── packages-updates.test.ts
│   │   │   ├── past-conversations.test.ts
│   │   │   ├── perf-timings.test.ts
│   │   │   ├── permissions.test.ts
│   │   │   ├── pi-locate.test.ts
│   │   │   ├── pi-notices.test.ts
│   │   │   ├── pi-schemas.test.ts
│   │   │   ├── pi-sdk-builtins.test.ts
│   │   │   ├── picode-auth-callback.test.ts
│   │   │   ├── picode-connector-auth.test.ts
│   │   │   ├── picode-issue-board.test.ts
│   │   │   ├── picode-issue-prompt.test.ts
│   │   │   ├── picode-issue-sources.test.ts
│   │   │   ├── picode-pulls.test.ts
│   │   │   ├── pin-sync.test.ts
│   │   │   ├── plan-mode.test.ts
│   │   │   ├── plan-steps.test.ts
│   │   │   ├── plugins.test.ts
│   │   │   ├── product-mcp.test.ts
│   │   │   ├── product-packages.test.ts
│   │   │   ├── profile-import-merge.test.ts
│   │   │   ├── progress.test.ts
│   │   │   ├── project-trust.test.ts
│   │   │   ├── prompt-enhance.test.ts
│   │   │   ├── provider-auth-status.test.ts
│   │   │   ├── provider-gallery.test.ts
│   │   │   ├── provider-models.test.ts
│   │   │   ├── provider-stream.test.ts
│   │   │   ├── providers-list.test.ts
│   │   │   ├── pulse.test.ts
│   │   │   ├── replace-file.test.ts
│   │   │   ├── report-checks.test.ts
│   │   │   ├── review-git.test.ts
│   │   │   ├── review-mode.test.ts
│   │   │   ├── review-repo.test.ts
│   │   │   ├── schedule-tool.test.ts
│   │   │   ├── session-cwd.test.ts
│   │   │   ├── session-folder.test.ts
│   │   │   ├── session-git.test.ts
│   │   │   ├── session-listing.test.ts
│   │   │   ├── session-problems.test.ts
│   │   │   ├── session-transcript.test.ts
│   │   │   ├── session-usage.test.ts
│   │   │   ├── session-worktree.test.ts
│   │   │   ├── sessions-backup.test.ts
│   │   │   ├── sessions-digest.test.ts
│   │   │   ├── sessions-listing-cache.test.ts
│   │   │   ├── sessions-provider.test.ts
│   │   │   ├── setup-host-no-editor.test.ts
│   │   │   ├── share-comments.test.ts
│   │   │   ├── shared-work.test.ts
│   │   │   ├── sign-in.test.ts
│   │   │   ├── startup-status.test.ts
│   │   │   ├── store-skills.test.ts
│   │   │   ├── subagent-failure.test.ts
│   │   │   ├── subscription-usage.test.ts
│   │   │   ├── tasks-rows.test.ts
│   │   │   ├── tested-versions.test.ts
│   │   │   ├── theme-catalog.test.ts
│   │   │   ├── token-vault.test.ts
│   │   │   ├── turn-snapshots.test.ts
│   │   │   ├── unfinished-work.test.ts
│   │   │   ├── unread-changes.test.ts
│   │   │   ├── update-intercom-broker.test.ts
│   │   │   ├── update-memory-engine.test.ts
│   │   │   ├── update-recovery.test.ts
│   │   │   ├── updates-check.test.ts
│   │   │   ├── usage-data.test.ts
│   │   │   ├── usage-history.test.ts
│   │   │   ├── user-data-path.test.ts
│   │   │   ├── voice-controller.test.ts
│   │   │   ├── voice-engine.test.ts
│   │   │   ├── voice-install.test.ts
│   │   │   ├── voice-model.test.ts
│   │   │   ├── voice-session.test.ts
│   │   │   ├── wellbeing-report.test.ts
│   │   │   └── workspace-area.test.ts
│   │   │   └── … 181 files in total
│   │   ├── package.json
│   │   ├── package.nls.cs.json
│   │   ├── package.nls.de.json
│   │   ├── package.nls.es.json
│   │   ├── package.nls.fr.json
│   │   ├── package.nls.it.json
│   │   ├── package.nls.ja.json
│   │   ├── package.nls.json
│   │   ├── package.nls.ko.json
│   │   ├── package.nls.pl.json
│   │   ├── package.nls.pt-br.json
│   │   ├── package.nls.ru.json
│   │   ├── package.nls.tr.json
│   │   ├── package.nls.zh-cn.json
│   │   ├── package.nls.zh-tw.json
│   │   ├── README.md
│   │   ├── tsconfig.json
│   │   └── tsconfig.test.json
│   ├── cgmanifest.json
│   ├── CONTRIBUTING.md
│   ├── esbuild-common.mts
│   ├── esbuild-extension-common.mts
│   ├── esbuild-webview-common.mts
│   ├── package-lock.json
│   ├── package.json
│   ├── postinstall.mjs
│   ├── README.md
│   ├── tsconfig.base.json
│   └── … and 87 upstream built-in extensions (only picode/ is ours)
├── host/ — PiCode's own code, grouped so the repository root is not a pile of unrelated folders. VS Code's build system needs src/, extensions/, resources/ and…
│   ├── cloud/ — Everything that lives in the cloud: the only paid part of the product. The editor is free and complete; this is the sync and backup of settings,…
│   │   ├── sync-api/ — The backend of PiCode's sync service: it implements the REST contract the editor's Settings Sync engine expects, authenticates against Firebase Auth,…
│   │   │   ├── src/
│   │   │   │   ├── app/
│   │   │   │   │   └── api/
│   │   │   │   │       ├── cron/
│   │   │   │   │       ├── feed/
│   │   │   │   │       ├── health/
│   │   │   │   │       ├── stats/
│   │   │   │   │       └── v1/
│   │   │   │   └── lib/
│   │   │   │       ├── auth.ts
│   │   │   │       ├── backup.ts
│   │   │   │       ├── connect-attempts.ts
│   │   │   │       ├── connect-proxy.ts
│   │   │   │       ├── connect-renewal.ts
│   │   │   │       ├── connect-seal.ts
│   │   │   │       ├── connect-store.ts
│   │   │   │       ├── connect.ts
│   │   │   │       ├── contract.ts
│   │   │   │       ├── crypto.ts
│   │   │   │       ├── downloads.ts
│   │   │   │       ├── errors.ts
│   │   │   │       ├── firebase-admin.ts
│   │   │   │       ├── http.ts
│   │   │   │       ├── plans.ts
│   │   │   │       ├── quota.ts
│   │   │   │       ├── r2.ts
│   │   │   │       ├── retention.ts
│   │   │   │       ├── share-migration.ts
│   │   │   │       ├── share-policy.ts
│   │   │   │       ├── shares.ts
│   │   │   │       ├── signed-out.ts
│   │   │   │       ├── stats-auth.ts
│   │   │   │       ├── store.ts
│   │   │   │       ├── usage-store.ts
│   │   │   │       └── usage.ts
│   │   │   │       └── … 26 files in total
│   │   │   ├── test/
│   │   │   │   ├── backup.test.ts
│   │   │   │   ├── connect-attempts.test.ts
│   │   │   │   ├── connect-proxy.test.ts
│   │   │   │   ├── connect-renewal.test.ts
│   │   │   │   ├── connect.test.ts
│   │   │   │   ├── crypto.test.ts
│   │   │   │   ├── manifest.test.ts
│   │   │   │   ├── plans.test.ts
│   │   │   │   ├── r2.test.ts
│   │   │   │   ├── refs.test.ts
│   │   │   │   ├── retention.test.ts
│   │   │   │   ├── share-migration.test.ts
│   │   │   │   ├── share-policy.test.ts
│   │   │   │   ├── signed-out.test.ts
│   │   │   │   └── usage.test.ts
│   │   │   ├── firebase.json
│   │   │   ├── firestore.indexes.json
│   │   │   ├── firestore.rules
│   │   │   ├── next-env.d.ts
│   │   │   ├── next.config.mjs
│   │   │   ├── package-lock.json
│   │   │   ├── package.json
│   │   │   ├── README.md
│   │   │   ├── tsconfig.json
│   │   │   └── vercel.json
│   │   └── README.md
│   ├── upstream/ — A single file that says where the tree comes from: the exact VS Code version and commit the tree descends from.
│   │   ├── README.md
│   │   └── stable.json
│   └── README.md
├── odd/ — Seguimiento de los cambios de PiCode que requieren varias fases.
│   └── tasks/ — Cada documento recoge las peticiones, los cambios y las comprobaciones de una mejora.
│       └── store.md
├── remote/ · ⬆️ upstream, no breakdown
├── resources/
│   ├── picode/ — Images for the repository itself (not for the product): what you see in the public README and in the GitHub header.
│   │   ├── screenshots/ — Product images shown in the root README.md, taken from PiCode 3.2.0. Demo data only: the northwind-shop project, with no account signed in.
│   │   │   ├── chat-settings.png
│   │   │   ├── chat.png
│   │   │   ├── frame.py
│   │   │   ├── issues.png
│   │   │   ├── layout-agent.png
│   │   │   ├── layout-editor.png
│   │   │   ├── README.md
│   │   │   ├── settings.png
│   │   │   └── status.png
│   │   ├── divider.svg
│   │   ├── pi.svg
│   │   ├── picode-banner.png
│   │   ├── README.md
│   │   └── vscodium.svg
│   └── … and 5 upstream built-in extensions (only picode/ is ours)
├── scripts/ · ⬆️ upstream, no breakdown
├── src/ — Upstream folder: files are not documented one by one here. These are the 9,400 files of the VS Code editor as they descend from… · ⬆️ upstream, no breakdown
├── updates/ — The static documents the editor's updater reads. They are served from this directory by raw.githubusercontent.com; the editor reaches them through…
│   ├── beta/ — The documents read by the updater of a PiCode Beta installation. Its latest version is the bridge that installs stable PiCode and brings the user's…
│   │   ├── win32/
│   │   │   └── x64/
│   │   │       ├── archive/
│   │   │       │   └── latest.json
│   │   │       └── user/
│   │   │           └── latest.json
│   │   ├── README.md
│   │   └── whats-new.json
│   ├── experimental/ — The documents read by the updater of a PiCode Experimental installation. Its latest version is the bridge that installs stable PiCode and brings the…
│   │   ├── win32/
│   │   │   └── x64/
│   │   │       ├── archive/
│   │   │       │   └── latest.json
│   │   │       └── user/
│   │   │           └── latest.json
│   │   ├── README.md
│   │   └── whats-new.json
│   ├── stable/ — ⚠️ no README
│   │   ├── agent/ — The exact version of the built-in agent and of everything it brings, one npm lockfile per version. The build and the Update button install from the…
│   │   │   ├── 1.12.0.json
│   │   │   └── README.md
│   │   ├── win32/
│   │   │   └── x64/
│   │   │       ├── archive/
│   │   │       │   └── latest.json
│   │   │       └── user/
│   │   │           └── latest.json
│   │   ├── tested-packages.json
│   │   └── whats-new.json
│   └── README.md
├── _typos.toml — False positives of the `typos` spell checker.
├── AGENTS.md — 📋 The owner's phrases: product, UI, architecture and working rules.
├── cglicenses.json
├── cgmanifest.json
├── CODE_OF_CONDUCT.md — 🤝 The repository's code of conduct.
├── CONTINUAR-SYNC-PRO.md
├── CONTRIBUTING.md — 🤝 How to contribute and how the tree of our own is published.
├── gulpfile.mjs
├── LICENSE — The product's MIT license.
├── package-lock.json
├── package.json
├── product.json
├── README.md — 🌍 Public face: what PiCode is, downloads and how to build it.
├── REGISTRO.md — 📜 The dated log of changes in the owner's words; it only grows.
├── repomix.config.json — Settings for the repository dump for LLMs.
├── SECURITY.md — 🛡️ How to report a vulnerability.
└── tsfmt.json
```

## ⚠️ Folders without a README

- `.github/`
- `build/agent-sdk/agents/`
- `build/checker/`
- `build/checksums/`
- `build/codex/`
- `build/dictation-runtime/`
- `build/lib/gulp/`
- `build/lib/mangle/`
- `build/lib/policies/`
- `build/lib/stylelint/`
- `build/lib/tsb/`
- `build/lib/watch/`
- `build/linux/debian/`
- `build/linux/rpm/`
- `build/monaco/`
- `build/next/`
- `build/next/devTunnelsShims/`
- `build/npm/`
- `build/npm/gyp/`
- `build/rspack/`
- `build/vite/`
- `updates/stable/`

## 📖 How the documentation is organized

- `docs/` — the internal papers (vision, design, decisions, tasks): index in [`docs/README.md`](README.md).
- `README.md` of each folder — what that folder does and what is inside it.
- File level: only when the name does not explain the file, a two-line header.
- The "who calls whom" lives in the code graph (`.codegraph/`), not here.
