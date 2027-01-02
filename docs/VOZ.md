# 🎙️ Voice dictation in the editor chat

> **Status: all phases done.** It downloads (*Dictation* card in Status or from the first-run wizard) and the chat microphone dictates sentence by sentence. Still to be seen on screen: the card, the wizard switch and the microphone button.

## 🎯 What is wanted

Talk to the editor chat and have what you say appear in the draft, without being sent. Everything on the user's computer: no cloud, no keys.

Gentle's terminal does this today (`/gentle:voice`, inside gentle-pi). PiCode leaves that terminal part out (`product-packages.ts` excludes `gentle-voice.ts`), so it does not exist in the editor.

## 🧭 Decision: three paths and which one is chosen

| Path | What it is | Verdict |
|---|---|---|
| **A** | The voice the editor already has (chat microphone and speech service), with its own engine. | It is half of path C. |
| **B** | Enabling Gentle's dictation as is inside the chat. | Discarded: it depends on pi's terminal (Space pressed, terminal windows). |
| **C** ✅ | **The same engine and model Gentle uses, with the editor's microphone and screen.** | Chosen. |

**Why C:** Gentle already pinned and reviewed the model, the engine and their signatures; the editor already has a microphone button and a speech service; and the terminal is not dragged along.

## 📦 What is used and how much it weighs

Everything comes from `lib/voice-artifacts.ts` of gentle-pi 4.5.1, with version, size and signature pinned.

| Piece | What it is | Download | On disk |
|---|---|---|---|
| 🧠 Model | NVIDIA Parakeet TDT 0.6B v3, compressed version (int8) | ≈ 670 MB | ≈ 670 MB |
| ⚙️ Engine | sherpa-onnx 1.13.8, Windows version | ≈ 11–23 MB | ≈ 23 MB |
| 🎤 Microphone | node-cpal 1.0.0 | ≈ 8 MB | ≈ 20 MB |
| **Total** | | **≈ 700 MB** | **≈ 720 MB** |

- PiCode's installation **does not grow**: it is downloaded once, on request, to the profile.
- Memory while dictating: ≈ 1 GB (**estimate**, measured in phase 1).
- Processor, without a graphics card: brief pause at the end of speech.
- The model is multilingual (v3). Whether it covers Spanish must be **checked** in phase 1; it is not promised beforehand.

## 🏗️ How it fits into the editor

1. **Core speech provider.** The editor has a speech service (`ISpeechService`) to which providers are registered (`registerSpeechProvider`). Today only Microsoft extensions fill it, which PiCode does not install; PiCode registers its own. Its "extension" identifier is PiCode's own name, with no real extension.
2. **Where the code lives.** In the core (`src/vs/workbench/contrib/picode/`), with no extension of its own, as `AGENTS.md` asks.
3. **Engine separate from the editor.** The model loads in a child process, not in the window, so a long transcription does not freeze it and a native crash does not bring it down.
4. **Download.** On request only, showing first what is downloaded and how much it weighs. Each file is verified against its signature, it can be cancelled and what was already downloaded is kept. A folder inside the PiCode profile; **never** `~/.pi`.
5. **Screen.** The existing chat microphone is reused. Click to talk and click to stop; the text is pasted into the draft and not sent. A setting with an *Installed / Not installed* state and a *Download* button, on an existing Settings surface. Text in English, with icons, no paths or internal names.
6. **Also in the first-run wizard.** An optional step, next to the others (pi, providers, theme):
   - It asks *Want to dictate by voice?* with *Not now* as the default option.
   - If yes: choose language, see how much downloads and confirm. The download continues in the background while the wizard finishes.
   - If no, or if the wizard is closed, nothing happens: the same *Download* button remains in Settings and can be used whenever.
   - Nothing downloads without confirmation (download rule in `AGENTS.md`).
7. **Left out.** Pressing Space to talk (depends on the terminal), and Gentle's music and design canvas.

## 🎨 Approved design (2026-10-29)

Three surfaces, one shared state (*Not installed*, *Downloading*, *Ready*):

1. **First-run step (optional).** Card with a microphone and one sentence («Dictate instead of typing. It runs on your computer»). Four language options with their size in view: Spanish, English, 4 languages, All languages. Three trust labels: stays on the computer, no account or key, downloads once. Buttons *Not now* and *Download <language>*. While downloading: progress bar with *Cancel*, and it continues in the background.
2. **Settings.** The same card in small: state + a single button (*Download* or *Remove*).
3. **Chat.** The existing microphone: click to talk (it turns red, «Listening…»), click to stop, the text stays in the draft without being sent. If it is not installed, it warns instead of failing.

Rules: text in English, icon on every row, no paths or internal names, size always visible before downloading. Language options and their sizes are a proposal: they are confirmed in phase 1.

## 🪜 Phases

| # | Phase | Done when |
|---|---|---|
| 1 ✅ | **Feasibility test** | Parakeet loads and transcribes from a PiCode child process on Windows; memory, time and real download are measured; Spanish is tested. |
| 2 ✅ | Download and state | *Download* button with progress, verified signature and cancellation; *Installed / Not installed* state. |
| 3 ✅ | Recording and transcription | From the microphone to text, with automatic cut at 2 minutes as in Gentle. |
| 4 ✅ | Screen | Chat microphone and setting connected to the own provider. |
| 4b ✅ | First run | Optional wizard step with language and download; the same state as Settings. |
| 5 | Closing | Tests, this sheet up to date, `AGENTS.md` and `docs/MAPA.md` regenerated. |

**Phase 1 decides everything.** If the engine does not work inside PiCode, it goes back to path A with another engine before building anything else.

## ⚠️ Risks

- **Weight:** 700 MB is a lot; that is why it is optional and on request. If it weighs too much, the alternative is 50–150 MB models that understand worse.
- **Windows:** the engine needs the Visual C++ runtime; it is detected and a clear message is shown, without installing it for the user.
- **Microphone permission:** the system asks for it the first time.
- **Native process:** if it crashes, the chat keeps going and it says "could not dictate", with no technical detail.
- **Updates:** PiCode does **not** follow Gentle's engine changes on its own, because it does not depend on its terminal. When to review versions has to be decided.
- **Licence document:** Parakeet, sherpa-onnx and node-cpal carry their own licences; they are shown in the download confirmation, as Gentle does.

## ❓ Decisions to make before phase 2

1. Is the chat's ⋯ menu *Voice Transcripts* history kept? Today it was left as is.
2. Which languages to support from the start (English, Spanish)?
3. Which model per language? See the table below.

## 🌍 Models by language

The engine (sherpa-onnx) supports many models; Gentle only ships Parakeet v3. Download sizes measured in sherpa-onnx's public model list (`asr-models`), on 2026-10-29. **Real quality in Spanish is not tested**: it is compared in phase 1.

| Model | Languages | Download |
|---|---|---|
| Parakeet v3 (Gentle's, already pinned and reviewed) | 25 European languages | ≈ 670 MB on disk, ≈ 464 MB compressed |
| Fast Conformer Spanish only | Spanish | ≈ 100 MB |
| Fast Conformer en/de/es/fr | English, German, Spanish, French | ≈ 100 MB |
| Canary 180M | English, Spanish, German, French | ≈ 146 MB |
| Moonshine base Spanish | Spanish | ≈ 48 MB |
| Whisper tiny / base | multilingual | ≈ 110 / ≈ 197 MB |

**Proposal:** the user chooses a language and only that model is downloaded (≈ 50–150 MB); Parakeet v3 remains as the "all languages" option. It costs more: an own model list that PiCode has to pin with version and signature, because Gentle's are already pinned and these are not.

## ✅ Phase 1 results (2026-10-30, partial)

Tested on **plain Node 24**, on Windows, with the model and engine pinned by Gentle (model signature verified). **Not yet tested inside PiCode.**

| Measure | Result |
|---|---|
| Spanish (5.3 s sentence) | Transcribed without errors, with accents and punctuation, in 0.37 s |
| English (3.8 s sentence) | Transcribed without errors in 0.30 s |
| Model load | ≈ 2 s |
| Memory | ≈ 750–800 MB |
| Real download | 670 MB model + engine and microphone ≈ 30 MB |

**Conclusion:** Parakeet v3 understands Spanish well and fast on CPU. With it, a model per language is **not** needed: a single model covers them all. The small models remain only as an alternative if 700 MB weighs too much.

### Inside PiCode (2026-10-30)

Tested with the Node the editor ships (Electron 42.8.1, experimental build), with the model and both libraries downloaded from scratch and their signatures verified.

| Measure | Result |
|---|---|
| Spanish (5.3 s) | «No preguntes que puede hacer tu país por ti, pregunta qué puedes hacer tú por tu país.» in 0.42 s |
| English (3.8 s) | Correct in 0.34 s |
| Model load | ≈ 2.4 s |
| Memory | ≈ 780 MB |
| Microphone (node-cpal) | Records 6 s at 48 kHz from the default microphone and transcribes: «Hola, hola. Esto es una prueba de dictada de vos…» (actually speaking, at the right level) |

**Finding for the design:** the engine's `readWave` function fails inside the editor ("External buffers are not allowed"), because Electron does not allow those buffers. It is avoided by reading the audio in JavaScript and passing it to the engine; with that it works the same as in plain Node. Microphone audio will already arrive as JavaScript data, so it is not affected, but **`readWave` must never be used**.

**Phase 1 complete:** engine, model and microphone work inside PiCode. Two details for phase 3: the microphone delivers stereo at 48 kHz (mixed to mono and the engine downsamples it to 16 kHz by itself), and quality with a real microphone is somewhat worse than with clean audio («dictada de vos» for «dictado de voz»), so it is worth cutting silence and testing with several microphones.

## ✅ Phase 2: download and state (2026-10-30)

- **Where:** `extensions/picode/src/voice-install.ts` (download, signatures, resumption) and `voice-controller.ts` (what is happening now); the *Dictation* card in Status is drawn by `picodeStatusSection.ts`. Destination folder: `~/.picode/voice`.
- **What it does:** *Download* (size shown first, ≈ 700 MB) → progress in the card label → *Ready*. *Cancel* keeps what was downloaded and continues next time. *Remove* removes everything.
- **Security:** each file is checked against its signature (sha256 of the model, sha512 of the npm libraries) before being used; a mismatched file is deleted. Only redirects to Hugging Face, its download network and npm are followed. The "installed" marker is written last, so a half download never shows as ready.
- **Tested:** 16 connector tests (signature, resumption, server that ignores the range, cancel, allowed hosts, states) and a real download against Hugging Face and npm in a clean folder; what is installed transcribes Spanish and English inside PiCode.
- **Bug found in the real test:** the `tar` Git ships for Windows reads `C:\…` as a remote machine. It is unzipped with relative paths, which work with any `tar`.
- **Windows x64 only for now**, which is the only thing tested. On other systems the card does not appear.
- **Not tested yet:** how the card looks on screen and clicking the buttons in the app.

## ✅ Phase 3: recording and transcribing (2026-10-30)

- **Where:** `voice-engine.ts` (mix to mono, tell voice from silence, cut into sentences, stop at 120 s), `voice-worker.ts` (the child process that loads the model and uses the microphone), `voice-session.ts` (the editor side: start, stop, reuse the process, release it after 5 minutes idle) and `voice-fork.ts` (launches it with the editor's own Node).
- **By sentences, not all at once:** the engine transcribes finished audio, not a stream. While speaking, the sentence so far is transcribed every ≈ 1.2 s and offered as *partial*; on a 0.8 s pause it is transcribed one last time and offered as *final*. That is what the chat needs (see phase 4).
- **Audio does not leave the child process:** the editor only sends *start* and *stop* and receives text. If the engine crashes, the chat keeps going and the next click starts a new one.
- **Tested:** 13 engine tests (mixing, sentences, pause, short click, stop with an open sentence, odd-sized chunks, 2-minute limit, dropped microphone), 9 session tests, and a run with **real voice** (both sample audios with a pause in between): 4 growing partials and one final per language come out, with accents and punctuation. The real process with the microphone starts in 2 s and the second time is immediate.
- **Limit:** tested with a simulated clock, not waiting 120 real seconds.

## ✅ Phase 4: the chat microphone (2026-10-30)

- **What was discovered:** the VS Code chat ends the session as soon as stop is pressed and **discards everything that arrives afterwards**. That is why dictation goes by sentences: the text is pasted into the draft while speaking, and on stop what was already pasted remains (what was said in the last second, without a pause, can be lost).
- **How:** `picodeSpeech.ts` registers an own speech provider (`ISpeechService`), which talks to the connector with three commands: `picode.voice.listen` (start), `picode.voice.poll` (every 300 ms: what was heard) and `picode.voice.finish` (stop). The connector cannot push data to the chat, which is why it is polled.
- **It does not send by itself:** the chat only sends after a pause if `accessibility.voice.speechTimeout` is greater than 0; by default it is 0.
- **Without downloading:** clicking the microphone offers *Download* with the size (≈ 700 MB) in a notice; nothing downloads without confirmation. If it is downloading, it says so.
- **Windows only** for now: on other systems the microphone button does not appear.
- **Not done:** a separate dictation setting in Settings (the Status card already covers state, download and removal).

## ✅ Phase 4b: the first-run wizard (2026-10-30)

- **What it is:** one more switch in the wizard's *Extras* step: **Dictation** — «Talk to the chat instead of typing. It runs on your computer. Downloads about 700 MB once, when PiCode opens.» Off by default. It only appears where dictation exists (today Windows x64).
- **Who downloads:** the wizard **downloads nothing**: noting the wish is all it does (`picode.voice.downloadOnStart` in the editor settings). The editor reads it on open, deletes it right away and starts the download; that way progress shows in the Status card and can be cancelled, and closing the wizard without finishing downloads nothing.
- **Language is no longer asked:** Parakeet v3 covers them all with a single model (phase 1 result), so there is no language or size list.
- **Tested:** the switch writes and clears the note; the editor only downloads if it was requested and there is something to download. **Not seen on screen.**

## 🎛️ Choosing the model and the hotkey (2026-12-18)

> *"para el hablar por voz por picode al modelo poder configurar eso con una tecla hotkey y un modelo personalizado whisper"* · *"que yo pueda elegirlo o use el que trae predeterminado picode"*

* **By default, PiCode's own** (Parakeet, ≈ 700 MB, as before). Nothing changes for anyone who touches nothing.
* **Own model:** *Settings › Chat › Dictation › Dictation model › My own Whisper model*, with the model folder and, optionally, the language (empty: Whisper figures it out). The folder is the one sherpa-onnx publishes: encoder, decoder and `tokens.txt` (prefer the `int8` ones). With a `joiner` it is read as a transducer model.
* **Only the engine is downloaded** with an own model (≈ 16 MB, without the 670 MB). Changing the model reloads the engine on the next dictation; an invalid folder is reported in plain words, without starting anything.
* **Hotkey:** the editor's hotkey to talk to the chat (hold down, Ctrl+I by default); the *Dictation shortcut* row shows it and *Change* opens *Keyboard* already filtered.
* **Measured with a real Whisper (2026-12-18):** `sherpa-onnx-whisper-small` (≈ 640 MB the package; with the `int8` ones ≈ 375 MB are used), the folder recognised by `findVoiceModel` as Whisper and the `recognizerConfig` configuration loaded in the already installed engine. Load ≈ 1.4 s. Two sample English sentences (≈ 6 s and ≈ 20 s of audio) transcribed without errors, with capitals and punctuation, in ≈ 1.6 s and ≈ 4.3 s (CPU, 4 threads). Same result with empty language (automatic detection) and with `en`. Only English was tested.
* **Not measured:** other languages, and the new *Settings* rows without seeing them on screen (the editor was not compiled here).
* **Network providers** (Omni's Whisper) are out: dictation stays on the computer and without cloud.

## 🎙️ The microphone and your own words (2027-01-02)

> *"Añádelo"*

* **Microphone:** *Settings › Chat › Dictation › Microphone*. *System default* unless another is chosen. It stays on this computer and does not travel with the cloud.
* **Not connected means an error,** never another microphone in its place. The notice says how to fix it.
* **Custom words:** up to 100 names or terms of 40 characters, separated by commas. They travel with the cloud like the rest of the settings. Changing them loads the model again on the next dictation; changing the microphone does not.
* **Only with PiCode's own model.** Whisper cannot lean towards words, and for another model PiCode does not know how its vocabulary is written.
* **How much it leans (1.5):** measured with the installed engine and ten generated sentences, six in Spanish and four in English, with eight words in the list. At 1.5, «Supabase», «PiCode», «Engram», «Vercel» and «Clippy» came out right in some sentences that failed without the list, and the six ordinary sentences did not change. From 2 on, it heard words nobody had said. It is a help, not a guarantee: «codegraph» and, in Spanish, «PiCode» were still wrong.
* **Two older bugs fixed along the way:** the first dictation after opening PiCode, or after five quiet minutes, turned itself off while the engine loaded, and said nothing when it could not start; and the words being typed lost every "s" until the phrase closed.
* **Cost:** loading takes about two seconds more, and each phrase a little longer. Without words, nothing changes.
* **Where:** `voice-microphone.ts` and `voice-words.ts` in `extensions/picode/src`, used by `voice-worker.ts`.
