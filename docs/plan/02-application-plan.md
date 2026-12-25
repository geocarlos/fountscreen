# Application Plan: Screenwriting Basics with Fountain (FountScreen tutorial app)

Status: v1 draft (2026-12-18), reviewed (`02a-application-plan-review.md`, edits applied). Scope: architecture, tech stack, content format, engine layer (parser, model, paginator, checks, table read, PDF), persistence, UX, security, testing, packaging, reuse map. What is taught is in `01-learning-content-plan.md` ("content plan" below). The owner decisions of 2026-12-18 (`PLAN.md` section 8) are applied here and are not open: app name **FountScreen**, Windows desktop app like M, table read and PDF export in v1, short-film capstone, Claude assistant required in v1, no attribution trailers in commits or PR bodies. Also decided 2026-12-18: **US Letter is the layout standard** (preview, pagination, page counts); **A4 is only a PDF export option** with the same grid and the same page count; **in the dark theme the screenplay page stays white** (it is paper; only the app chrome goes dark, no dark-paper mode); the nine prompt-checklist detectors are **coaching only everywhere, checkpoint 9 included** (they never gate; the AI-assisted capstone scene stays required, paste mode works without a key).

Model project: `C:\Users\geocarlos\workspace\music-abc` ("M" below), as built (about 23,500 lines of source), not only as planned. Where M's built code differs from M's plan, this document follows the built code and its checkpoint notes (`docs/plan/05-implementation-checkpoint.md`). Spike evidence (throwaway code, not committed): `spikes/fountain-parser/` (a located parser, 62 of 62 tests, about 350 lines) and `spikes/webview2-voices/` (speech synthesis in WebView2, offline). Their findings are used as authoritative input below.

---

## 1. Overview, goals, non-goals, platforms

**What it is.** A Windows desktop app where a learner works through 43 short lessons, 8 checkpoints and a capstone (10 modules). Each lesson interleaves one short key point with one interactive step. Next to every lesson there is a live Fountain editor and a formatted screenplay page (Courier, standard indents, pagination) that updates as the learner types, with a page count and a running-time estimate. A table read reads the script aloud with offline voices. The learner's scripts are real `.fountain` files in `Documents\FountScreen`.

**Goals**
- G1. Deliver the content plan: 14 exercise types, auto-checked with specific, located feedback, module checkpoints, a capstone.
- G2. Offline by default: no network at runtime, bundled fonts, local text-to-speech voices only, no telemetry. The one exception is the Claude assistant (task 41, owner decision 2026-12-18: required, as in M). It calls the Claude API from Python only when the learner clicks "Send to Claude", with the learner's own key.
- G3. The learner's work is plain `.fountain` text, usable in any other Fountain tool. Export to PDF in the standard screenplay layout.
- G4. Minimal stack: Python standard library + pywebview (+ the Anthropic SDK imported lazily by `ai.py`), vanilla JS (ES modules), no bundler, no framework, no runtime npm dependencies, **no third-party Fountain, PDF or font-shaping library**.
- G5. Testable: all parsing, pagination, grading and table-read logic is pure JS tested under Node; the PDF writer is pure Python tested with `unittest`; content is linted in CI.
- G6. Accessible (keyboard, contrast, screen-reader semantics, text alternative to audio) and light/dark.

**Non-goals (v1)** (carried from `PLAN.md` 5.5 and the content plan section 7)
- No full screenwriting app: no revision colours, breakdowns, locked pages, index-card wall beyond the `BOARD` exercise, collaboration, `.fdx` export. No full `(MORE)`/`(CONT'D)` control beyond what the paginator does by itself.
- No cloud accounts, sync, analytics. No AI provider other than Claude; no AI call without an explicit Send click.
- No in-app content authoring UI. No placement test (the content plan section 5 mentions an optional one; M decided against it and this plan does too, see section 14 divergences). No file association and no drag-and-drop of files (Import button, as in M).
- No mobile, macOS, Linux packages (code stays portable except `reveal`, DPAPI, message boxes, known-folder lookup, all isolated). English only, strings externalized.
- Page layout is the **US-Letter screenplay standard** (owner decision 2026-12-18). The on-screen page is always US Letter; A4 exists only as a PDF export option (same grid, same page count, see 7). The page is always white paper with black ink, in both themes. No international or TV (multi-camera, two-column AV) formats.

**Target platform.** Windows 10 1809+ / Windows 11 x64, Edge WebView2 runtime (installer checks, as M). The spike ran on WebView2 159.

---

## 2. Stack decision

Same decisions as M (M's `02-application-plan.md` section 2), re-confirmed for the same reasons: the learner's scripts must be real files on disk (O6), offline use is guaranteed, and a large amount of proven code from M is reused. The desktop app was confirmed by the owner on 2026-12-18 over a static web app. As in M, `js/bridge.js` returns `window.pywebview.api`, or `bridge-mock.js` with `?mock=1` in a normal browser (dev, tests, smoke runs); no second product.

| Layer | Choice | Version | License | Notes |
|---|---|---|---|---|
| Language (backend) | Python | >= 3.14 (`pyproject.toml`) | PSF | stdlib only except pywebview and the lazy Anthropic SDK |
| Package/build | uv, `uv_build` | `uv_build>=0.13.8,<0.14.0` (as M) | MIT/Apache-2.0 | `uv sync --frozen`, `uv run` |
| Desktop shell | pywebview (EdgeChromium/WebView2, WinForms) | `>=6.2.1` | BSD-3-Clause | runtime dependency 1 |
| Assistant SDK | `anthropic` | `>=2.16.0` (as M's `pyproject.toml`) | MIT | runtime dependency 2, imported only inside `ai.py`, only on Send |
| WebView engine | Edge WebView2 Runtime | evergreen | Microsoft redistributable | not bundled; installer checks |
| Frontend | Vanilla JS ES modules, plain CSS custom properties, semantic HTML | ES2023 | n/a | no framework, no bundler, JSDoc types |
| Fonts | **Courier Prime** (4 files: regular, bold, italic, bold italic; shipped as the upstream TTF files, or woff2 if a one-off conversion is done, no conversion tool in the build) for the page; Plus Jakarta Sans variable for the UI (as M) | n/a | SIL OFL 1.1 | `assets/fonts/`, `OFL.txt` shipped. Courier Prime is metric-compatible with Courier (0.6 em advance), so the on-screen layout equals the PDF layout |
| Local server | `http.server.ThreadingHTTPServer` on 127.0.0.1, per-run token | stdlib | PSF | port of M `server.py` |
| Content authoring | Markdown + YAML front matter + fenced `exercise` YAML blocks | n/a | n/a | section 4 |
| Content compiler/lint (dev/CI only) | Node scripts: `js-yaml` (MIT), `markdown-it` (MIT, `html:false`); exercise specs validated by plain JS (`validators/spec.js`) | pinned in `package-lock.json` | MIT | as M |
| JS tests | `node:test` + `node:assert/strict` | Node 24 LTS (`.nvmrc`, `engines >=24`) | MIT | `npm test` = `node --test "tests/js/**/*.test.js"` |
| Python tests | `unittest` | stdlib | PSF | `uv run python -m unittest discover -s tests -v` |
| PDF | own writer in `pdf.py`, base-14 Courier, stdlib `zlib` | n/a | n/a | section 7 |
| Freezing | PyInstaller one-folder windowed | `>=6.22.3` | GPL-2.0 + bootloader exception | spec from M |
| Installer | Inno Setup 6 | 6.x | free | from M `.iss` |
| CI | GitHub Actions `windows-latest` | n/a | n/a | section 11 |
| App license | Apache-2.0 | | | decision |
| Dev-only | `fountain-js` 1.2.4 (MIT) as a **differential test** only (section 5.1, 11.1); never imported by app code, never shipped | `devDependencies` | MIT | listed in `THIRD-PARTY-NOTICES.md` as dev-only |

Differences from M's stack: **no abcjs, no sound bank, no `tinysoundfont`/numpy/ffmpeg build tools, no Python 3.12 side environment, no audio manager or WebAudio code.** The installer is smaller (expected 45 to 70 MB installed, against 80 to 110 MB for M) and `build.ps1` has no sound-bank step.

**Stack verdict.** Same minimum as M. The engine layer is new and pure JS so the same files run in the browser, in `node:test` and in the content lint. The one new Python code is the PDF writer.

### 2.1 Frontend modularity rule
As in M: every frontend file is an ES module; `fountain/`, `page/`, `checks/`, `tableread/` and `validators/` import nothing from the DOM, `window` or globals and are importable from Node tests unchanged. UI modules import only from `core/`, those engine modules and `bridge`. The browser's `speechSynthesis` is **injected** (`createReader({synth, ...})`), so tests pass a fake (section 6).

---

## 3. Architecture

### 3.1 Diagram

```
+-------------------------------------------------------------------------------+
| Windows process: FountScreen.exe (PyInstaller)                                |
|                                                                               |
|  Python backend                         pywebview window (WebView2)           |
|  +-------------------------+            +----------------------------------+ |
|  | app.py  window, events  |<--bridge-->| Frontend (ES modules)            | |
|  | appcore.py GUI-free     |  JSON calls| shell/ nav, progress map, theme  | |
|  | api.py  Api (bridge)    |            | lesson/ renderer, step runner    | |
|  | server.py loopback http |--http----->| editor/ Fountain text editor     | |
|  |  token, strict CSP      |  127.0.0.1 | page/ paginate + DOM page render | |
|  | fileio.py atomic IO     |            | fountain/ parser, model, project | |
|  | workspace.py scripts,   |            | checks/ format, structure, craft | |
|  |   projects, exports     |            | tableread/ turns, voices, reader | |
|  | progress.py settings.py |            | exercises/ engine + 14 widgets   | |
|  | pdf.py  PDF writer      |            | validators/ rubric, feedback,    | |
|  | ai.py   Claude (lazy)   |            |   progress-rules, spec, prompt   | |
|  | paths.py                |            | tools/ sandbox, library, project | |
|  +-------------------------+            |   manager, prompt workshop       | |
|        |        |                       +----------------------------------+ |
|        v        v                                                             |
|  %APPDATA%\FountScreen    Documents\FountScreen\  (scripts\ projects\ exports\)|
|  settings.json progress.json            *.fountain, *.pdf                     |
|  %LOCALAPPDATA%\FountScreen  WebView profile, logs, ai-key.bin (DPAPI)        |
|                                                                               |
|  Bundled read-only assets: assets/ (html/js/css/fonts), content/*.json        |
+-------------------------------------------------------------------------------+

Build time only:  content/**/*.md --(tools/content-build.mjs)--> assets/content/*.json
                  content lint (spec + Fountain parser + checks) runs in the same step
```

Data flow rules (as M): documents never travel through the HTTP server; Python reads and writes files and hands text to JS through the bridge. The server serves only read-only assets. Python never calls into JS (`window.fscreen.<method>` stays an unused seam). The page is computed in JS; Python receives an already paginated page model only for PDF export (section 7).

### 3.2 Python backend modules (`src/fountscreen/`)

| Module | Responsibility | Origin |
|---|---|---|
| `__init__.py`, `__main__.py` | `__version__`, `main()` entry (`fountscreen:main`); imports `.app` lazily so tests never import pywebview | port M `__init__.py` (27 lines), `__main__.py` |
| `app.py` | `FountScreenApp` window lifecycle, close handler with native MessageBox only for an unsaved buffer, window size persistence (debounced), native open/save dialogs, single-instance named mutex, `--debug`, `--reset-progress`, `--preview`, navigation guard | port M `app.py` (240 lines) |
| `appcore.py` | GUI-free helpers: `parse_args`, `Debouncer`, mutex wrapper, navigation predicate, window colours | port M `appcore.py` (191 lines) with names `FountScreen`, `Local\FountScreen.SingleInstance`, `...Preview...` |
| `api.py` | `Api` bridge class (no `webview` import; dialogs and window ops injected) | port M `api.py` (369 lines): new method set (below) |
| `server.py` | token-prefixed loopback server, Host check, traversal-safe asset serving, headers, **strict CSP** (section 10) | port M `server.py` (171 lines); drop the `sf/` sample route and the soundbank; add explicit `mimetypes.add_type` for `.woff2` (`font/woff2`) and `.ttf` (`font/ttf`) with a test (M registers only svg, js, mp3) |
| `fileio.py` | `read_script` / `write_script`, atomic, encoding/BOM/newline preservation, 20 MB cap, `NEW_SCRIPT` template, shared `replace_with_retry` | port M `fileio.py` (100 lines): `AbcDocument` -> `ScriptDocument`, `.abc` -> `.fountain` |
| `paths.py` | `assets_dir`, `config_dir` (`%APPDATA%\FountScreen`), `local_dir`, `workspace_dir` (`<Documents known folder>\FountScreen` via `SHGetKnownFolderPath`), preview profile, `FOUNTAIN_EXTENSIONS = {".fountain", ".txt"}` for import | port M `paths.py` (128 lines); drop `soundbank_dir` and `MUSICABC_SOUNDBANK` |
| `settings.py` | dataclass + validated `apply()`, atomic JSON save, versioned | port M `settings.py` (157 lines): new fields (section 8.3) |
| `progress.py` | progress store: validated load, atomic save with `.bak`, quarantine of corrupt files, ops, reset, notices | port M `progress.py` (529 lines): drop `record_ear`, `personalization.instrument`; `style` -> `genre`; capstone points at a project |
| `workspace.py` | scripts, projects (folders with main file, drafts, parts), exports, `.trash`, name sanitizer, confinement, backups | port M `workspace.py` (375 lines): `tunes/`+`books/` become `scripts/`+`projects/` (section 8.2) |
| `pdf.py` | **new**: validates a page model and writes a PDF 1.4 file (section 7) | new, about 250 lines |
| `ai.py` | Claude assistant: DPAPI key, one `messages.create` per click, refusals, `stop_reason`, fixed path-free errors; the only module importing `anthropic` and the only network code | port M `ai.py` (318 lines): system prompt asks for Fountain only |

**Bridge API** (`Api`; all return JSON-able dicts; every argument type-checked; errors returned as `{ok:false, error}`, never raised; cancelled dialogs `{ok:false, cancelled:true}`; no method accepts a raw filesystem path from JS except values chosen in a native dialog and handled by Python). A test asserts `dir(Api)` equals this list and the list equals `tests/js/fixtures/api-methods.json` (M's mechanism, shared with the mock test).

| Method | Purpose |
|---|---|
| `get_state()` | `{ok, version, settings, settings_read_only, progress, workspace:{scripts, projects}, content_hash, preview, voices_hint:false}`; `content_hash` = sha256 of `assets/content/manifest.json` or null |
| `progress_update(op, payload)` | ops `record_step`, `record_checkpoint`, `set_personalization {genre?, hero?}`, `set_lesson_status`, `set_capstone {status, project?}` |
| `progress_reset(scope)` / `progress_dismiss_notice()` | `all`, `m3`, `m3-l2`, `m3-cp` (confirmed in JS) / clear the persistent notice |
| `workspace_list()` | summaries of scripts and projects |
| `script_read(id)` / `script_save(id\|null, text, suggested_name, base?)` / `script_delete(id)` | single `.fountain` files in `scripts/`. `script_read` returns `{text, version}` (`version` = `mtime_ns:size`). `script_save` with `base` returns `{ok:false, conflict:true}` when the file on disk no longer has that version (edited in Explorer or another tool; the UI offers Reload, Save as copy, Overwrite; overwrite is an explicit second call with `base:null`) |
| `script_rename(id, name)` / `script_duplicate(id)` / `script_to_project(id, name)` | library actions (case-insensitive collision check, never overwrite; `script_to_project` moves the file into a new project folder as its main file, after a backup copy in `.trash`) |
| `project_list()` / `project_create(name, text?)` / `project_read(id)` / `project_rename(id, name)` / `project_trash(id)` | a project folder: main file, `drafts/`, `parts/` listings (with `version` per file); rename renames the folder **and** the main file together (one operation, rolled back if the second step fails); trash moves the whole folder to `.trash` |
| `project_save(file_id, text, base?)` / `project_delete(file_id)` / `project_draft(project_id, label, text?)` | any file inside a project (same `base` conflict rule as `script_save`); `project_draft` writes the next free `D<NNN>` draft from `text` when given (m8-l3: the in-memory fixture work saved into the learner's own project) else from the main file **as saved on disk** (the UI flushes and confirms a save first and refuses to draft when that save failed) |
| `project_backup(project_id)` | copies the project's current files to `projects/<P>/.backup/<timestamp>/` before split, join, renumber; prunes old ones but never the one just made (M task 32 review) |
| `import_dialog()` / `export_dialog(text, name)` | native open (returns `{name, text}`) and save outside the workspace for `.fountain` text |
| `autosave_write(slot, text, for_id?)` / `autosave_list()` / `autosave_read(slot)` / `autosave_discard(slot)` | crash-recovery drafts in `local_dir\autosave\` (section 8.5), through a small `autosave.py`: `slot` matches `^[a-z0-9-]{1,40}$`, `for_id` is null or a valid `scripts/` id, atomic write, 20 MB cap, never a raw path; deleted on save and on discard (added by the task-plan review, follow-up C8) |
| `export_pdf(model, name, options)` | `model` is the `PageModel` computed in JS **with the export options already applied** (title page included or not, scene numbers shown or not); `options = {paper:'letter'\|'a4', dialog?:bool}`. Validates the model, writes the PDF to `exports/<name>.pdf` (no dialog; `dialog:true` opens a save dialog), returns `{ok, id, pages, totalPages, bytes, warnings[]}`. The serialized call is capped at 8 MB |
| `settings_update(values)` / `choose_workspace()` | validated merge / folder dialog; `workspace_dir` changes only through `choose_workspace` |
| `reveal(id)` | Explorer on a workspace file or folder |
| `set_unsaved(bool)` | shell unsaved flag drives the close prompt |
| `ai_status()` / `ai_set_key(key)` / `ai_clear_key()` / `ai_generate(prompt, context?)` / `ai_cancel()` | task 41 (each `ai_generate` result carries the request id JS sent, so stale answers can be ignored, 9.6); `ai_status` never returns the key, only `{configured, source, model, consent}` |
| `log_client_error(msg)` | rotating local log in `local_dir`; message truncated to 300 characters; JS sends error name, message and stack only, never problem text or script text; also receives CSP `securitypolicyviolation` reports (10) |

Files are addressed by workspace-relative POSIX ids with strict shapes (M's rule): `scripts/<name>.fountain`; `projects/<name>/<name>.fountain` (main), `projects/<name>/drafts/D<NNN> <label>.fountain`, `projects/<name>/parts/<NN> <name>.fountain`; `exports/<name>.pdf`. `script_*` accepts only `scripts/`, `project_*` only `projects/`.

### 3.3 Frontend modules (`src/fountscreen/assets/js/`)

Exact M files are in the reuse map (section 14). Summary of the layout, with the new modules in bold:

| Folder / module | Responsibility |
|---|---|
| `bridge.js`, `bridge-mock.js` | as M; the mock mirrors the validation in `progress.py`, `Settings.apply`, `workspace.py`; flags `?mock=1`, `?readonly=1`, `?cancel=1` |
| `core/` (`util.js`, `dom.js`, `store.js`, `i18n.js`, `motion.js`) | port; **no `abc-engine.js`, no `abcjs-loader.js`** |
| **`fountain/`** (`parser.js`, `model.js`, `cleanup.js`, `project.js`, `compare.js`, `scene-numbers.js`, `title-page.js`) | pure engine (section 5) |
| **`page/`** (`layout.js`, `paginate.js`, `render.js`, `page-model.js`) | pagination (pure) and DOM renderer |
| **`checks/`** (`index.js`, `format.js`, `titlepage.js`, `structure.js`, `characters.js`, `project.js`, `craft.js`, `text.js`, `util.js`) | check registry, closed vocabulary (5.4) |
| **`tableread/`** (`turns.js`, `voices.js`, `reader.js`, `highlight.js`) | table read (section 6) |
| `validators/` (`rubric.js`, `feedback.js`, `grade-choice.js`, `grade-edit.js`, `grade-project.js`, `prompt-score.js`, `progress-rules.js`, `spec.js`, `messages.js`, `index.js`) | grading glue, ports of M plus `grade-project.js` |
| `editor/` (`editor.js`, `editor-model.js`) | Fountain text editor (textarea + gutter), section 9 |
| `components/` (`workbench.js`, `workbench-model.js`, `example-block.js`, `diff.js`, `dnd.js`, `dialog.js`, `toast.js`, `ai-send.js`, `prompt-parts.js`; **`page-view.js`, `navigator.js`, `problems-panel.js`, `stats-bar.js`, `read-controls.js`, `beat-board.js`**) | UI parts |
| `lesson/` (`loader.js`, `lesson-view.js`, `lesson-model.js`, `step-runner.js`, `sessions.js`) | port |
| `exercises/` (`engine.js`, `feedback-panel.js`, `save-to-script.js`, `capstone-project.js`; `types/{qc,match,order,fill,fix,live,write,prompt,project,tag,read,convert,tighten,board}.js`) | 14 widgets |
| `shell/` (`app.js`, `nav.js`, `router.js`, `home.js`, `progress-map.js`, `settings.js`, ...) | port |
| `tools/` (`sandbox.js`, `script-library.js`, `project-manager.js`, `prompt-workshop.js`, `cheatsheet.js`, `ai-client.js` + models) | tools |

Single-page app, hash routes: `#/home`, `#/lesson/<id>/<step>`, `#/sandbox`, `#/library`, `#/project/<name>`, `#/prompts`, `#/cheatsheet`, `#/settings`.

### 3.4 Lesson completion rules
Pure functions in `validators/progress-rules.js`, **ported from M as built**: a lesson is complete when all required steps passed; skipping after 3 failed checks marks it `completed_with_help`; optional steps are stretch; checkpoints pass at 70% weighted and **gate the ring/badge, not the unlocking** (M task 15 decision); `unlockAll` for `--preview`. The unlocking policy follows the content plan section 5 (lessons in order inside a module; a module opens when the earlier module's lessons are done), expressed in `course.yml` (`unlock: sequential`) and unit-tested. Id conventions (content plan, as M): lesson `m<N>-l<M>`, checkpoint `m<N>-cp` (N = 2 to 9), step `<id>-s<k>`; directories zero-padded (`m02-page`), ids never.

---

## 4. Content format

### 4.1 Decision
As M: Markdown with YAML front matter and fenced `exercise` YAML blocks, compiled by Node into JSON (`assets/content/`, git-ignored; `content:build` runs lint first and writes only when clean). Raw HTML disabled, and **no `style=` attribute may reach the compiled HTML**: markdown-it renders table column alignment (`:---:` in a delimiter row) as `style="text-align:..."`, which the strict CSP (10) would block silently; the compiler rejects alignment markers in tables (or emits a class), and a lint check greps the compiled HTML for `style=`. `uv run fountscreen` checks `assets/content/manifest.json` exists and prints the command if not.

### 4.2 Where content lives
```
content/
  course.yml                 modules, titles, estimated minutes, unlock policy, token defaults (genre: drama, hero: Alex)
  m01-orientation/ ... m10-capstone/      one .md per lesson, checkpoint.md for modules 2..9
  data/
    glossary.yml  prompt-checklist.yml  craft-words.yml (we-see, camera words, unfilmable verbs, prose verbs)
    cheatsheets/m01.md ... m09.md
    ai-output-samples/*.txt              sample AI answers with seeded defects
    projects/messy/*.fountain            module 8 fixture files (ferry-a, ferry-b, ...)
    stories/the-last-ferry.fountain      BOARD cards and module 7/8 samples
    examples/split-speech.fountain       m4-l4 read-only example that crosses a page (about 45 action rows, then a 12-line OTTO speech); referenced by a fence attribute `src=examples/split-speech`, compiled to `examples/split-speech.json` ({text}); lint rule in 4.6
```
The layout and names follow the content plan section 6. Fixtures are original (content plan A4).

### 4.3 Lesson file
As M. Front matter fields from the content plan (`id title module order kind prereqs estimatedMinutes objectives outcomes glossary`) plus `optional` (as M). Body: `## Key point` blocks alternating with fenced `exercise` blocks. Plain ` ```fountain ` fences are read-only examples: raw text on the left, formatted page on the right (`components/example-block.js`); a fence may carry `fragment: true`, `expect: [codes]`, `onePage: false` or `src=<example>` attributes in its info string (`fountain fragment`, `fountain expect=CUE_NO_BLANK_BEFORE`, `fountain onePage=false src=examples/split-speech`; with `src` the fence body is empty). Tokens `{{genre}}`, `{{hero}}` only in prompts, briefs and templates.

Whitespace rule (content plan A2): a line holding only two spaces is meaningful (m4-l3, m4-cp). The compiler keeps fence text byte for byte (LF only; CRLF in a source file is normalized, trailing spaces are not trimmed); `.editorconfig` sets `trim_trailing_whitespace = false` for `content/**`; the lint fails an exercise that declares `needsTwoSpaceLines: true` when its text has none. The editor shows lines that hold only spaces with a visible marker (section 9.3).

### 4.4 Compiled artifact
As M: `manifest.json` (`contentVersion` hash, index of lessons, steps, `required`, glossary) plus `lessons/<id>.json` (`blocks: [{kind:"text",html},{kind:"example",fountain,flags},{kind:"exercise",spec}]`), `glossary.json`, `prompt-checklist.json`, `craft-words.json`, `cheatsheets/*.html`, `samples/*.json`, `projects/<fixture>.json` (a fixture project is one JSON file `{files:[{name,text}]}`), `examples/<name>.json` and `stories/<name>.json` (`{text}`; follow-up C9). `solution` is shipped in the JSON (offline, not a secret).

### 4.5 Exercise schemas
**This section is authoritative for field names** (the content plan sections 4 and 6 sketch them; where they differ, this section wins and the content authors follow it). Common fields, enforced by `validators/spec.js`:

| Field | Type | Notes |
|---|---|---|
| `type` | enum | `qc match order fill fix live write tag read convert tighten board prompt project` (14, as the content plan) |
| `id` | string | `<lessonId>-s<n>`; unique, stable |
| `prompt` | string | inline Markdown |
| `fountain` | string | starting text (editor or display) |
| `fragment` | bool | skips the "heading first" and "caps on first appearance" lint rules for this text |
| `expect` | string[] | format codes the **start** text must produce (seeded defects); lint compares exactly |
| `solution` | string or typed | revealed after 3 failed checks or on request; must pass its own checks |
| `hints` | string[] (max 3) | progressive |
| `success` / `feedback` | string / map code to string | pass text; per-code overrides of `strings/en.json` |
| `required` | bool (default true) | false = stretch |
| `points` | number | checkpoints only |
| `alt` | string | **required for `read`**: the read-along text alternative (content plan 6) |
| `lockedLines` | line numbers or anchors | editor locked lines for templates |
| `kind` (front matter) | `lesson` \| `checkpoint` \| `capstone` | `m1` lessons use `lesson`; `m<N>-cp` files `checkpoint`; module 10 `capstone` |
| `needsTwoSpaceLines` | bool | see 4.3 |

Per-type fields. **Locating things:** content never relies on raw line numbers of text the learner edits. A locator is `{text, nth?}` (the nth element whose text contains `text`, default 1) or `{line}` only where `lockedLines` fixes the position. Checks always take locators.

| Type | Fields | Grading |
|---|---|---|
| `qc` | `mode: single\|multi\|preference`, `options:[{id,text,explain?}]` (2 to 5), `answer:[id]`, `stores?: genre\|hero` | exact ids; preference always passes and stores the choice |
| `match` | `pairs:[{left,right}]` or `categories`; `distractors?` | pairs vs key; keyboard operable |
| `order` | `items:[{id,text}]`, `answer:[ids]` or `constraints:[{before,after}]` | equality or constraints; names the first wrong position |
| `fill` | `fountain` with blanks `@{b1}`; `blanks:{b1:{accept[]\|regex\|choices[], normalize?}}` | per blank; case never normalized for forced names; the filled template must parse (lint tries every accepted answer) |
| `fix` | `fountain` (defective), `defects:[{id,label,hidden?,check:{...}}]` (1 to 6), `compareToSolution?:{ignore:[...]}` | each defect a named check; pass = all defects fixed AND no new problems (`parse.noNewProblems` against the start) |
| `live` | `fountain`, `task`, `goal?:{checks:[...]}`, `ack?` | goal checks if given, else changed + ack; shows a diff against the start and the page change |
| `write` | `fountain?` template, `lockedLines?`, `rubric:[{check, args?, weight, label, failMessage, required?, stretch?}]`, `passAt?` | rubric; never taste; `stretch` = bonus; coaching items are `coaching:true` (never gate) |
| `tag` | `fountain`, `labels:[types]` (subset of the parser's element types), `answer?` override map | per line: the learner's label equals the parser's type unless overridden; wrong lines highlighted with the right type |
| `read` | `script` (Fountain), `alt` (required), `question` (a `qc` body whose correct options each carry `evidence: "<substring of alt>"`), `startAt?`, `narrator?: bool` | like `qc`; the read-along text is always shown and always sufficient; audio is an aid; lint checks every `evidence` occurs in `alt` (case-insensitive) |
| `convert` | `source` (prose or chat transcript), `fountain?` template, `rubric:[...]` (element types present, key facts as `text.containsAny` token sets, banned prose words) | rubric |
| `tighten` | `fountain`, `scope: all\|action\|dialogue\|{scene:n}`, `limits:{maxLines?,maxWords?,maxParagraphLines?,maxDialogueLines?}`, `banned:[phrases]`, `required:[tokens]` | counts and token lists; limits gate only inside the step that states them |
| `board` | `cards:[{id,text,beat?}]` (or `fromStory`), `lanes:[{id,label}]`, `constraints:[{card,in:[lanes]}\|{before,after}\|{card,between:[a,b]}]` | constraints; names the card that breaks one; keyboard mode |
| `prompt` | `mode: write\|repair\|followup`, `task`, `checklist:[ids]`, `outputSamples?:[ids]`, `paste?`, `outputRubric?:[...]` | **the nine checklist detectors are coaching only, everywhere, checkpoint 9 included (owner 2026-12-18): they show a score and hints and never gate.** `spec.js` rejects `requiredItems` and `passAt` on a `prompt` step. A write-mode prompt step passes once the learner has submitted a non-empty prompt ("I tried it" semantics, as `live` without a goal); what gates in module 9 and the capstone is the **output**: strip fences (`cleanup.js`), then `parse` plus format checks through `outputRubric`; repair routes to a `fix`-style editor |
| `project` | `fixture` (id of `data/projects/*`) or `startingFiles`, `task`, `tools:[titlepage,drafts,split,join,renumber,compare,rename,export]`, `rubric:[{check:project.*...}]` | file-level checks (5.4); per-file table plus file messages |

`PROJECT` exercises work on an **in-memory project** (the fixture copied into widget state) through the pure `fountain/project.js` operations; nothing touches the workspace except two explicit actions: "Save as draft" (m8-l3, writes into the learner's own project, as the content plan says) and "Export PDF" (writes to `exports/`). "Save to My Scripts" (m1-l3, m5, m10) is `exercises/save-to-script.js`, M's `save-to-book.js` for `scripts/`.

Check names are a closed vocabulary (the registry in 5.4); `spec.js` looks names and argument shapes up in it, so a typo in content fails the build without a second schema.

### 4.6 Content lint (`tools/content-lint.mjs`, `npm run content:lint`)
Port of M's `tools/lib/lint.mjs` (359 lines) with the Fountain parser instead of abcjs; it imports the same `fountain/`, `checks/`, `validators/` modules as the app, so lint and runtime cannot disagree.

| Check | Detail |
|---|---|
| Front matter + spec | `validators/spec.js`; ids unique and `<lessonId>-s<n>`; prereqs exist; glossary terms defined; no link except internal `#/...` |
| Structure | interleave rule (max 3 consecutive non-interactive blocks), at least 1 exercise per 3 key points, no raw HTML, Markdown compiles |
| Every Fountain text parses | every ` ```fountain ` fence, `fountain`, `solution`, `script`, `source` (if Fountain), fixture file and each accepted `fill` answer parsed with `parseFountain`: zero **errors** and zero format **warnings**, except blocks that declare `expect:` (the start must produce exactly those codes, in any order). **The compared set** is every problem the parser, `checks/format.js`, the model and `cleanup.js` emit at error, warning **and lookalike-info** level, minus a fixed ignore list of parser-internal info codes (`TITLE_UNKNOWN_KEY`, `NOTE_IN_TITLE_PAGE`, `CUE_NO_DIALOGUE`, `DUAL_TOO_TALL`); so every FIX start emits exactly the codes its step names, no more (content plan follow-up 4: cp2 carries six, m9-l3 s2 four). Task 17 runs this against all starts and the diff report is a gate. A solution must produce none of the compared set |
| Heading-first and caps rules | unless `fragment`: the first element after the title page is a scene heading; each speaking character appears in capitals in action before the first cue |
| Solutions pass, starts fail | for `fix write fill convert tighten live tag board`: the stored `solution` passes its checks and the start fails at least one (a `live`/`write` start may pass nothing) |
| READ | `alt` present and non-empty; the `question` answerable from `alt`: every correct option's evidence anchor occurs in `alt` |
| Whitespace | exercises that need two-space lines have them (4.3); no CRLF in compiled text; no tabs inside `fountain` fences except where the exercise says `tabs: true` (indent lessons) |
| Page sanity | each read-only example fits one page when `onePage:true` (default for examples), measured with the real paginator. A `src=examples/split-speech` block (`onePage:false`) must have a page model that contains a `(MORE)` row and a `(CONT'D)` row, and its `(CONT'D)` must be at the top of page 2 |
| Prompt samples | each AI sample classified by `cleanup.js` and `checks` as its metadata says (codes found, fence stripped) |
| Reference overlap | if `.reference_material/` exists locally, no snippet shares a run of 12 or more words with it (content plan 6). Skipped silently in CI where the folder is absent |
| Accessibility | `alt` for every read; images have alt; no instruction depends on colour alone; no `style=` or `<style>` in compiled HTML; `evidence` anchors of every `read` occur in its `alt` |
| Personalization | tokens only where allowed; defaults in `course.yml` |
| Output | `content-lint-report.json` (git-ignored; CI artifact); non-zero exit on any error |

---

## 5. Engine layer (pure JS, all tested under Node)

All code is vanilla ES modules with no DOM. Positions everywhere: `{line (1-based), col (0-based UTF-16), offset (0-based in LF-normalized text)}`; ranges `{start, end}`, `end` exclusive. The editor always works on LF text (CRLF handled by `fileio.py`, as M), so offsets equal the editor's.

### 5.1 `fountain/parser.js`: `parseFountain(text, opts) -> ParseResult`

**Decision: adopt the spike's parser design and data shape** (`spikes/fountain-parser/parser.mjs`, 353 lines, 62 tests). It is the starting point of task 8, not code to copy blindly: the task rewrites it under the full test suite below. Reason: a small hand-written parser gives located elements for every rule, and `fountain-js` 1.2.4 has no locations and disagrees with the spec in 4 of 30 differential cases.

```
ParseResult = { elements[], titlePage|null, notes[], boneyards[], problems[], lineCount }
Element     = { type, text, loc:{start,end}, ...typeFields, runs? }   // dialogue = one element per contiguous speech (lines joined with \n, two-space lines kept as empty lines); character and parenthetical are separate elements, all in source order
types       = title_page | scene_heading | action | character | parenthetical | dialogue | lyric
            | transition | centered | section | synopsis | note | boneyard | page_break
extras      = scene_heading {forced, sceneNumber, prefix}        // prefix: INT, EXT, INT./EXT, I/E, EST...
              character {name, extensions[], forced, dual: null|'left'|'right'}
              section {depth}  transition {forced}  action {forced}
              title_page {entries:[{key, name, values:[{text, loc}], loc}]}
runs        = [{text, line, start, end, italic, bold, underline, note?, noteIndex?}]   // action, dialogue, lyric, centered
problem     = {level: error|warning|info, code, line, col?, message}
```

Parsing approach (as the spike): normalize CRLF/CR; mask boneyard (balanced nesting by default, option `nestedBoneyard:false`) and `[[notes]]` with spaces so lines and columns stay; "void" lines created only by masking neither separate nor join blocks; split into blocks on empty lines (a spaces-only line separates unless a block is open, where it is a deliberate empty dialogue/action line); classify the first line of each block (forced markers, then marker lines, heading, transition, cue); later lines can only be markers (`# = === ~ >x<`), action or dialogue; an inline pass produces `runs`.

Interpretation table (the spike's choices, adopted; they implement the spec text, and where the reference parser differs, the spec wins and the test comment says so):

| Topic | Rule |
|---|---|
| Heading | `^(INT\.?/EXT\|INT\|EXT\|EST\|I/E)[. ]` case-insensitive, plus blank line before and after. Text directly below: action plus `HEAD_NO_BLANK_AFTER`. `INTERIOR` is action. Forced `.` needs an alphanumeric after it (`...` is not a heading) and does not need a blank after |
| Cue | uppercase line (any extension case), blank line before, a following non-blank line. A lone all-caps line is action (no problem unless it matches a lookalike rule in 5.4: `CUE_BLANK_AFTER`, `HEAD_NOT_RECOGNIZED`, `TRANS_NOT_FORCED`). An all-caps line inside an action block with text below gets `CUE_NO_BLANK_BEFORE` **only when it looks like a name** (letters, spaces, `.`, `'`, `-`, up to 4 words, optional extension, no other punctuation): `The door SLAMS.` style lines and `BANG!` stay silent, so legitimate all-caps action is not flagged. `!` forces action, `@` forces a cue (lowercase names). **Spec ambiguity (content plan review 01a, item 1):** a heading with text directly below is also an all-caps line with no blank after, which the cue rule reads as a cue; we choose Action plus `HEAD_NO_BLANK_AFTER` (the spec's wording that headings need blank lines around them wins) and the test comment records the ambiguity |
| Transition | uppercase line ending `TO:` with blank lines around; `>` forces. `CUT TO:  ` (trailing spaces) is not a transition |
| Dual dialogue | `^` on the second cue: `dual:'right'`; post-pass marks the previous speaker `'left'`; none gives `DUAL_NO_PREV` |
| Two-space line in dialogue | kept as an empty dialogue line; a following all-caps line stays dialogue and gets `SPACE_LINE_RUNON` |
| Emphasis | `*` `**` `***` `_`, nesting, no carry across lines, space-at-edge rule, `\*` `\_` escapes, `_` not after a letter or digit |
| Title page | first block only, first line `Key:`; any key accepted (unknown key: info); continuation lines indented 3 spaces or a tab; extension to values (inline and indented) |
| Notes / boneyard | unclosed: left as text plus error (`NOTE_UNCLOSED`, `BONEYARD_UNCLOSED`); a real empty line ends a note search; notes keep their text in `notes[]`; boneyard text recorded in `boneyards[]` |
| Sections/synopsis/page break/centered/lyric mid-block | split the block; no blank line needed. Centered has its own type (the spec calls it action). Lyric ends a dialogue group |
| Tabs | in action four spaces; elsewhere leading whitespace dropped |
| Parenthetical | any `(...)` line inside a dialogue block, in source order with dialogue |

**Adjustments to the spike (and why).**
1. **Title-page hazard (spike open item).** A first line such as `Note: x` or `Cut to:` becomes a title page. Mitigations, all required: (a) the preview **always shows the title page** as page "Title page" (never hidden), with a visible chip in the navigator and the editor gutter marking the block; (b) a new warning `TITLE_PAGE_SUSPECT` when the title page has any key outside the known set (`title credit author authors source notes draft date date contact copyright revision`), or has no `Title`, or a value that looks like prose (more than 12 words); (c) `FIX` content may use it. Tested with `Note: x`, `Cut to:`, `INT:` and a real title page. **Exception (owner decision, 2026-12-25):** a first line that is only `FADE IN:` (any case, spaces around it allowed) never starts a title page; it reads as it would anywhere else in the script (action, because it does not end in `TO:`). `FADE IN: text` and every other key stay as above.
2. **Code vocabulary = the content plan's.** The content plan fixed stable format codes (`CUE_NO_BLANK_BEFORE`, `HEAD_NO_BLANK_AFTER`, `DUAL_NO_PREV`, `SPACE_LINE_RUNON`, ...), used in `expect:` lists and in feedback. The parser emits **these** names (spike names `CUE_NO_BLANK`, `HEADING_NEEDS_BLANK_AFTER`, `DUAL_NO_PARTNER`, `DIALOGUE_GAP_LOOKS_LIKE_CUE` are renamed; `CAPS_LINE_ALONE` becomes `CUE_BLANK_AFTER` when the lone line is short and letters-only). One vocabulary, no mapping layer. Table in 5.4.
3. `problem` gains optional `col`. Parenthetical/title-page/emphasis defects (`PAREN_UNCLOSED`, `EMPH_UNCLOSED`, `TITLE_KEY_NO_COLON`, ...) are detected in the parser where the structure is already known (they need no context), the lookalike heuristics in `checks/format.js` (5.4).
4. Notes crossing a title-page value and multi-line note runs stay known gaps (spike list); notes are grouped by `noteIndex`, and a title-page value with a note inside is reported `NOTE_IN_TITLE_PAGE` (info) rather than handled.
5. **Input hygiene.** A leading BOM and lone `\r` are handled (`fileio.py` strips the BOM, the parser still accepts `\uFEFF`); form feed and other control characters other than tab and newline are replaced with a space in element text with an info problem `CONTROL_CHAR` (so PDF and read-aloud never see them).
6. `parseFountain` is total: it never throws; huge input (over 2 MB) returns `{elements: [], problems:[{error,'TOO_LARGE'}]}`; the editor warns above 500 KB.

**Conformance tests (task 8)**: the spike's 62 cases ported to `node:test` with the fix-ups (the renamed codes, the narrowed `CUE_NO_BLANK_BEFORE`, `TITLE_PAGE_SUSPECT`); one fixture per rule of the Fountain 1.1 syntax (the content plan coverage table, 20 rows, is the checklist); CRLF and BOM twins of every fixture (section 11.1); the ported per-element fixtures of `nyousefi/Fountain`; a dev-only differential test against `fountain-js`; and a seeded random-text fuzz (seed printed on failure) asserting totality, monotonic positions and that the sum of element ranges plus gaps covers the text.

**nyousefi/Fountain licence (checked 2026-12-18 with the GitHub API):** MIT, "Copyright (c) 2012 Nima Yousefi & John August". (File names and the licence verified against the repository tree, 2026-12-18; the repository also ships `RegexKitLite`, BSD, which is not touched.) Plan: port by hand, with the **full MIT notice reproduced** in `THIRD-PARTY-NOTICES.md` (MIT requires the copyright and permission text in copies) and a header comment in each ported fixture file, the small per-element fixtures `SceneHeaders`, `ForcedElements`, `Dialogue`, `DualDialogue`, `CenteredText`, `MultilineAction`, `PageBreaks`, `Notes`, `Boneyard`, and, after the task 8 author has **read each file and found only generic lines**, `Transitions`, `SceneNumbers`, `SectionHeaders`, `Synopses`, `Simple` (their text is generic test lines and their expected types come from the `*Tests.m` assertions, translated to JSON). **Not ported, not committed, not shipped:** `Big Fish.fountain`, `Brick And Steel.txt` (copyrighted scripts) and the `Indenting.fountain` text (it quotes the Brick and Steel sample): the indentation rules get our own fixture. The reference parser's regexes and `FNPaginator.m` are cross-checks only; the spec wins and the case is recorded in a test comment.

**Performance target**: parse + model + paginate under 50 ms for a 120-page script (about 2 MB is the cap, but typical is 100 KB); the editor debounces input at 120 ms; a loose timing test (not a benchmark) guards regressions. No worker in v1.

### 5.2 `fountain/model.js`: `buildModel(parseResult) -> Script`

```
Script  { titlePage, scenes[], characters[], outline[], dualGroups[], stats, problems }
Scene   { index, headingIndex, headingText, kind: INT|EXT|INT/EXT|EST|null, location, time,
          number, forced, startLine, endLine, elements[], synopses[], notes[] }    // elements of the scene, in order
Character { name, cues, variants[], firstLine, firstSceneIndex, speakingLines, words,
            introducedInCaps }
Outline { type: 'section', depth, text, startLine, children[], synopses[], sceneIndexes[] }
stats   { scenes, speakingCharacters, locations[], times[], words, dialogueWords, actionWords,
          hasDual, hasIntercut, hasMontage, hasVO, hasCentered, hasLyric, hasNote, hasBoneyard,
          hasPageBreak, hasSceneNumbers }     // pages and minutes come from the paginator (5.3)
```
- **Heading split**: strip the prefix and the `#n#` scene number; split on ` - `; the last segment is the **time** when it is in a known set (`DAY NIGHT DAWN DUSK MORNING AFTERNOON EVENING LATER CONTINUOUS SAME MOMENTS LATER`...), else null; the rest is the **location** (uppercased, whitespace collapsed). Distinct locations/times drive the capstone checks.
- **Character name normalisation**: strip extensions `(V.O.) (O.S.) (CONT'D)`, `^`, `@`, trailing spaces; `variants` collects near-duplicates (one is a prefix of the other, or edit distance 1 for names of 4+ letters) for `CUE_INCONSISTENT` (`SAM` and `SAMMY`). **Not near-duplicates (owner decision, 2026-12-25):** names that differ only by a number at the end (`GUARD 1` and `GUARD 2`, `GUARD` and `GUARD 2`, `COP #1` and `COP #2`), and names that are both introduced in capitals (`introducedInCaps`).
- `introducedInCaps`: the name appears in capitals as a whole word in an action element before its first cue (or in the same scene before the cue); heuristics documented in tests.
- Intercut = an `INTERCUT` word in a transition or action, or two or more headings joined by it; montage = a heading or action containing `MONTAGE` or `SERIES OF SHOTS`; V.O. = an extension `V.O.`; these are **detection helpers** for `structure.has`, never parsing rules (Fountain has no such elements).
- Dual groups pair `left`/`right` cues with their dialogue.
- `outline` is the section tree with the synopses and scenes under each section.
- `SCENE_NUM_DUPLICATE` is reported on the **second** occurrence of a number (content plan m8-l2 s4: line 9); unit-tested.

### 5.3 `page/`: the paginator (`paginate.js`, layout constants in `layout.js`)

`paginate(script, opts) -> PageModel` is **pure and the single source of truth** for the preview, the page estimate, the lesson checks (`pages.between`) and the PDF. All numbers below are constants in `layout.js`, covered by tests, and documented in the in-app "About the page" help. They follow the common Final Draft style layout (1.5 in left margin, 1.0 in right, 1.0 in top and bottom, Courier 12 pt at 10 characters per inch and 6 lines per inch; checked against the usual industry measurements in review 02a); the result is an **estimate**, and the UI says so. The page is US Letter only here; A4 exists only in the PDF writer (7).

**Grid.** Courier 12 pt: 10 characters per inch (7.2 pt per cell), 6 lines per inch (12 pt per row). Page 8.5 x 11 in = 85 x 66 cells.

| Element | Left edge | Width | Notes |
|---|---|---|---|
| Action, scene heading | 1.5 in (col 15) | 6.0 in (60 cells, right edge 7.5 in) | headings are shown in capitals; text kept as typed in the source; forced indentation kept (tab = 4 spaces) |
| Character cue | 3.7 in (col 37) | up to 38 cells | name + extensions + ` (CONT'D)` when added by the page |
| Dialogue | 2.5 in (col 25) | 3.5 in (35 cells, right edge 6.0 in) | |
| Parenthetical | 3.1 in (col 31) | 2.4 in (24 cells, right edge 5.5 in) | wrapped lines indent one cell under the `(` |
| Transition | right-aligned to 7.1 in (col 71) | within cols 55 to 71 | text longer than 16 cells wraps right-aligned |
| Centered | centered on 4.5 in (col 45) | 60 cells | indentation not kept |
| Lyric | as dialogue | 35 cells | italic |
| Dual dialogue | left box at col 15, right box at col 45 | 28 cells each | cue at box + 9, parenthetical at box + 4 (20 cells), dialogue at box (28 cells) |
| Scene number | left at col 9, right at col 76 | | only when the script has numbers or the setting forces them |
| Page number | right edge at col 75 (7.5 in), header row `-3` (0.5 in from the top edge) | `N.` | page 1 has none |

**Vertical.** Page 66 rows; top margin 6 rows (1.0 in), **body 54 rows**, bottom margin 6 rows (1.0 in). (Review 02a correction: the first draft of this plan had 55 body rows and a 5-row bottom margin, which contradicts the 1 in bottom margin. Some tools squeeze 55 or 56 rows by letting the last row use part of the margin; FountScreen keeps the margins literally. `LINES_PER_PAGE = 54` is the one constant, a parameter in tests, and every other "55" below is that constant.) Body rows are numbered `0..53`; header rows are negative (`-3` is the page number row). Blank rows **before** an element: scene heading 2, action 1, character 1, transition 1, centered 1, dual block 1, lyric block 1; dialogue and parentheticals inside a group 0. A blank row at the top of a page is dropped. Spacing is computed over **printed** elements only (a section, synopsis, note or boneyard between two elements does not add or remove rows). Sections, synopses, notes and boneyard are **not printed** (a view option "show notes" renders notes as boxed text in the preview only, never in PDF). A `page_break` starts a new page. Emphasis runs carry through wrapping (`runs` per row).

**Extra blank lines (content plan 01a item 2).** The spec passes extra blank lines in Action through; FountScreen uses exactly the fixed blank rows above and says so in the in-app "About the page" help ("extra blank lines are not kept; the page spaces elements by the standard"). **Masked text.** Notes and boneyard inside a printed line are **removed** from the row text (not replaced by spaces), runs keep their source columns for click-to-jump; spaces typed by the learner stay.

**Wrapping.** Greedy at spaces to the width in cells (one UTF-16 unit = one cell; wide or combining characters are not handled and are measured as 1 cell, documented limit); a word longer than the width is broken at the width; trailing spaces trimmed; leading spaces kept in action.

**Break rules** (the real "pagination rules"; each has a test):
1. A forced `===` page break ends the page.
2. A scene heading is never the last thing on a page: it moves to the next page unless at least 2 rows of the following element fit under it.
3. Action splits only between rows, with at least 2 rows on each side (widow/orphan 2); a paragraph of 3 rows or fewer never splits.
4. A dialogue group (cue, parentheticals, dialogue) keeps the cue with at least 2 rows of speech. It may split between speech rows, preferring the end of a sentence (a row ending `.`, `?`, `!`) within the last 4 fitting rows, otherwise the last fitting row; at least 2 speech rows go to the next page. On a split, `(MORE)` is added on the last row of the page at the **character-cue column (col 37)** (conventions differ between tools; the column is the constant `MORE_COL` in `layout.js`; it consumes one row of the page's 54) and the next page starts with the cue plus ` (CONT'D)` (not added when the cue already has `CONT'D`). A parenthetical is never the last row of a page and never the first row of speech after a split.
5. A transition may not start a page: the last 2 rows of the previous element (or the whole previous block if short) move with it.
6. A dual-dialogue block is atomic; if taller than a page it is paginated as two normal blocks and an info problem `DUAL_TOO_TALL` is reported.
7. **CONT'D after action** (option `contdAfterAction`, default **on**): when the same speaker's cue follows only action since their previous dialogue in the same scene, the page shows ` (CONT'D)` after the name, after any extension (`MARA (V.O.) (CONT'D)`), and not in dual dialogue (the source is not changed). Typed `(CONT'D)` is shown as typed and never doubled. The row counts of a cue with the added ` (CONT'D)` are computed with the added text, so the page count never disagrees with the display. This is the page behaviour the content plan (m4-l4) refers to; both lines in m4-l4 K2 ("the page adds `(MORE)` and `(CONT'D)` itself when dialogue splits") hold.
8. The title page is page 0: not counted, not numbered, in the PDF it comes first. Layout: `Title` (capitals, centered, about 1/3 down: row 16 of the 54), `Credit` and `Author` centered below it (2 rows apart), `Source` centered below (2 rows), `Draft date` and `Contact` bottom-left/bottom-right blocks (`Contact` bottom-left at col 15, `Draft date` right at col 75, last body rows); unknown keys `Notes`, `Copyright`... bottom-left above `Contact`.

**Output.**
```
PageModel { grid:{cell:7.2, row:12, topRows:6, bodyRows:54, cols:85},
            pages:[{number, rows:[{row, kind, col, align?:'left'|'right', text, runs, src:{line, col, elementIndex}, flags}]}],
            titlePage:{rows}|null,
            stats:{pageCount, lastPageRows, pages: fractional, minutes, rowsTotal},
            warnings[] }
```
`row` is the explicit body row index (0 to 53; header rows negative; blank rows are simply absent), so the PDF writer and the DOM renderer need no layout rules; `kind` is the element type for styling (`page_number`, `more`, `contd` included); `col` is the left cell, or the **right-edge cell** for `align:'right'`. Courier is monospaced, so both renderers convert a right-aligned row to `left = col - text.length` themselves (the DOM renderer uses only `col-N` classes); `src` links rows to source lines for **click-to-jump both ways** (page row to source, source caret to page row via `rowsForLine(model, line)`). `pageCount` = pages with content (ceil); `pages` = `pageCount - 1 + lastPageRows/LINES_PER_PAGE` rounded to one decimal.

**Time estimate (documented as an estimate).** `minutes = pages` (1 page about 1 minute), shown as `"4.6 pages, about 5 min (estimate)"`. There is no dialogue/action weighting in v1 (dialogue-heavy pages play faster, action-heavy slower; the app says so in the help text: "typically within 10 to 15 percent of other tools, but never exact"). The title page is excluded. Content checks that need "the page estimate" (content plan: `pages.between 3 to 8`, `0.5 to 1.5`, "page estimate increased") use `stats.pages` (fractional), while "PDF page count equals the page estimate" (m8-l5) compares `export_pdf`'s `pages` (body pages, no title page) with `stats.pageCount`; the `export_pdf` result reports both `pages` and `totalPages`.

**Tests:** golden fixtures (script text -> page rows JSON, including a script that splits a long speech with `(MORE)`/`(CONT'D)` and one that ends a page on a heading), plus **invariant tests** over seeded generated scripts: no page has more than 54 body rows; no page ends with a heading or a parenthetical; no page starts with a transition or a blank row; every dialogue split has `(MORE)` and `(CONT'D)` and never leaves one speech row alone on either side; numeric checks of the layout constants (cols 15/25/31/37/55-71, 54 rows, 85 x 66 cells) and of the MORE/CONT'D rows;  concatenating all row texts (minus added `(MORE)`/`(CONT'D)`) equals the non-masked source text; paginating is deterministic and idempotent.

### 5.4 `checks/`: check registry, format codes, feedback

Each check is a pure function `(ctx, args) -> {pass, issues[], message}` where `ctx = {text, parse, script, pages, settings, original?}`. `issue = {code, severity, line, col?, params, messageKey, location}`; messages come from `strings/en.json` by key with `{line}`, `{name}`, `{found}`, `{expected}` placeholders ("Line 4 looks like a character cue but has no blank line above it"). Port of M's `validators/checks/index.js` mechanism, including its **"no vacuous passes"** flag: a check declares `requires: 'elements'` (and similar) and fails when the text is empty.

**Format codes** (the content plan's table, section 4; `Source` says which layer detects it). *Lookalike* detectors are heuristics: severity `info` in the learner's problems panel ("looks like..."), and they only gate inside steps whose defect checks or `expect:` name them.

| Code | Source | Detection |
|---|---|---|
| `HEAD_NO_BLANK_AFTER` | parser | heading followed directly by text |
| `HEAD_NOT_RECOGNIZED` | format, lookalike | line starting `INTERIOR`, `EXTERIOR`, `INT -`, `INT:` or with a heading shape (location and `- DAY`) that the parser read as action |
| `ACTION_AS_HEADING` | format | action text read as a heading: heading whose text contains a sentence verb pattern (ends with `.`/`?` and has 9 or more words) or `EST.` followed by a year or prose |
| `CUE_NO_BLANK_BEFORE` | parser | all-caps line under text in an action block |
| `CUE_BLANK_AFTER` | parser | lone all-caps short line followed by a blank (read as action) |
| `CUE_LOWERCASE` | format, lookalike | a line in a block whose next lines look like speech, matching a cue name used elsewhere, or followed by a parenthetical, but not uppercase |
| `CAPS_ACTION_AS_CUE` | format | a cue whose name is in the sound-word list in `craft-words.yml` (must contain `BANG`, `CRASH`, `BOOM`, `SMASH`, `SILENCE`) and whose "dialogue" reads as a sentence of narration; the fix is `!`. The list is a heuristic and fragile by nature, so the **step grades by `element.type`** (the line must become Action), never by this code alone; the code is a hint |
| `SPACE_LINE_RUNON` | parser | two-space line followed by an all-caps line in dialogue |
| `DIALOGUE_SPLIT` | format | a blank line inside a speech: the remainder reads as action but follows a dialogue block and starts lower-case/continuing speech punctuation |
| `PAREN_UNCLOSED`, `PAREN_AS_ACTION` | parser / format | `(` line without `)`; parenthetical-shaped line outside a dialogue block |
| `TRANS_NOT_FORCED` | format | caps line ending in a transition word (`FADE OUT.`, `INTERCUT WITH:` without `>`, `DISSOLVE`) read as action |
| `EMPH_UNCLOSED`, `EMPH_ACCIDENTAL` | parser | unmatched `*`/`_` on a line; `*` pair that wraps spaces or math-like text (`2*3*4`) |
| `DUAL_NO_PREV` | parser | `^` with no previous dialogue block |
| `NOTE_UNCLOSED`, `BONEYARD_UNCLOSED` | parser | |
| `SYNOPSIS_MULTILINE` | parser | a synopsis (`=`) whose next line is text without a blank |
| `TITLE_KEY_NO_COLON`, `TITLE_VALUE_NOT_INDENTED` | parser | title-page lookalike block (first block, `Key` text) / continuation line without 3 spaces or tab |
| `TITLE_PAGE_SUSPECT` | parser | see 5.1 adjustment 1 |
| `SCENE_NUM_DUPLICATE` | model | scene number reused |
| `CUE_INCONSISTENT` | model | two cue names that look like one person; see 5.2 for the two exceptions |
| `CUE_NOT_INTRODUCED` | model | first mention in action not in capitals |
| `CHAT_STYLE_CUE` | cleanup | `**NAME:** text` or `NAME: text` instead of a cue |

Internal codes without content-plan names (`TITLE_UNKNOWN_KEY`, `NOTE_IN_TITLE_PAGE`, `CUE_NO_DIALOGUE`, `CONTROL_CHAR` info from the parser; `DUAL_TOO_TALL` info from the paginator; `TOO_LARGE` error) are never used in content and are ignored by the `expect:` comparison (4.6); the cleanup codes `CODE_FENCE`, `CHATTER`, `NO_HEADINGS` belong to the AI-output flow only. **The code table above is exactly the content plan's list of 25** (checked 2026-12-18 against 01 section 4: same names, same count, none missing, none extra). The problems panel shows errors and warnings by default and info on request; **the checks, not the panel, decide gating**.

**Check vocabulary (closed, names are the single source for `spec.js`).** Locators `{text, nth}`; most checks accept `scene: n` to scope to one scene.

| Family | Checks |
|---|---|
| parse | `parse.clean {levels}` (no problems at those levels; default errors+warnings), `parse.noNewProblems` (compared with the start), `parse.codes {absent[]\|present[]}`, `parse.problemCount {max}` |
| element | `element.type {at: locator, is}`, `element.count {type, min, max, scene?, unit?, startsWith?}` (`startsWith` counts only elements or lines that begin with that text; `unit: 'lines'` counts the printed source lines of the matching elements instead of the elements; needed because lines without a blank line between them are one Action element: m2-l3 s2, m3-l3 s2, m5-l4 s1), `element.sequence {types[]}` (in order, gaps allowed), `element.between {type, after, before}` (e.g. a transition between two headings), `element.afterLine {at, type, min?, distinct?}` (`distinct: true` asks for different characters: m6-l3 s1), `element.last {type}` (ends on an action line) |
| heading | `heading.valid` (all headings recognised), `heading.count {min}`, `heading.startsWith {at, prefix}`, `heading.contains {at, text}`, `heading.locations {min}` (distinct), `heading.times {min}`, `heading.hasIntAndExt`, `heading.hasDayAndNight`, `heading.number {at, is}` |
| inline | `emphasis.span {text, italic?, bold?, underline?}`, `text.contains`, `text.containsAny {tokens[]}`, `text.matches {regex}`, `text.notContains {phrases[]}`, `text.preserved {text}` (line kept with indentation), `centered.has {text?}`, `indent.kept {at, min}` |
| dialogue | `cue.extension {at, has}` (`V.O.`, `CONT'D`), `dialogue.lines {min, perSpeaker?}`, `dual.pairs {min, max}`, `dual.shown` (the page puts the pair in two columns), `lyric.has`, `parenthetical.count {max}` |
| title page | `titlepage.has {keys[]}`, `titlepage.first`, `titlepage.value {key, matches}`, `titlepage.blankAfter` |
| structure | `scenes.count {min, max}`, `sections.count {depth, min}`, `synopses.count {min, perSection?}`, `note.has {prefix}` (`Logline:`, `PROMPT:`, `CHANGED:`, `Want:` ...), `note.wordsMax {prefix, max}`, `boneyard.has {containing?}`, `structure.has {construct: intercut\|montage\|dual\|vo\|lyric\|centered\|pagebreak\|scenenumbers}`, `structure.under {section, scene}` (a heading placed after a section line and before the next), `transitions.count {max}` |
| characters | `characters.speaking {min}`, `characters.introduced` (all in capitals on first mention), `characters.consistent` (no `CUE_INCONSISTENT`), `characters.distinct {min}` |
| pages | `pages.between {min, max}` (fractional), `pages.increased` (vs `original`), `pages.count {min,max}` (whole) |
| scene numbers | `scenenumbers.unique`, `scenenumbers.sequence {from}` (1..n), `scenenumbers.present` |
| project | `project.fileCount {n}`, `project.scenesPreserved {originals}` (normalised heading + element hash set, duplicates collapsed per `uniqueScenes`), `project.compareEqual {against}` (`fountain/compare.js` element-sequence equality), `project.titleOnlyInFirst`, `project.draftExists {n}`, `project.draftDateChanged`, `project.exported {pages}` |
| prompt | `prompt.*` detectors from `prompt-checklist.yml` (ported in `prompt-score.js`) |
| craft (coaching only, never gate) | `craft.actionParagraph {maxRows: 4}`, `craft.weSee`, `craft.camera`, `craft.unfilmable`, `craft.parentheticals {ratio}`, `craft.dialogueBlock {maxRows: 8}`, `craft.cutTo`, `craft.wordsPerLine {per speaker}`. Word lists in `content/data/craft-words.yml` (compiled), so authors tune them without code. A `craft.*` item inside a rubric must carry `coaching: true` or `spec.js` rejects it |
| tighten / convert | `tighten.limits {...}`, `tighten.banned`, `tighten.required`, `convert.noProseVerbs` (from `craft-words.yml`), `convert.factsKept {groups}` |
| source | `source.changed`, `source.differs {from}` |

Coverage was cross-checked against every `Check:`, `Checks:` and `Rubric` line of the content plan (modules 1 to 10, capstone criteria 1 to 7). Capstone criterion 8 (checklist, reflection) is honour system, no check.

**`rubric.js`, `feedback.js`**: ports of M (150 and 235 lines). Pass rule (M as built): with no `passAt` every non-stretch, non-coaching item must pass; with `passAt` the `required` items gate and the weighted ratio must reach it (checkpoints 0.7); stretch and coaching items are bonus; an empty rubric never passes. Feedback assembles per-defect lists (`fix`), per-line tags (`tag`), per-criterion rows, escalating hint ladder, and the show-solution rule (offered from 3 failed checks, requestable at any time, a reveal before a pass makes it `completed_with_help`).

### 5.5 Other pure modules

| Module | Role |
|---|---|
| `fountain/cleanup.js` | AI-output repair: `stripFences(text)`, chatter removal (lines like "Here is your script", "Let me know if..." before the first and after the last Fountain-looking line), `chatStyleCues` (detect `**MARA:** text` / `MARA: text`, offer a fix that rewrites them as cues), prose-summary detection (scene text with no cues or headings). Port of the idea of M's `prescan.js` `CODE_FENCE`/`CHATTER` rules, **not** a Fountain parser. Codes: `CODE_FENCE`, `CHATTER`, `CHAT_STYLE_CUE`, `NO_HEADINGS` |
| `fountain/project.js` | pure text operations for projects, used by the checker and the manager UI so both share semantics: `splitBySections(text, depth)`, `splitByScenes(text)`, `joinParts(parts)` (keeps title page of the first, drops duplicate title pages, one blank line between), `renumberScenes(text)`, `stripSceneNumbers`, `setTitlePage(text, entries)`, `normalizeBlankLines`, `dedupeScenes`, `removeTransitions`. All operate on parse positions (not regexes on raw text), keep the file's end-of-line style and everything they do not edit byte for byte, and return `{text, report}` |
| `fountain/compare.js` | element-sequence compare for draft comparison and `project.compareEqual`: normalises (collapses whitespace, ignores boneyard, notes optional, scene numbers optional), runs an LCS over `(type, normalizedText)` and returns added/removed/changed scene-level hunks `{kind, sceneIndex, lines}`. `components/diff.js` (port) renders them |
| `fountain/scene-numbers.js`, `fountain/title-page.js` | pure helpers used by `project.js` and the checker (insert/refresh `#n#`, edit title-page key values) |
| `validators/prompt-score.js` | port of M's (378 lines): applies `prompt-checklist.json` rules (nine detectors) to the learner's prompt; output side: `cleanup.js` then parse + format checks |
| `validators/grade-project.js` | `PROJECT` grading: runs the project checks over the in-memory file set and the exports record |
| `validators/spec.js` | build-time validation of front matter and exercise blocks against 4.5 and the registry (M's is 762 lines; the Fountain one is smaller) |

---

## 6. Table read (`tableread/`)

Feature decision (owner, 2026-12-18): in v1, **offline**, never a gate (every `READ` step has `alt`, the read-along text, and is answerable from it alone).

**Spike facts (authoritative; `spikes/webview2-voices/README.md`)**: only local OneCore voices are exposed in WebView2 (3 English on the test machine: David, Mark, Zira; no "Online (Natural)" voices); `getVoices()` is empty until `voiceschanged` (about 15 ms later); `word` boundary events with `charIndex` and `charLength` fire for local voices (highlighting works) plus `sentence` events; pause/resume work (boundaries stop while paused); `cancel()` fires `error: "interrupted"`, not `end`; pitch and rate are accepted, pitch audibility unconfirmed; works from the loopback http page with no user gesture; voices vary per machine.

**Design.**
- `turns.js` `scriptToTurns(script, opts) -> Turn[]`: one **utterance per speaker turn** (best for boundary offsets): `Turn {id, role:'narrator'|'character', speaker?, text, map:[{from, to, line, col, elementIndex}]}` where `map` converts an utterance `charIndex` into a source position. Narrator reads: scene headings as spoken text (`INT.` -> "Interior.", `EXT.` -> "Exterior.", ` - DAY` -> " Day." ), action paragraphs; **not read by default**: transitions, parentheticals, sections, synopses, notes, boneyard, scene numbers, the title page except `Title` and `Author` ("Title. By Author."). Spoken substitutions (`INT.` to "Interior.") map their whole spoken span to the whole original source span, so a boundary inside a substitution highlights the full heading and never a wrong column. Characters read their dialogue; a dual-dialogue pair is read left then right (documented). Option `narrator: off` reads dialogue only. Option `readHeadings`/`readTransitions`. Very long action is split at sentence ends (about 220 characters max per utterance) so no voice stalls.
- `voices.js` `pickVoices(all) -> Voice[]`: keep only `voice.localService === true` **and** `lang` starting `en`; sort by name for determinism; `assign(characters, voices) -> Map<name, {voice, rate, pitch}>`: the narrator gets `voices[0]` at rate 1.0, pitch 1.0; characters get combos `(voice, rate, pitch)` from `voices x [(1.0,1.0), (1.1,0.8), (0.92,1.25)]` skipping the narrator's, chosen by a hash of the normalised name (`fnv1a`) and **linear probing** to the next unused combo, in order of first appearance; deterministic for a given script and voice set. Stability is promised only for characters that first appear **later** in the script than the existing ones (an earlier new speaker may displace a later colliding one; the golden test documents both cases). With more speakers than combos, combos are reused round-robin and the UI says so. Never assumes names (David/Mark/Zira are only the spike machine). With one voice the combos differ only by rate/pitch; the UI says "few voices installed; add more in Windows Settings > Time & language > Speech" (link text only, no URL in content). Pitch audibility is unconfirmed: task 29 includes a listening check; if pitch variation is inaudible the combos fall back to rate-only (the combo list is one constant).
- `reader.js` `createReader({synth, UtteranceCtor, getVoices, onEvent})`: a small state machine (`idle|loading|speaking|paused|stopped|done|unavailable`) driven by a **run token**: every `start()` increments the token; handlers from older runs are ignored, and `error: "interrupted"` (and `"canceled"`, which some engines send) is treated as a normal stop, so a stale `onend` after `cancel()` never advances the reader (spike gotcha). Every handler checks the run token **and** that its utterance is still the current one. Any other `error` (`synthesis-failed`, `audio-busy`, `not-allowed`...) ends the run in an `error` state with the text alternative and never auto-retries or advances. `word` events with `charLength` 0 or missing highlight up to the next whitespace; `sentence` events are ignored. It reads `getVoices()` immediately (non-empty on later visits) and otherwise waits for `voiceschanged` or a 1.5 s poll; `voiceschanged` may fire repeatedly and re-picks voices between runs, never mid-run; if no local English voice exists the state is `unavailable` (and recovers to `idle` if a later `voiceschanged` brings one) and the UI shows the text alternative ("No offline English voice is installed. Read the script below; this step works without sound."). API: `start(fromTurn?)`, `pause()`, `resume()`, `stop()`, `seek(turnIndex)`, rate multiplier. Events `{type:'turn'|'word'|'end'|'state', turn, line, col, length}` feed `highlight.js`: the current word/turn is marked on the page with the **CSS Custom Highlight API** (`CSS.highlights`, `::highlight(read)` in `page.css`; Chromium 105+, WebView2 159 in the spike), falling back to a row class when the API is missing; the source side is the **gutter line** (class) plus scroll-into-view, not a textarea selection, so reading never steals focus or moves the caret. Updates are throttled to animation frames. Live-region announcements are per turn (speaker and line), never per word.
- The reader never calls the network: voices are filtered to `localService`; if the engine ever exposed a non-local voice it is ignored. `speechSynthesis.cancel()` is called on route change, window close, `READ` step unmount and when the text changes while reading (text changes stop the run, never edit-in-flight).
- UI (`components/read-controls.js`): Play/Pause, Stop, speed (0.75 to 1.5), "start from here" (click a page row or the caret line), "Narrator" and "Voices" toggles, a read-along list with the speaker label, live status via `announce()`, a visible text alternative that scrolls with the highlighted turn. Reduced motion: no smooth scroll.
- Settings: `tableread {enabled, rate, narrator, readHeadings}`; `enabled:false` hides the controls everywhere (but `READ` steps still show `alt`).

**Tests** (no WebView2 in CI): a fake `speechSynthesis` (queue, `speak`, `cancel` firing `error:'interrupted'`, `pause/resume`, scripted `word` boundaries, delayed `voiceschanged`, empty list, only a Portuguese voice, non-local voices) drives `reader.js`: ordering, cancel race (stale `end` ignored), pause/resume, no-voice fallback, boundary to source mapping, seek, route-change cancel. `turns.js` and `voices.js` have golden tests (same script and voice set give the same assignment; adding a character does not change earlier assignments; one-voice and zero-voice cases). **Manual check (task 29, in `--preview`)**: listen to the real voices once on the owner's machine, including whether pitch is audible.

---

## 7. PDF export (`pdf.py`, stdlib)

**Design decision (confirms `PLAN.md` 5.3).** Courier is one of the 14 base PDF fonts, so the PDF needs no font embedding and no dependency. The PDF uses standard Courier (`Courier`, `Courier-Bold`, `Courier-Oblique`, `Courier-BoldOblique`); the screen uses Courier Prime, which has the same 0.6 em advance, so line breaks and page breaks are identical by construction. Screenplain (MIT, `media-tools` already uses it) is a fallback only if the stdlib writer exceeds about 400 lines or fails the checks below; its licence must be re-checked then.

**One paginator.** JS paginates once (`PageModel`, 5.3); `export_pdf(model, name, options)` receives the page model, **not the source text**, so screen and PDF cannot disagree. Python never re-paginates; it validates the model strictly (caps: at most 600 pages, 66 rows per page, `row` -6 to 53 and unique per page, 200 characters per row, `col` 0 to 84 and `col + len <= 85`, runs within row text, allowed `kind` and style flags, `paper` one of `letter`/`a4`; anything else returns `{ok:false, error}`). A script longer than 600 pages (the parser accepts up to 2 MB) is refused with a plain message.

**Writer.** PDF 1.4: objects Catalog, Pages, one Page per page (MediaBox `[0 0 612 792]` for `letter`, `[0 0 595 842]` for `a4`; same grid, same page count, same left and top margins, the A4 sheet is 17 pt narrower (right margin shrinks from 1.0 in to about 0.77 in, the text area ends at 7.5 in and still fits) and 50 pt taller (extra space at the bottom)), 4 font objects (`Type1`, `BaseFont`, `WinAnsiEncoding`), one content stream per page (Flate-compressed with `zlib`), Info dictionary (`Title` from the title page or the file name, written as a UTF-16BE hex string with BOM so it is valid for any character, `Producer` `FountScreen <version>`, no author or path), xref table (entries exactly 20 bytes each, byte offsets taken from the binary buffer, not from text lengths), trailer, `%%EOF`. Row placement, with `H` the page height (792 or 842, **anchored at the top**): `x = col * cell` (`left = col - len(text)` first for `align:'right'` rows), baseline `y = H - (topRows + row + 1) * rowHeight + 3` (3 pt descent offset; header row `-3` gives 0.5 in from the top), all constants from the model's `grid` header, so Python holds no layout knowledge besides the model. Styles: bold and italic map to the four fonts; underline is a 0.5 pt line under the run (`re`/`l` operators); runs are drawn with `Tj` at their own x. Strings: escape `\ ( )`, encode **cp1252** (WinAnsi) character by character (Python's `cp1252` codec rejects five undefined code points, so each character is encoded in a `try`); characters outside cp1252 (emoji, non-Latin, those five) are replaced with `?` and a warning `PDF_UNSUPPORTED_CHARS` (count, first line) is returned and shown in the export dialog (documented limit: no emoji or non-Latin scripts in v1). Page numbers are rows in the model (`N.` at row -3), written like any other row. Notes, boneyard and sections are not in the model.

**Output location.** `exports/<name>.pdf` in the workspace (name sanitised, `(2)` suffix on collision, never overwriting without the learner choosing "Save as..."), then Explorer is offered through `reveal`. Atomic write via `fileio.replace_with_retry`. 20 MB cap.

**Tests (`tests/test_pdf.py`, `unittest`)**: structure checks with a small own reader (header, every object present, xref offsets point to `N 0 obj`, 20-byte xref entries, `startxref`, stream `Length`, `/Count` equals pages, `%%EOF`); letter and A4 give the same page count and the same top-anchored baselines; content-stream decompress and check of the text operators and positions for a golden page model (`tests/fixtures/pages/*.json`, **the same files the JS paginator tests produce**, so a drift in the model shape fails both suites); escape cases (parentheses, backslash); cp1252 and unsupported characters; validation rejections (oversized model, bad col, unknown kind); atomic write and name collision. No PDF library is available in tests, so the check "opens in a real reader" is manual: task 32 includes opening the output in Edge and in Acrobat Reader or similar and a print-preview comparison with the page preview.

---

## 8. Persistence

### 8.1 Locations

| What | Where | Format |
|---|---|---|
| Settings | `%APPDATA%\FountScreen\settings.json` | JSON, `schema_version` |
| Progress | `%APPDATA%\FountScreen\progress.json` (+ `.bak`) | JSON, `schema_version` |
| Learner scripts | `<workspace>\scripts\*.fountain` | Fountain text, one script per file |
| Projects | `<workspace>\projects\<Name>\` (section 8.2) | folder |
| PDF exports | `<workspace>\exports\*.pdf` | PDF |
| Deleted files | `<workspace>\.trash\` | moved, not erased |
| WebView profile | `%LOCALAPPDATA%\FountScreen\webview` | managed by WebView2 |
| Logs | `%LOCALAPPDATA%\FountScreen\logs\app.log` (rotating) | text |
| Assistant key | `%LOCALAPPDATA%\FountScreen\ai-key.bin` (DPAPI) | never in settings |
| Workspace default | `<Documents known folder>\FountScreen` (follows OneDrive Known Folder Move; changeable in Settings). The uninstaller never touches it | folder |
| Preview profile | `FountScreen-preview` data folders and `Documents\FountScreen Preview` workspace, own mutex | `--preview` as in M |

### 8.2 Scripts, projects, drafts

```
Documents\FountScreen\
  scripts\            Bus Stop.fountain, My First Scene.fountain      (sandbox, "My Scripts")
  projects\
    The Last Ferry\
      The Last Ferry.fountain             main (current) script
      drafts\  D001 first draft.fountain  D002 after notes.fountain  (snapshots, never edited by the app)
      parts\   01 act one.fountain  02 act two.fountain               (only while split)
      .backup\ 2026-12-18T10-22-31\ ...   (pruned, last 5)
  exports\            The Last Ferry.pdf
  .trash\
```
**No `project.json`.** Files are the truth: a draft's number and label are in its file name, its time is the file mtime, the order of `parts` is the `NN` prefix. Reason: one fewer failure point, the folder stays understandable and editable in Explorer, nothing to migrate. `project_draft(project, label)` copies the main file to the next free `D<NNN> <label>.fountain` (the label is sanitised; default "draft"); it never overwrites. The app suggests setting `Draft date` in the title page (m8-l3) but never edits it silently. Split writes `parts/` after `project_backup` and leaves the main file untouched; if `parts/` already holds files it refuses unless the learner confirms, and then moves the old parts to `.trash` first. Join is ordered for crash safety: `project_backup`, read `parts/` in order, write the main file atomically, then move each part to `.trash`; a crash between the last two steps leaves both the joined main file and the parts, which the project manager detects (parts identical in content to the main file) and offers to clean up with a notice, never silently. `.trash` entries that collide get a timestamp suffix; nothing is purged automatically.

Names: M's sanitizer (`workspace.py sanitize_name`): Windows reserved names, length cap, no separators, no trailing dots or spaces, case-insensitive collision check (NTFS), `.fountain` extension enforced; confinement `is_relative_to(workspace)`, no symlink escape (`_real_root`), refusal of reparse points. Fountain files over 20 MB are refused.

Encoding (as M `fileio.py`): UTF-8 (BOM and newline style preserved), legacy Windows-1252 detected and written back as read; the editor works on LF text; **new files are UTF-8, no BOM, LF**. A file whose line endings are mixed is normalised on save to the dominant style, and the first such save shows a toast. `NEW_SCRIPT` template:
```
Title: Untitled
Author:


INT. LOCATION - DAY

```
Import (`import_dialog`) accepts `.fountain` and `.txt`, copies into `scripts/` (or returns `{name, text}` for the sandbox), never executes anything.

### 8.3 Settings schema (v1)
`schema_version`, `theme` (auto/light/dark), `zoom` (0.8 to 1.5), `editor_width`, `workspace_dir`, `reduced_motion` (auto/on/off), `window {width,height,maximized}`, `ai_model`, and new: `page {zoom 0.6..1.6, show_notes bool, show_scene_numbers 'auto'|'on'|'off', contd_after_action bool}`, `pdf_paper 'letter'|'a4'` (default `letter`; only the default of the export dialog, it never changes the preview or the page count), `tableread {enabled, rate 0.5..2, narrator bool, read_headings bool}`, `editor {font_size 12..20, show_whitespace bool, wrap bool}`. Dropped from M: `cursor_type`, `tempo`, `loop`, `chords_on`, `tap_offset_ms`. Validation per field in `apply()` (M's structure); `workspace_dir` changes only through `choose_workspace`.

### 8.4 Progress schema (v1)
```json
{
  "schema_version": 1,
  "created": "2026-12-18T10:00:00Z", "updated": "...",
  "content_version": "<manifest hash when last written>",
  "personalization": {"genre": "drama", "hero": "Alex"},
  "lessons": {"m2-l4": {"status": "completed_with_help", "updated": "...",
              "steps": {"m2-l4-s1": {"passed": true, "attempts": 2, "helped": false, "at": "..."}}}},
  "checkpoints": {"m2-cp": {"best": 0.83, "passed": true,
              "attempts": [{"at": "...", "score": 0.67, "checks": {"element.type": true}}]}},
  "capstone": {"status": "in_progress", "project": "projects/My Short Film"}
}
```
M's integrity rules carry over unchanged (it is a port of `progress.py`): ids are ASCII and numbered from 1; status derived and recomputed on load; unknown ids kept but ignored; attempts capped at 10; raw learner text never stored (the work is in the files); corrupt file renamed `progress.corrupt-<ts>.json`, `.bak` loaded if valid, else fresh start plus a persistent notice until `progress_dismiss_notice`; a newer schema opens read-only; empty migration hook; safety copy before `reset`.

### 8.5 Integrity
Atomic write (temp + `replace_with_retry`, because indexers, antivirus and OneDrive briefly lock files), debounced 500 ms from the UI and flushed on close; single instance by named mutex so there is one writer. **Atomic and non-destructive for scripts**: lost-update protection (`base` version, section 3.2) catches a file changed outside the app between read and save; `script_save` and `project_save` write a temp file in the same folder and replace; a failed write leaves the old file; "save" never creates a file the learner did not name; deletes go to `.trash`; bulk operations (split, join, renumber, replace-all from an AI result) take a `project_backup` first. `choose_workspace` is refused while a buffer is unsaved, and `progress.capstone.project` is a workspace-relative id re-validated on load (a missing project shows the capstone as "project not found", it never resets progress). Unsaved edits prompt on navigation and on close (the shell's `unsaved.js` flag, `set_unsaved`); the sandbox keeps an **autosave draft** in `local_dir\autosave\` (not in the workspace) restored after a crash with a notice. Drafts of long `WRITE` steps are kept in session memory per step and flagged unsaved (M task 42 lesson: long drafts were lost silently on leaving).

---

## 9. UX

### 9.1 Layout
Two panes, resizable splitter (as M):
- **Lesson pane** (about 35%): breadcrumb, current key point, the step prompt, hints, Check, Show solution, feedback. Previous steps collapse above.
- **Workbench pane** (about 65%): editor on the left and the **page preview** on the right (each about half; the editor gets more room when the preview is hidden), a **stats bar** under both (`4.6 pages, about 5 min (estimate)`, scenes, characters, problems count, a Table read button) and, under the editor, the **problems panel** (errors and warnings; info on a toggle; click jumps to the line; the same codes the checks use). The page preview and editor are linked both ways (click a page row to put the caret on its source line; moving the caret highlights its element on the page).
- Navigator drawer (toggle in the workbench header): **Title page** (always listed when present, with a chip; see the hazard in 5.1), **Scenes** (number, heading, page), **Characters** (cue count, line count, a warning on variants), **Outline** (section tree with synopses). Click jumps in editor and page.
- Narrow windows (under 900 px): stacked layout with Edit | Page tabs; minimum 640 x 420 (as M).
- Top bar: course menu (progress map), Sandbox, My Scripts (library), Projects, Prompt Workshop, Cheat sheet, Settings.

### 9.2 Page preview (`page/render.js`, `components/page-view.js`)
Renders `PageModel` as sheets: each page a `section` with `aria-label="Page N"`; each element a block, each row a block-level `span` with `white-space: pre`, Courier Prime at a scale from CSS custom properties (zoom 0.6 to 1.6, "fit width" default); rows are positioned by **classes** (`col-0` to `col-84`, all 85 generated in `page.css`; right-aligned rows are converted to a left column in `render.js`) not inline styles; bold/italic/underline by classes on run spans. Page edges, shadow, page number; the **title page is always sheet 0** with a "Title page" label (hazard mitigation). Dual dialogue as two columns, notes optional (boxed, labelled "Note"), "(MORE)" and "(CONT'D)" shown muted so learners see they are added by the page. **Owner decision 2026-12-18: in the dark theme the page stays white paper with black ink**; only the app chrome (panes, editor, panels) goes dark, and there is no dark-paper setting. The paper/ink colours are fixed tokens that do not change with the theme; highlight colours for the read-along, caret line and problem markers are defined **for the white paper in both themes** and contrast-tested on it (9.7). Printing is not supported (PDF is).

### 9.3 Editor (`editor/editor.js`)
Textarea editor with a line gutter (port of M, 435 lines): Tab inserts spaces via `execCommand` to keep undo (Esc then Tab, or Ctrl+M, moves focus: WCAG 2.1.2); locked lines; **problem markers** from parser, format checks and cleanup; a visible marker for lines that hold only spaces (the two-space line, content plan A2) and an optional "show whitespace" mode; **title-page block marker** in the gutter; word-wrap on by default; auto-indentation off (Fountain is whitespace-sensitive; no smart typography: quotes and dashes stay as typed, content plan K); shortcuts: Ctrl+Enter check, Ctrl+S save, Ctrl+B / Ctrl+I / Ctrl+U wrap selection in `**`, `*`, `_` (only if it does not break a marker), Ctrl+/ toggles `[[note]]` on the selected lines, Ctrl+Shift+Enter inserts `===`. No syntax colouring in a textarea in v1; instead the **page preview is the colour**, and the problems panel is the feedback. Parse+model+paginate run on a 120 ms debounce and **synchronously on step Check and Save**. Each run carries a generation number and a result older than the newest generation is dropped, so a slow render never overwrites a newer one or a check never grades text the learner has already changed; a step Check grades the text of the moment it was pressed (captured by value).

### 9.4 Lessons and exercises
Interleaved key point then step; every step has Run, Reset, Hint, Check, Show solution (after 3 failed checks or on request), Skip with help; no timers; no streaks. Widgets share `mount(el, spec, ctx) -> {getAnswer, reset, destroy}`. `fix` shows the defective text with problem markers hidden until Check (learners find defects themselves) and a hint ladder naming first the line, then the code message; `tag` is a per-line native `<select>` list (keyboard and screen-reader friendly, no drag); `board` is cards plus lane buttons (select a card, press a lane; drag as an extra); `order` and `match` as M with keyboard modes; `convert` and `tighten` show the counts live (words, lines, paragraph rows) next to the editor; `read` shows the read-along text first and the Play control as an addition; `project` hosts `project-manager.js` in a compact mode over an in-memory project.
Home screen, progress map, outcome summary ("can do" list O1 to O7 with the exercises that proved each) as M, ported.

### 9.5 Tools
- **Sandbox** (`tools/sandbox.js`): free editor + page + stats + Table read; New, Open from My Scripts, Save, Save as, Import, Export (`export_dialog`), cheat sheet panel, a template picker (blank, scene, short film skeleton). Autosave draft (8.5).
- **My Scripts / Script library** (`tools/script-library.js`): list scripts and projects with title (from the title page), pages, modified time; New, Open, Rename, Duplicate, Delete (to trash), Import, Reveal in Explorer, Convert to project.
- **Project manager** (`tools/project-manager.js`, `#/project/<name>`): title-page form (keys with the exact spellings; writes through `title-page.js`), drafts (Save draft with a label, list, compare any two with the diff view), parts (Split by sections or by scenes, preview, then write after `project_backup`; Join), scene numbers (Add, Renumber, Remove), format problems for the whole project, **Export PDF** (paper letter/A4 with `pdf_paper` as default, include title page, include scene numbers; the JS recomputes the `PageModel` with those options and sends it; shows the page count and the `PDF_UNSUPPORTED_CHARS` warning; result `reveal`). The pure operations are `fountain/project.js`; the same functions grade `PROJECT`.
- **Prompt workshop** (`tools/prompt-workshop.js`, port of M's 405 lines): prompt editor with the live nine-item checklist, **Send to Claude** as the main action, paste box, fence stripping (`cleanup.js`), repair routing to a `fix`-style editor, "apply a provided AI reply" with the compare summary and accept/reject (m9-l4; uses `compare.js` and `components/diff.js`).
- **Cheat sheet**: per-module sheets compiled from `data/cheatsheets/m01..m09.md`, reflowing (M's session 8 reflow fix is part of the port).
- **Settings**: theme, zoom, page options (zoom, notes, scene numbers, CONT'D after action), default PDF paper (Letter or A4), table read, editor, workspace folder, Claude key, reset progress.

### 9.6 Claude assistant (task 41; port of M's task 46)
As M, Fountain only. The system prompt (in `ai.py`) asks for: a script in Fountain 1.1 only, no code fences and no commentary, original characters and scenes, no reproduction of produced scripts or quoted passages. Rules, unchanged from M: it is a feature with **no toggle** (works when a key is configured; without a key prompt inputs show a notice pointing to Settings); a one-time consent notice before the first send; nothing without a click on "Send to Claude", nothing at startup or in the background; it sends only the prompt, plus in `repair` and `followup` modes the script text the learner chose (the whole script or the selected scene, capped at 60,000 characters, the cap shown); an entered key is encrypted with **DPAPI** for the current Windows user in `local_dir`, never in `settings.json`, never sent to JS, never logged, never in error text; credential lookup order as M (SDK environment/profile, or the stored key); one `messages.create` per click, one call at a time (cancel and resend cannot run two billed calls, M task 46 review), refusals and `stop_reason` handled, SDK errors mapped to fixed path-free messages. Model id and effort are constants in `ai.py` (M uses `claude-opus-5-5` with explicit effort); task 41 re-confirms the id at implementation time. **The answer is untrusted text** and goes through the same strip, validate (`parseFountain` + checks) and repair flow as a pasted answer. **Async rules:** each Send gets a request id; an answer whose id is not the newest, or whose step or route is no longer mounted, is discarded; an answer never replaces editor text by itself (replace-all always goes through the compare view with accept/reject, and warns if the text changed since Send); a Send while one is running is refused. **The prompt checklist is coaching only** (owner 2026-12-18): the score and hints never block a step or a checkpoint; the learner's `[[PROMPT: ...]]` and `[[CHANGED: ...]]` notes (capstone criterion 6) are written by the learner, never by the app.

### 9.7 Accessibility (WCAG 2.1 AA target)
Everything keyboard-operable with visible focus; all drag widgets have a keyboard mode and buttons; landmarks and labels; feedback and read-aloud state through an `aria-live="polite"` `announce()` region; the page preview is semantic DOM (sections per page, blocks per element, rows as text) and the editor text is always the accessible equivalent; the table read always has the text alternative and never gates; contrast tokens at least 4.5:1 text and 3:1 UI in both themes (the `tools/a11y-contrast.mjs` check is ported and extended to the paper/ink pair and the problem-marker colours); never colour alone for pass/fail or problems (icons and text); `prefers-reduced-motion` respected (no animated scroll, no highlight animation); UI zoom plus page zoom; minimum target 32 px; the "show whitespace" and two-space-line marker help low-vision learners. A manual NVDA pass on one lesson of each widget family is part of the release checklist.

### 9.8 Themes and tone
CSS custom properties on `:root` (`tokens.css`, `theme: auto|light|dark`), background colour passed to pywebview at window creation (no flash); M's design tokens (incl. the contrast-tested palette and the lessons of M's session 8 design pass: one primary action per view, a test that counts them, no pale dark-theme accent) are the starting point. Concise microcopy, one idea per screen, strings in `strings/en.json`.

---

## 10. Security and privacy

Inherits M's server hardening (port of `server.py`), tightened where this app allows it:

| Control | Detail |
|---|---|
| Bind, token, Host check, methods, traversal | as M: `127.0.0.1` on an ephemeral port; random per-process token as the first path segment; Host header check (`127.0.0.1:<port>`, `localhost:<port>`); GET/HEAD only (test that others get 501); resolved path must be inside `assets_dir`; no soundbank route |
| Headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `Cross-Origin-Resource-Policy: same-origin` |
| **CSP (strict; differs from M)** | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`. M needs `'unsafe-inline'` for styles only because abcjs injects `<style>` and `style=` attributes; this app has no such library. **Rule for own code:** no `style=` attributes in markup, no `setAttribute('style', ...)`, no inline `<style>`; layout uses classes and CSSOM (`el.style.setProperty(...)` is permitted by CSP) and custom properties. A static test greps shipped JS/HTML for `setAttribute('style'`, `style="` and `cssText`, and the smoke script (`tools/smoke-cdp.mjs`, port) fails on any CSP violation in the console. If a later feature needs inline styles, the exception is decided then. **Feasibility, checked in review 02a:** (1) CSSOM writes (`el.style.setProperty`, `el.style.width = ...`, `CSS.highlights`, `adoptedStyleSheets`) are allowed under `style-src 'self'`; only `style=` attributes, `setAttribute('style')` and `<style>` text are blocked. (2) Dynamic highlighting (read-along word, caret line, problem markers) uses classes, `data-*` attributes and the CSS Custom Highlight API, no inline style. (3) Row positioning is the fixed set of classes `col-0`..`col-84` in `page.css`; zoom is one custom property on the page root. (4) The one known generator of inline styles in the toolchain, markdown-it table alignment, is forbidden at build time (4.4). (5) The real unknown is **pywebview's own injected code** (the bridge bootstrap runs through `ExecuteScript`/`AddScriptToExecuteOnDocumentCreated`, which CSP does not apply to, but this is not verified): task 1 loads the strict CSP in a real pywebview window, listens for `securitypolicyviolation` and reports through `log_client_error`; the headless-Edge smoke test alone cannot prove it. **Result (task 1, 2026-12-18, pywebview 6.2.1, WebView2 Edg/159):** the bridge, CSSOM writes, `CSS.highlights`, `adoptedStyleSheets` and a local font all work under the policy. The only violation is pywebview's default `text_select=False`, which injects a `<style>` with `user-select: none` (`webview/js/customize.js`). **Owner decision (2026-12-18): keep the policy unchanged.** The window is created with `text_select=True`, which gives zero violations, and `app.css` sets `user-select: none` on UI chrome only. Never call pywebview's `load_css` (it injects a `<style>` too). Task 54 repeats the check on the frozen exe |
| Navigation | the window shows only the app origin; Markdown links limited to internal `#/` routes (lint); no `target=_blank`; the `NavigationStarting` guard cancels other URLs so `window.pywebview.api` never reaches a foreign page |
| No remote calls | no CDN, fonts, analytics, update check. Static CI test greps built assets and content for `http://`/`https://` outside an allowlist. The only outbound connection **made by the app** is task 41's Claude call from Python on a Send click; `connect-src 'self'` stays. Honest limit: the WebView2 runtime is Microsoft's and may contact Microsoft services by itself (component updates, SmartScreen); the app cannot promise anything about that traffic, and the README says "the app sends nothing" rather than "the machine sends nothing" |
| Bridge | validates types and ranges, accepts workspace-relative ids not paths, sanitises names, 20 MB cap on reads, atomic writes, structured errors, only the `Api` class exposed (private members underscore-prefixed). `export_pdf` validates the page model strictly (7) and writes only inside the workspace unless the learner picked a path in a native dialog |
| Content safety | learner and AI text is data: the page, editor, problems and read-along are built with `textContent`/text nodes and classes; `innerHTML` is never used with learner text (a static test scans for `innerHTML` use outside the compiled-lesson renderer); compiled Markdown HTML is built at build time from trusted repo content with raw HTML disabled; fixtures and AI samples are text |
| Speech | `speechSynthesis` only with `localService` voices (6); no audio file, no network |
| Assistant | rules of 9.6: no toggle, consent notice, click-only, key in DPAPI, answer untrusted |
| Dependency hygiene | `uv.lock` and `package-lock.json` committed; CI `uv lock --check`, `npm audit` (dev tooling); the dev-only `fountain-js` is never bundled |

**Privacy.** Progress, scripts and settings stay local. Logs contain error codes and counts, no script text (`log_client_error` truncates and the JS reporter never includes problem or script text). The crash-recovery autosave in `local_dir\autosave\` is script text stored locally and is deleted on save and on discard. The table read speaks locally; nothing leaves the machine. The only data that can leave is what the learner sends to Claude with the Send button; the consent text says exactly what (the prompt and, only when chosen, the script text) and to whom (Anthropic's API, with the learner's own key). No telemetry, no crash upload. The workspace folder is in Documents so the learner can see, back up and delete everything; the uninstaller leaves it and the `%APPDATA%` data alone.

---

## 11. Testing, CI, packaging, versioning

### 11.1 Test layers

| Layer | Tool | What |
|---|---|---|
| Python unit | `unittest` | ports of M's `test_fileio`, `test_server`, `test_settings`, `test_paths`, `test_progress`, `test_workspace`, `test_api`, `test_app_pure`, `test_ai`, `test_packaging`, `test_smoke` (names adapted; no soundbank test); new `test_pdf`, `test_workspace_projects` (drafts numbering, parts ordering, `.backup` pruning that spares the just-made backup, name sanitiser, confinement, case-insensitive collisions, trash with name collisions, **destructive-path probes**: a replace that fails mid-save leaves the old file, `..` and reserved-name ids, symlink and reparse-point refusal, `base` conflict on save, join crash between write and trash, split over existing parts, `project_rename` rollback, 20 MB cap) |
| JS unit (pure) | `npm test` | **parser** (spike's 62 cases ported + one per spec rule + CRLF twins + fuzz), model, paginator (golden + invariants), each check, rubric, feedback, `cleanup`, `project` operations (round-trip: split then join compares equal; byte-for-byte untouched text), `compare`, `prompt-score`, `progress-rules`, `reader`/`turns`/`voices` with a **fake `speechSynthesis`**, editor model, widget models, `i18n` key coverage (M's test), router, bridge-mock, `api-methods.json` |
| Fixtures | `tests/js/fixtures/fountain/` | per-rule Fountain fixtures (own), ported `nyousefi/Fountain` fixtures (9 small files, attribution header, expected types in JSON), edge fixtures from the spike README (all-caps action, `INT` without dot, nested boneyard, title-page lookalike `Note: x`), **each fixture in an LF, a CRLF and a BOM+LF twin** generated by the test helper `fixtures.js` (autocrlf on Windows makes fixtures CRLF at checkout, which silently changes blank-line rules: helpers always normalise first, and a dedicated test asserts CRLF and LF results are identical); two-space lines are written with an explicit `\u0020\u0020` escape in test sources, not literal trailing spaces |
| Differential (dev only) | `tests/js/differential.test.js` | compares element-type sequences with `fountain-js` on the shared small corpus; known differences (the four from the spike: heading with text below, `CUT TO:  `, boneyard with blank lines, nested boneyard) are listed with the spec reference and asserted as such; skipped if the dev dependency is absent |
| Content tests | `node tools/content-lint.mjs` + `node --test tests/js/content*.test.js` | lint passes; every solving exercise's solution passes and start fails; the snapshot of lesson/step ids is stable (M's `manifest-snapshot.json`); AI samples classify as declared; the starter capstone passes nothing it should not |
| Golden pages | `tests/fixtures/pages/*.json` | the paginator's golden `PageModel`s consumed by both the JS paginator test and `tests/test_pdf.py` |
| Reader | fake synth | see 6. Async-race tests also cover: a stale parse generation, a stale AI answer (request id), a Check pressed while a debounced render is pending, leaving a READ step mid-speech |
| UI smoke | `?mock=1` and `tools/smoke-cdp.mjs` (headless Edge, as M): page loads, a lesson renders, a step passes, the page preview shows, no console errors, no CSP violation | plus a manual checklist `tools/smoke.md` and one run on the frozen exe before a release |
| Accessibility | `tools/a11y-contrast.mjs` (port), `a11y-static.test.js` (port), manual NVDA pass | 9.7 |
| Performance guard | one loose test | 120-page generated script parse+paginate under a generous bound |

### 11.2 CI (`.github/workflows/ci.yml`, port of M's)
Push and pull request to `main`, one job on `windows-latest`: `astral-sh/setup-uv`, `uv sync --frozen`, `uv lock --check`, `uv run python -m unittest discover -s tests -v`; `actions/setup-node` 24 with npm cache, `npm ci`, `npm test`, `npm run content:lint`, `npm run content:build`, upload `content-lint-report.json`. Nothing needs audio, WebView2, fonts or network beyond package installs. Not in PR CI: PyInstaller and the installer (local via `build.ps1`; optional manual `release.yml` after v1).

### 11.3 Packaging
Port of M (`build.ps1` 70 lines, `installer/MusicABC.spec` 77, `MusicABC.iss` 85, `launcher.py` 8, `version_info.txt` 26): `uv sync --frozen`; `npm ci && npm run content:build`; PyInstaller one-folder windowed, datas = `assets` (incl. compiled content and the Courier Prime and UI fonts) under `fountscreen/assets`, `collect_data_files("webview")`, hidden imports `clr`, `webview.platforms.edgechromium`, `webview.platforms.winforms` (and `anthropic` collected as in M); Inno Setup per-machine install, WebView2 check, Start menu shortcut, new `AppId` GUID, version injected `/DAppVersion`, output `FountScreen-Setup-<version>.exe`, **no file association**, uninstall leaves workspace and `%APPDATA%` data. **Dropped**: `make_soundbank.py`, sound-bank step and probe file, GeneralUser GS licence file, Python 3.12 side environment, `MUSICABC_SOUNDBANK`. `THIRD-PARTY-NOTICES.md` lists Courier Prime (OFL), Plus Jakarta Sans (OFL), pywebview (BSD-3), the Anthropic SDK (MIT), PyInstaller note, Inno Setup, the nyousefi/Fountain fixtures (MIT, dev/test only) and `fountain-js` (MIT, dev-only). `tools/smoke-installer.ps1` is ported. No auto-update; About shows version and content version.

### 11.4 Versioning
SemVer in `pyproject.toml`; `__version__` from package metadata with a source fallback; Conventional Commits. `contentVersion` hash in the manifest; stable step ids enforced by the snapshot test. **The parser and paginator carry `ENGINE_VERSION` constants** recorded in `content-lint-report.json` so a rule change that moves a content check shows up as a diff. Schemas: `schema_version` integers for settings and progress.

### 11.5 Process
As `PLAN.md` section 9 and M's section 10.5, including its lessons: one task = one branch = one PR, Conventional Commits, an implementer agent and a fresh reviewer agent per task (adversarial, destructive-path and async-race probes asked for explicitly), manual sibling worktrees for parallel chains (the Agent `isolation: "worktree"` failed in M on the `c:` vs `C:` drive case), a dev course and an `en.json` namespace per parallel widget task, one CSS block per task at the end of `app.css`, PR body written to a file and `gh pr create` as the last command of its call, agents kill only the processes they started, fixtures normalised for CRLF. **Commit attribution (owner decision 8)**: no `Co-Authored-By: Claude` trailers and no "Generated with Claude Code" lines in commits or PR bodies, even when a harness reminder asks for them; the local `block-coauthor` hook that enforces it in M must be active here (its location is not in M's repo; task 1 confirms it) and `04-implementation-handoff.md` states the rule. Owner checks always use `uv run fountscreen --preview` with numbered steps.

---

## 12. Repository layout

```
screenplay-tuts/
  PLAN.md  README.md  LICENSE  THIRD-PARTY-NOTICES.md  .editorconfig  .nvmrc  .python-version  .gitattributes   (.gitattributes: `content/** text eol=lf`, `tests/js/fixtures/** text eol=lf`, `*.fountain text eol=lf`, fonts `-text`)
  pyproject.toml  uv.lock  package.json  package-lock.json  build.ps1
  .github/workflows/ci.yml
  docs/plan/                      01, 01a, this file, 02a, 03 ... 05
  content/                        authored lessons (section 4.2)
  src/fountscreen/
    __init__.py  __main__.py  app.py  appcore.py  api.py  server.py  fileio.py  paths.py
    settings.py  progress.py  workspace.py  pdf.py  ai.py
    assets/
      index.html  app.css  tokens.css  page.css  icon.ico  icon.svg
      fonts/ (CourierPrime-*.woff2, PlusJakartaSans-VariableFont_wght.woff2, OFL.txt x2)
      strings/en.json
      js/
        bridge.js  bridge-mock.js
        core/        fountain/  page/  checks/  tableread/  validators/  editor/
        components/  lesson/  exercises/ (types/*)  shell/  tools/
      content/                    GENERATED (git-ignored)
  tests/
    test_*.py   fixtures/pages/*.json
    js/ (helpers/fixtures.js, fake-speech.js, parser*.test.js, model.test.js, paginate*.test.js,
         checks*.test.js, project.test.js, compare.test.js, cleanup.test.js, reader.test.js, ...,
         fixtures/fountain/, fixtures/api-methods.json, fixtures/manifest-snapshot.json)
  tools/  content-build.mjs  content-lint.mjs  lib/  smoke-cdp.mjs  a11y-contrast.mjs  smoke.md  smoke-installer.ps1  make_icon.py
  installer/  FountScreen.spec  FountScreen.iss  launcher.py  version_info.txt
  spikes/                         NOT committed (owner: do not commit the spikes); kept local
  .reference_material/            git-ignored; untrusted data
```
`.gitignore`: `src/fountscreen/assets/content/`, `node_modules/`, `spikes/`, `.reference_material/`, `content-lint-report.json`, build and dist, M's entries.

---

## 13. Risks, mitigations

| # | Risk | Mitigation |
|---|---|---|
| R1 | Fountain edge cases: all-caps action read as a cue, `INT` without a dot, nested boneyard, title-page continuation, **a first line `Note: x` read as a title page** | own located parser, a test per spec rule, ported reference fixtures, CRLF twins, differential test, fuzz; title page always shown in the preview, `TITLE_PAGE_SUSPECT`, navigator chip |
| R2 | Pagination differs from Final Draft and others | called an estimate everywhere; numbers in `layout.js`, in-app "About the page" help, golden and invariant tests; the PDF and the screen share one `PageModel` |
| R3 | Offline voices missing, few, or sounding alike | spike done: local voices work; voices filtered by `localService` and `en`; combos of voice, rate and pitch; text alternative for every `READ`; reader state `unavailable`; setting to turn the feature off; manual listening check (pitch unconfirmed) |
| R4 | Stale speech events after cancel advance the reader | run token; `interrupted` is a normal stop; fake-synth race tests |
| R5 | The stdlib PDF writer costs more than planned, or output differs by reader | small, validated model; structure tests; manual open in two readers; fallback Screenplain (licence to check) only if over about 400 lines |
| R6 | Craft feedback feels like taste grading | only objective checks gate; `craft.*` only with `coaching: true` (enforced by `spec.js`); lookalike heuristics are `info` unless a step names them |
| R7 | Lookalike heuristics (`CUE_LOWERCASE`, `HEAD_NOT_RECOGNIZED`, `CAPS_ACTION_AS_CUE`, `DIALOGUE_SPLIT`) give false positives or negatives | defined narrowly with tests of both directions; severity `info` in the panel; used as gates only on content-authored defects; word lists in data, tunable without code |
| R8 | Whitespace-sensitive rules broken by tooling (autocrlf, editors trimming two-space lines, YAML block scalars) | LF normalisation in every reader, CRLF twin tests, `\u0020\u0020` escapes in test sources, `.editorconfig`, lint fails trimmed content, visible marker in the editor |
| R9 | Strict CSP (`style-src 'self'`) breaks something unforeseen | own code only; CSSOM and classes; smoke test fails on CSP violations; exception decided case by case |
| R10 | Content volume (43 lessons, many fixtures) is the critical path | lint and spec first, vertical slice (module 1) before bulk; a dev course per widget task |
| R11 | Pagination invariants have gaps for odd scripts (very long dialogue, tiny widths, dual taller than a page) | invariant tests over generated scripts; defined fallbacks (rule 6, forced split) |
| R12 | Windows file locking, OneDrive Documents, antivirus | M's retry replace, known-folder lookup, confinement, backup before bulk ops |
| R13 | Claude assistant privacy and cost | as M: no toggle, consent, click only, one call at a time, DPAPI, untrusted output |
| R14 | Wide characters and non-Latin text mis-measured (1 cell each) and PDF unsupported chars | documented limits; `PDF_UNSUPPORTED_CHARS` warning; English-only course |
| R15 | Python 3.14 + pywebview + PyInstaller drift | pinned by `uv.lock`, same toolchain as M, smoke the frozen exe |
| R16 | Lost update: a file edited in Explorer or another Fountain tool while open in the app | `base` version on save, conflict dialog (Reload, Save as copy, Overwrite) |
| R17 | Stale async results (parse, AI answer, speech events) applied to a newer state | generation numbers, request ids, run token; tests in 11.1 |
| R18 | Strict CSP blocked by something outside our code (pywebview injection, markdown-it table styles) | build-time ban on table alignment; task 1 real-window CSP check (10) |

**Decisions made (not open):** desktop pywebview; vanilla ES modules; compiled Markdown content; `node:test` + `unittest`; own parser, paginator and PDF writer; workspace in Documents; Apache-2.0; Courier Prime (screen) and base-14 Courier (PDF); US-Letter grid (54 body rows) with an A4 PDF-only option; the page stays white in the dark theme; prompt checklist coaching only; table read in v1 with local voices only; no file association, no placement test; strict CSP; Claude assistant required, learner's key; no attribution lines.

---

## 14. Reuse map from M (exact paths)

Paths are relative to `C:\Users\geocarlos\workspace\music-abc`; "port" = copy and rename (`music_abc` to `fountscreen`, `MusicABC` to `FountScreen`, `Music ABC` to `FountScreen`, `abc`/`tune`/`book` to `fountain`/`script`/`project`), "adapt" = port with the listed functional changes, "new" = written fresh, "drop" = not carried.

### 14.1 Python (`src/music_abc/`)

| M file (lines) | Action | Changes |
|---|---|---|
| `__init__.py` (27), `__main__.py` | port | names |
| `app.py` (240) | adapt | `AbcApp` to `FountScreenApp`; drop soundbank use; keep window state, close prompt, mutex, dialogs, navigation guard; add the `.fountain`/`.txt` filter and the `.pdf` save filter |
| `appcore.py` (191) | port | mutex names `Local\FountScreen...`, parser `prog="fountscreen"` |
| `api.py` (369) | adapt | method set of 3.2: `tune_*`/`book_*` to `script_*`/`project_*`, new `project_draft`, `project_backup`, `export_pdf`; drop `offline_sound` and `book_append`; keep `_safe`, `_str`, `_id_in`, `set_unsaved`, `ai_*`, `log_client_error`, `_close` |
| `server.py` (171) | adapt | drop `sf/` route and soundbank; CSP strict (10); keep token, Host check, traversal guard, headers |
| `fileio.py` (100) | port | `ScriptDocument`; `NEW_SCRIPT`; keep `replace_with_retry`, encodings, BOM, newline logic |
| `paths.py` (128) | adapt | names, `workspace_dir` known folder, preview names; drop `soundbank_dir`, `_is_local_path` use for it |
| `settings.py` (157) | adapt | fields of 8.3; keep `apply`, `ui_dict`, atomic save, `schema_version`, `AI_MODEL` pattern |
| `progress.py` (529) | adapt | drop `record_ear`, `instrument`; `style` to `genre` (+ `hero`); `set_capstone` takes a project id; regexes for ids (lessons `m<N>-l<M>`, steps, checkpoints) unchanged |
| `workspace.py` (375) | adapt | folders `scripts/` and `projects/`, drafts/parts/exports/backup functions; keep sanitizer, confinement, trash, `book_backup` logic as `project_backup` (with the "never prune the one just made" fix); drop `_number_tunes`, `book_append` |
| `ai.py` (318) | adapt | system prompt (Fountain only); constants; keep DPAPI, classification, one-call rule, lazy import |
| `soundbank.py` (176), `assets/instruments.json` | **drop** | |
| (none) | new `pdf.py` | section 7 |

### 14.2 Frontend (`src/music_abc/assets/`)

| M file (lines) | Action | Changes |
|---|---|---|
| `index.html` (47), `app.css` (613), `tokens.css` (101), `icon.*`, `fonts/*` | adapt | shell markup, token palette kept; add `page.css` and Courier Prime; no inline styles |
| `js/bridge.js` (44) | port | |
| `js/bridge-mock.js` (552) | adapt | new method set, in-memory workspace for scripts/projects, fake PDF export result, mirrors `progress.py`, `workspace.py`, `Settings.apply` |
| `js/core/util.js` (217), `dom.js` (41), `store.js` (42), `i18n.js` (76), `motion.js` (31) | port | |
| `js/core/abc-engine.js`, `abcjs-loader.js`, `instruments.js` | **drop** | |
| `js/editor/editor.js` (435), `editor-model.js` (336) | adapt | prescan markers become problem markers; whitespace-only-line marker; title-page marker; no ABC warning parsing; locked lines kept |
| `js/notation/*`, `js/player/*` (`notation.js`, `notation-model.js`, `player.js`, `player-options.js`, `audio-manager.js`, `metronome.js`, `snippet.js`) | **drop; replace** by `page/*` and `tableread/*` (new). Only the idea of "one playback at a time" survives as `reader.js`'s run token |
| `js/components/workbench.js` (453), `workbench-model.js` (124) | adapt | editor + page + stats + problems + navigator instead of editor + notation + player bar; keep the root-scoped shortcuts, `ctrlEnterPlays:false` rule (lesson workbenches must not swallow the shell's Ctrl+Enter), per-step unsaved handling |
| `js/components/example-block.js` (108) | adapt | raw text + page instead of notation + play |
| `js/components/diff.js` (59), `dnd.js` (186), `dialog.js` (62), `toast.js` (41), `ai-send.js` (116), `prompt-parts.js` (42) | port | `diff.js` renders `compare.js` hunks |
| `js/components/piano.js`, `staff-input.js`, `tap-pad.js`, `tap-calibration.js` | **drop** | |
| `js/exercises/engine.js` (141), `feedback-panel.js` (60) | port | |
| `js/exercises/save-to-book.js` (26), `capstone-book.js` (66) | adapt | `save-to-script.js`, `capstone-project.js` |
| `js/exercises/types/{qc (141), match (174), order (81), fill (92), fix (24), live (54), write (72), prompt (265)}.js`, `edit-common.js`, `edit-types.js`, `builtin.js`, `index.js`, `mock.js` | adapt | `abc` to `fountain`; graders call `checks/`; `fix` hides markers until Check; registration one line per type |
| `js/exercises/types/book.js` (166) | adapt | becomes `project.js` over `fountain/project.js` |
| `js/exercises/types/{listen, ear, rhythm, staff, build, build-model}.js` | **drop** | replaced by new `tag.js`, `read.js`, `convert.js`, `tighten.js`, `board.js` |
| `js/lesson/*` (`loader` 58, `lesson-view` 239, `lesson-model` 106, `step-runner` 272, `sessions` 15) | port | `example` blocks render raw text + page; step tokens `{{genre}}`, `{{hero}}` |
| `js/shell/*` (`app` 390, `nav` 61, `router` 101, `home` 106, `home-model` 327, `progress-map` 98, `progress-client` 222, `progress-notice` 33, `settings` 196, `shortcuts-help`, `shortcuts-model`, `unsaved` 36, `confirm` 15, `views` 119) | port | route table; settings panel fields (8.3); drop audio and tune pieces; `--preview` banner kept |
| `js/tools/prompt-workshop.js` (405) + `-model.js` (118), `ai-client.js` (73), `cheatsheet.js` (124) + `-model.js` (39) | port | Fountain flow; compare/accept/reject |
| `js/tools/sandbox.js` (270) + `-model.js` (138) | adapt | scripts instead of tunes; page + read controls |
| `js/tools/tunebook-manager.js` (297), `tunebook-panel.js` (414), `tunebook-model.js` (269) | adapt | become `project-manager.js` (drafts, parts, scene numbers, title page, export) and `script-library.js`; the "preview then write after backup" and "case-insensitive collision" logic carries over |
| `js/validators/rubric.js` (150), `feedback.js` (235), `messages.js` (41), `progress-rules.js` (315), `prompt-score.js` (378), `spec.js` (762), `grade-choice.js` (207), `grade-edit.js` (332), `index.js` (85) | port / adapt | rubric, feedback, messages, progress-rules, grade-choice: port; `spec.js` per 4.5; `grade-edit.js` uses the new registry; `prompt-score.js` keeps rules, swaps ABC output checks for `cleanup.js` + `checks/`, and **drops any gating use of the score** (coaching only, owner 2026-12-18); the M tests that assert a gate are rewritten |
| `js/validators/checks/index.js` (199), `checks/util.js` (264), `checks/parse.js` (91), `checks/structure.js` (217) | adapt | registry mechanism, `requiresMusic` -> `requires`, arg validation; new check bodies under `js/checks/` |
| `js/validators/{prescan (464), model (730), compare (188), fraction (134), build (398), staff (518), ear (531), rhythm (282), book (417), grade-book (55)}.js`, `checks/{bars, harmony, header, notes, lyrics, constructs, playback, book}.js` | **drop** | replaced by `fountain/*` and `checks/*`; `book.js` ideas (byte-preserving split/join, EOL preservation, "dropped stray comment blocks" lesson) go into `fountain/project.js` |
| `strings/en.json` | adapt | keep structure (flat dotted validator keys + nested shell keys); new keys per format code and check |

### 14.3 Tests, tools, build, CI

| M file | Action | Changes |
|---|---|---|
| `tests/test_{fileio, server, settings, paths, progress, workspace, api, app_pure, ai, packaging, smoke}.py` | port / adapt | names; workspace and api tests for the new methods; server CSP expectation strict; **drop** `test_soundbank.py` |
| `tests/js/{i18n, router, bridge-mock, bridge-mock-rules, progress-rules, progress-client, rubric, feedback, engine, lesson-runtime, home-*, shell-assets, a11y-static, contrast, content-compiler, content, prompt-*, ai-client, editor-pure, diff, sandbox-model}.test.js` | port / adapt | fixtures and names |
| `tests/js/{abc*, abcjs, model, prescan, compare, fraction, build*, staff, ear, rhythm, player*, notation-pure, checks-*, grade-*, book*, capstone, content-m*.test.js}` | **drop / rewrite** | replaced by the Fountain suites of 11.1; M's `content-mNN.test.js` pattern is kept as `content-mNN.test.js` per module |
| `tools/content-build.mjs` (48), `tools/content-lint.mjs` (66), `tools/lib/compile.mjs` (652), `tools/lib/lint.mjs` (359), `tools/lib/run-lint.mjs` (61) | port / adapt | ` ```fountain ` fences, `fountain:` fields, the lint table of 4.6; whitespace-preserving fences |
| `tools/lib/load-abcjs.mjs`, `tools/make_soundbank.py` | **drop** | |
| `tools/smoke-cdp.mjs` (87), `tools/a11y-contrast.mjs` (117), `tools/smoke-installer.ps1`, `tools/make_icon.py`, `tools/smoke.md` | port | add CSP-violation fail and paper/ink contrast |
| `build.ps1` (70), `installer/MusicABC.spec` (77), `.iss` (85), `launcher.py` (8), `version_info.txt` (26) | adapt | 11.3; drop the soundbank steps and the GeneralUser licence file |
| `.github/workflows/ci.yml`, `.gitignore`, `.nvmrc`, `.python-version`, `pyproject.toml`, `package.json` | port | name, version, scripts `test`, `content:lint`, `content:build`, `smoke:installer`; `devDependencies`: `js-yaml`, `markdown-it`, `fountain-js` (dev-only differential) |
| `.gitattributes` (2 lines in M: vendor `-text`) | adapt | replace the vendor rule with the eol rules of section 12 |
| `.editorconfig` | **new** (M has none) | `trim_trailing_whitespace = false` for `content/**` and `tests/js/fixtures/**` |
| `README.md`, `THIRD-PARTY-NOTICES.md`, `LICENSE` (Apache-2.0) | adapt | content per 11.3, full MIT text of nyousefi/Fountain |

### 14.4 Divergences and assumptions to reconcile with the content plan

1. **Placement test.** Content plan section 5 offers an optional 5-question placement test. This plan excludes it from v1 (as M did: it needs a content file, a flow, a progress field and a home entry for little value). Content plan to drop the sentence, or the owner to ask for it.
2. **Field names.** Content plan 6 says `check:` names validators on an exercise. This plan keeps M's structure: `defects[].check` for `fix`, `goal.checks` for `live`, `rubric[].check` for `write`/`convert`/`project`, and top-level `check` only as sugar for a single-item rubric. `alt` (not `textAlt`) is the READ field, as the content plan says. Locators `{text, nth}` replace raw line numbers wherever learners edit (content plan examples such as "line 5 is a scene heading" stay valid for `lockedLines` templates).
3. **Code names.** The content plan's format codes are the vocabulary (5.4); the spike's differing names are renamed. The few spike-only info codes remain (`TITLE_UNKNOWN_KEY`, `NOTE_IN_TITLE_PAGE`, `DUAL_TOO_TALL`).
4. **Page numbers used by checks.** `pages.between` and "page estimate increased" use the fractional `stats.pages`; "PDF page count equals the page estimate" (m8-l5) means the body page count `stats.pageCount` against `export_pdf.pages` (title page excluded, reported separately as `totalPages`).
5. **PDF export in `PROJECT` steps** writes into `exports/` without a dialog (so the step is passable); the Project manager also offers "Save as..." with a native dialog.
6. **`(CONT'D)` and `(MORE)`** behaviour (content plan open point, m4-l4): defined in 5.3 rules 4 and 7; m4-l4's K2 text holds. The lesson can show a split speech only if its example is long enough to cross a page; the example block therefore supports a "sample page break" flag (`onePage:false`) for that one lesson, or the lesson uses a forced `===` followed by the same speaker to show the page-added `(CONT'D)` after action (rule 7).
7. **Two-space lines** (content plan A2): handled by `.editorconfig`, the lint, the editor marker and the `\u0020\u0020` test convention (4.3, 11.1).
8. **Reference material for copying lint**: the 12-word overlap lint runs only where `.reference_material/` exists locally.
9. **Named tools in m8-l5**: none named, so no app dependency.
10. **Items from the content plan review (01a, "for the application-plan reviewer"), resolved here:** (1) heading with text below stays Action, ambiguity recorded in the test comment (5.1); (2) extra blank lines not kept, stated in the page help (5.3); (3) `BANG`, `SMASH`, `SILENCE` added to the sound-word list and the step grades by `element.type` (5.4); (4) `expect:` compares the full emitted set, lookalikes included, with a fixed ignore list (4.6); (5) `examples/split-speech.fountain` added to the content layout with its lint rule (4.2, 4.6); (6) `evidence` field on READ options, authors supply anchors (4.5); (7) `SCENE_NUM_DUPLICATE` on the second occurrence (5.2).
11. **Opening exercises fixtures**: `data/projects/messy/*.fountain` compile into one `projects/messy.json` (a list of `{name, text}`); `fixture: messy` in a `project` spec refers to it.
