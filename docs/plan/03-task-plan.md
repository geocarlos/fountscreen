# Task Plan: Screenwriting Basics with Fountain (FountScreen tutorial app)

Status: v1, reviewed (2026-12-18, see `03a-task-plan-review.md`). Derived from `PLAN.md` (sections 8 and 9), `01-learning-content-plan.md` ("content plan", reviewed in `01a`), `02-application-plan.md` ("app plan", section numbers refer to it; reviewed in `02a`, edits applied) and the model project `music-abc` ("M", as built, with its `05-implementation-checkpoint.md` lessons). 55 tasks. They refine the 46-task outline of `PLAN.md` section 9.2; the differences and the reasons are listed at the end of this file.

## How to use this plan

- Execute tasks in number order unless the graph below allows overlap. Each task = one branch = one PR to `main`. The implementer agent builds it, a fresh reviewer agent checks the diff against the task text (Steps, Acceptance criteria, Review focus), then the task is committed (conventional commit), pushed and a PR opened. Never push to `main` directly.
- **Merging (owner decision, 2026-12-18):** the session merges each task's PR to `main` itself once CI is green on the PR and the reviewer agent has approved it (approval recorded in the PR). Before merging PRs from parallel chains, run the full suite on the combined branches. No other approval is needed per PR. Mechanics: the approval is a PR comment written by the session (GitHub does not let the owner's account approve its own PR) naming the reviewed head SHA, the commands run and the verdict; the session merges only when the PR head still equals that SHA and CI is green on it. Two exceptions hold the merge: a CSP violation found in task 1 (stop and report) and task 37 (wait for the owner's by-ear verdict, below). Planning docs went straight to `main`; implementation is one branch plus one PR per task; the upkeep docs (`05-implementation-checkpoint.md` and the status markers in this file) go straight to `main` too, from a sibling docs worktree.
- A task may only rely on earlier tasks listed under **Depends on**. Every task leaves `main` green.
- **Paths.** `M` = `C:\Users\geocarlos\workspace\music-abc`; `Mpkg` = `M\src\music_abc`; `Massets` = `Mpkg\assets`. In this repo: `P` = `src/fountscreen`, `A` = `src/fountscreen/assets`, `J` = `A/js`, `V` = `J/validators`, `C` = `content`. `tests/js/fixtures/` is `TF`.
- "Port" = copy the M file, then apply exactly the changes listed here and in app plan section 14 (names: `music_abc` to `fountscreen`, `MusicABC`/`Music ABC` to `FountScreen`, `abc`/`tune`/`book` to `fountain`/`script`/`project`). Do not carry anything app plan section 14 marks "drop" (sound bank, abcjs, audio, staff, piano, tap pad, `book_append`, recent files, colour pickers, file association, drag-and-drop file import).
- **Spikes are local only.** `spikes/` and `.reference_material/` are git-ignored and never committed, quoted or shipped. A task may read `spikes/fountain-parser/` as a starting point, but must re-create the code in this repo's own layout and under its own tests. Content must not copy `.reference_material` text, nor the sample scripts on fountain.io.
- Sizes are targets (a few hundred to about 1,500 changed lines). If a task grows beyond that, the implementer stops and splits it along the Steps, noting the split in the PR. Content tasks (36, 38 to 43, 46, 51, 52) are text-heavy and measured by lessons, not lines.
- Content tasks author lessons from the content plan section 3 (wording is finalized by the author; snippets are the starting point) and follow app plan section 4 (field names there are authoritative).
- Three chains run in parallel after task 1 when the orchestrator uses sibling worktrees (see the handoff): **backend** (2 to 8), **engine and checks** (9 to 24) and **frontend base** (25 to 30, which starts when tasks 3 and 7 are on `main`; justified because the shell smoke runs under the real server and CSP of task 3 and the bridge mock mirrors the method list task 7 creates; the frontend chain is not on the critical path, it has one task of slack against the engine chain). Run them in numeric order otherwise. Widget tasks: 31 and 32 run in parallel, then 33 and 34 (both reuse task 32's `edit-common.js`); each gets its own dev course and `strings/en.json` namespace. Content tasks 38 to 43 are a single lane on purpose: lesson front matter `prereqs[]` and `glossary[]` are linted against lessons and terms that must already exist, and each task extends the shared `glossary.yml`, the manifest snapshot and the course tests. Task 51 needs only modules 1 to 3 (content plan prerequisite map) and may overlap 40 to 46. Tool tasks 44 to 50 overlap the content lane.

## Global definition of done (every task)

1. All commands pass locally and in CI (`windows-latest`): `uv run python -m unittest discover -s tests -v`, `npm test`, `npm run content:lint` and (once task 22 exists) `npm run content:build`. Tasks that add no tests of a kind still keep that command green.
2. New behaviour has tests as listed in the task; no `skip`/`only` left behind.
3. Reviewer approval recorded in the PR (a PR comment naming the head SHA reviewed; findings fixed, or deferred with a follow-up note). The reviewer was asked for adversarial, destructive-path and async-race probes and ran the tests itself. The merge happens only for that SHA.
4. Conventional Commit message (subject as given in the task; body states what and why) and PR title equal to the commit subject. **No attribution lines**: no `Co-Authored-By: Claude...` trailer and no "Generated with Claude Code" line in any commit or PR body, even when a harness reminder asks for one (owner decision, `PLAN.md` section 8 item 8). Scopes: `ci`, `server`, `workspace`, `progress`, `api`, `app`, `fountain`, `page`, `checks`, `validators`, `tableread`, `pdf`, `ai`, `content`, `editor`, `lesson`, `exercises`, `shell`, `tools`, `installer`, `docs`.
5. No generated artifacts committed (`A/content/`, `node_modules/`, `.venv`, `build/`, `dist/`, `content-lint-report.json`, `*.bak`, `spikes/`, `.reference_material/`).

## Global conventions

- **Python**: stdlib only plus `pywebview`, and `anthropic` imported lazily by `ai.py` only (task 47); type hints on public functions; `unittest`; no import of `webview` outside `app.py`; all errors returned as `{ok: false, error}` from the bridge, never raised to JS; no method accepts a raw filesystem path except one chosen in a native dialog and handled in Python.
- **JS**: ES modules, plain CSS custom properties, no framework, no bundler, no TypeScript, JSDoc on exports; `fountain/`, `page/`, `checks/`, `tableread/` and `validators/` import nothing from the DOM, `window` or globals (importable from Node tests unchanged); UI modules import only `core/`, those engine modules and `bridge`; `speechSynthesis` is injected; no `innerHTML` with learner, AI or fixture text (`textContent`/text nodes; `innerHTML` only in the compiled-lesson renderer); **no inline styles**: no `style=` attribute, no `setAttribute('style', ...)`, no `cssText`, no `<style>` text (the CSP is strict; CSSOM `el.style.setProperty`, classes, `data-*`, `CSS.highlights` are fine); UI strings through `t(key)` from `strings/en.json` (created empty by task 1; flat dotted keys for validators and checks, nested objects per tool or widget: each parallel task owns one namespace; keep keys sorted so parallel additions rarely collide, and watch the comma between blocks when resolving a merge); data the pure checks need (`craft-words`) is injected through `ctx.data`, never fetched or imported by the check.
- **Positions and text**: positions are `{line (1-based), col (0-based UTF-16), offset}` on LF-normalised text; every reader normalises CRLF/CR first. Test sources write two-space lines as `\u0020\u0020`, never as literal trailing spaces. Every fountain test fixture has an LF, a CRLF and a BOM+LF twin generated by `tests/js/helpers/fixtures.js` (autocrlf makes fixtures CRLF at checkout on Windows).
- **CSS**: one block per task at the end of `A/app.css` under a `/* task N */` comment; the page has its own `A/page.css`.
- **No remote calls**: no CDN, no online fonts, no analytics, no update check; the URL scan (task 23) enforces it. The one outbound connection made by the app is task 47's Claude call from Python on an explicit Send click. The WebView2 runtime may contact Microsoft services itself; the app cannot promise anything about that, and no text may claim the machine sends nothing (say "the app sends nothing").
- **Genre-neutral, original content**: examples are written for this course; nothing is copied from `.reference_material` or from fountain.io samples; `{{genre}}` and `{{hero}}` tokens only in prompts, briefs and templates (defaults `drama`, `Alex`).
- **Content must lint**: every ```` ```fountain ```` fence, `fountain`, `solution`, `script`, fixture and accepted `fill` answer parses with zero errors and zero format warnings, except blocks declaring `expect: [codes]`; for a FIX start the emitted set equals the declared set exactly (content plan follow-up C4); solutions pass and starts fail; ids are stable (`m<N>-l<M>`, `m<N>-cp`, `<id>-s<k>`), never reused; every `read` has `alt`; no Markdown table column-alignment markers (`:---`, `:---:`, `---:`) in any content file (follow-up C6: markdown-it would emit `style=`, blocked by the CSP); links only `#/...`; check names only from the closed vocabulary (app plan 5.4); every key point is delivered immediately before the step that uses it, never more than 3 consecutive non-interactive blocks.
- **Process rules**: ids and file names follow app plan 8.2 and 4.2; every lesson has 2 to 5 steps; craft heuristics are coaching only (`craft.*` items carry `coaching: true`).
- **Owner checks** always use `uv run fountscreen --preview` (separate data, every module unlocked) with numbered steps; before task 36 puts real lessons on `main` (and for any widget not yet in real lessons) use `uv run fountscreen --preview --content-dir <check course>` (flag from tasks 3 and 8, recipe from task 29). Without a built course the app still opens and the shell shows a "course not built" notice (task 8). Never list a manual check as open without a ready command. Manual checks do not hold a merge (they are recorded as open in the checkpoint with their command), except task 37.

## Dependency overview

**Status legend** (update right after each merge): no mark = not started; done = ✅ after the task name; partial = `[~]` (code merged, manual check pending, see the checkpoint). Critical path (longest dependency chain): 24 tasks, see the end of this file.

| # | Task | Depends on | Chain |
|---|---|---|---|
| 1 | RepoScaffoldingAndCi ✅ | none | tooling |
| 2 | PythonPathsSettingsFileio ✅ | 1 | backend |
| 3 | PythonServerAndCsp ✅ | 2 | backend |
| 4 | PythonWorkspaceScripts ✅ | 2 | backend |
| 5 | PythonWorkspaceProjects ✅ | 4 | backend |
| 6 | PythonProgressStore ✅ | 2 | backend |
| 7 | PythonApiBridge ✅ | 4, 5, 6 | backend |
| 8 | PythonAppWindowAndLauncher ✅ | 3, 7 | backend |
| 9 | FountainParserCore ✅ | 1 | engine |
| 10 | FountainParserConformance ✅ | 9 | engine |
| 11 | FountainModel ✅ | 9 | engine |
| 12 | PaginatorCore ✅ | 11 | engine |
| 13 | PaginatorBreakRules | 12 | engine |
| 14 | CheckRegistryAndCoreChecks ✅ | 11 | checks |
| 15 | FormatAndTitlePageChecks ✅ | 14 | checks |
| 16 | StructureCharacterAndPageChecks | 13, 14 | checks |
| 17 | CleanupAndCompare | 14, 15 | checks |
| 18 | ProjectOperationsAndChecks | 16, 17 | checks |
| 19 | CraftConvertTightenChecks | 12, 14 | checks |
| 20 | RubricFeedbackMessagesProgressRules ✅ | 14 | checks |
| 21 | SpecAndGraders | 15, 16, 18, 19, 20 | checks |
| 22 | ContentCompiler | 21 | pipeline |
| 23 | ContentLint | 13, 17, 22 | pipeline |
| 24 | TableReadEngine ✅ | 11 | engine |
| 25 | FrontendShellFoundation ✅ | 3, 7 | frontend |
| 26 | EditorAndProblemMarkers ✅ | 9, 25 | frontend |
| 27 | PagePreviewRenderer | 13, 25 | frontend |
| 28 | WorkbenchComponent | 15, 17, 26, 27 | frontend |
| 29 | LessonRuntimeAndExerciseEngine | 20, 21, 22, 28 | frontend |
| 30 | ProgressWiringHomeAndSettings | 7, 29 | frontend |
| 31 | ExerciseTypesChoiceGroup | 23, 29 | exercises |
| 32 | ExerciseTypesEditingGroup | 23, 29 | exercises |
| 33 | TagReadAndConvertExercises | 19, 23, 32 | exercises |
| 34 | TightenAndBoardExercises | 19, 23, 32 | exercises |
| 35 | SandboxAndScriptLibrary | 28, 30 | tools |
| 36 | FirstVerticalSliceModule1 | 23, 31, 32, 33, 35 | content |
| 37 | TableReadControlsAndListeningCheck | 24, 33, 36 | tools |
| 38 | ContentModule2ThePage | 36 | content |
| 39 | ContentModule3WritingAction | 34, 38 | content |
| 40 | ContentModule4Dialogue | 39 | content |
| 41 | ContentModule5BuildingAScene | 40 | content |
| 42 | ContentModule6CharactersAndEnsembles | 41 | content |
| 43 | ContentModule7StructureAndOutlining | 34, 42 | content |
| 44 | PdfWriterAndExportBridge | 7, 13, 25, 30 | backend |
| 45 | ProjectManagerAndProjectExercise | 18, 23, 35, 44 | tools |
| 46 | ContentModule8ScriptProject | 43, 45 | content |
| 47 | PythonClaudeBackend | 7, 25 | backend |
| 48 | PromptScoreAndPromptExercise | 17, 23, 32 | exercises |
| 49 | PromptWorkshopTool | 35, 48 | tools |
| 50 | ClaudeAssistantUi | 47, 49 | tools |
| 51 | ContentModule9WritingWithAi | 39, 50 | content |
| 52 | CapstoneModule10 | 45, 46, 51 | content |
| 53 | AccessibilityAndThemePolish | 37, 52 | polish |
| 54 | PackagingAndInstaller | 53 | release |
| 55 | ReleaseDocsAndReadme | 54 | release |

---

## 1. RepoScaffoldingAndCi ✅
Set up the toolchain pins, dependencies, skeleton, CI, the attribution backstop and the real-window CSP check, so every later PR is gated.

Make the repo build and test from day one and settle the two open verification items that block the architecture: whether the machine's attribution hook covers this repo (review finding: M's hook is the managed, machine-wide `C:\Program Files\ClaudeCode\hooks\block-coauthor.js`, registered in `C:\Program Files\ClaudeCode\managed-settings.json` for the `Bash` tool only, and it fired during the review of this plan), and whether the strict CSP survives a real pywebview window. Traces to: `PLAN.md` 8 item 8, 9.3, 9.4; app plan 2, 10 (CSP), 11.2, 12, 13 (R9, R18); review 02a (verification item 1).

- **Depends on**: none
- **Branch**: `chore/repo-scaffolding-ci`
- **Commit**: `chore(ci): add tooling scaffold, ci workflow and attribution guard`
- **Files**
  - modify `pyproject.toml`: `name = "fountscreen"`, real `description`, `license = "Apache-2.0"`, `requires-python = ">=3.14"`, dependency `pywebview>=6.2.1`, dependency group `dev = ["pyinstaller>=6.22.3"]`, build backend `uv_build>=0.13.8,<0.14.0` with module `fountscreen`, script `fountscreen = "fountscreen:main"`; regenerate `uv.lock`. Do not add `anthropic` yet (task 47).
  - create `.python-version` (`3.14`), `.nvmrc` (`24`), `package.json` (private, `"type": "module"`, `engines.node >=24`, devDependencies `js-yaml`, `markdown-it`, `fountain-js` pinned 1.2.4 (dev-only, licence checked), scripts `test`: `node --test "tests/js/**/*.test.js"`, `content:lint`: `node tools/content-lint.mjs`, `content:build`: `node tools/content-build.mjs`), `package-lock.json`.
  - create `tools/content-lint.mjs`, `tools/content-build.mjs` as stubs printing "no content yet" and exiting 0 (replaced in tasks 22 and 23).
  - create `tests/test_smoke.py` (imports `fountscreen`, asserts `__version__`) and `tests/js/smoke.test.js`; `src/fountscreen/__init__.py` (`__version__` from `importlib.metadata` with a source fallback; `main()` imports `.app` lazily) and `__main__.py`.
  - create `.github/workflows/ci.yml`: push and pull_request to `main`; one job on `windows-latest`: `astral-sh/setup-uv`, `uv sync --frozen`, `uv lock --check`, unittest discover; `actions/setup-node` 24 with npm cache, `npm ci`, `npm test`, `npm run content:lint`, `npm run content:build`; upload `content-lint-report.json` if present; `npm audit --omit=dev` non-blocking; a step `node tools/check-attribution.mjs` (below).
  - create `tools/check-attribution.mjs` plus `tests/js/check-attribution.test.js`: scans the commit messages of the PR range (`git log origin/main..HEAD --format=%B`; the checkout uses `fetch-depth: 0`) and the PR body (env `PR_BODY` from `github.event.pull_request.body`) and exits non-zero on `Co-Authored-By:` (any case) followed by anything containing `Claude` or `Anthropic`, or a line matching `Generated with .*Claude Code` (case-insensitive, with or without a Markdown link or emoji). Runs only on `pull_request` events. This is the backstop for what the per-machine hook cannot see (the PowerShell tool, other machines, `gh api`); no project-level hook is added because the managed hook already exists.
  - create `A/strings/en.json` as `{}` (the shared file every later task extends).
  - create `.editorconfig` (new; M has none): `root = true`, utf-8, `end_of_line = lf`, `trim_trailing_whitespace = true` globally and `false` for `content/**`, `tests/js/fixtures/**`, `**/*.fountain`.
  - create `.gitattributes`: `content/** text eol=lf`, `tests/js/fixtures/** text eol=lf`, `*.fountain text eol=lf`, `*.ttf -text`, `*.woff2 -text`.
  - modify `.gitignore` (already ignores `.reference_material/` and `spikes/`; keep those): add `node_modules/`, `src/fountscreen/assets/content/`, `content-lint-report.json`, `*.bak`, `build/`, `dist/`, `.venv/`, `.claude/settings.local.json`.
  - create `LICENSE` (Apache-2.0), `THIRD-PARTY-NOTICES.md` skeleton (entries are added by the tasks that introduce them), `content/.gitkeep`, `tests/js/fixtures/.gitkeep`. Keep the owner's `README.md` title line.
  - the CSP probe is **not committed** (it is verification, kept in the session scratchpad, not in `spikes/` and not in the repo).
- **Steps**
  1. **Attribution guard.** Confirm the managed hook fires for this repo: with the Bash tool, run a harmless `git commit --dry-run -m` whose message carries a `Co-Authored-By: Claude` trailer and a `gh pr create --body-file <literal scratch path>` against a scratch file carrying "Generated with Claude Code", and record that each call was blocked and the same commands without the text are not. Record in the PR the hook's path and its known gaps: it matches only the `Bash` tool (use Bash, not PowerShell, for `git commit` and `gh pr ...`), it scans `git commit|tag|merge|rebase|cherry-pick` and `gh pr create|edit|comment|review` but not `gh pr merge` or `gh api`, it scans the whole command text (so create files that contain the trigger phrases, such as the check-attribution tests, with the Write tool, never through a Bash heredoc), and it cannot parse `--body-file "<path>";` (run `gh pr create` as the last command of its call). If the hook is not active in the implementer's session, stop and report; the CI step is then the only guard and the owner decides.
  2. **Toolchain pins.** This machine has Node 26 and Python 3.15; the repo pins Python 3.14 through `.python-version`/`requires-python` (uv downloads 3.14 on `uv sync`) and Node 24 through `.nvmrc`/`engines`. Node 26 locally is fine (CI on 24 is the gate); do not use Node-26-only features.
  3. Write files; run `uv sync`, `uv lock`, `npm install`; run the four commands locally.
  4. **Real-window CSP check (verification item 1 of review 02a).** In the scratchpad, build a throwaway pywebview window that loads a page from a loopback `http.server` on `127.0.0.1` with exactly the CSP of app plan 10 (`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`), a local font file, and a page script that (a) registers a `securitypolicyviolation` listener, (b) awaits `window.pywebview.api` and calls one bridge method, (c) writes an `el.style.setProperty`, a `CSS.highlights` entry and an `adoptedStyleSheets` rule, (d) reports violations and results back through the bridge. Run it on the machine with the WebView2 runtime.
  5. Push and confirm the CI workflow is green on the PR; state the run link in the PR.
- **Acceptance criteria**
  - `uv sync --frozen`, `uv lock --check`, unittest, `npm ci`, `npm test`, `npm run content:lint`, `npm run content:build` exit 0 locally; CI is green on the PR (run link in the PR).
  - `pywebview` and `pyinstaller` are in `uv.lock`; `anthropic` is not; `node_modules` is not tracked; `spikes/` and `.reference_material/` are not in `git ls-files`.
  - `tools/check-attribution.mjs` has tests for: clean message passes; trailer with Claude fails (also lower-case `co-authored-by`); trailer for a human co-author passes; "Generated with Claude Code" fails (also the Markdown-link form); PR body checked separately.
  - The PR states how the attribution rule is enforced (the managed hook located and shown blocking both patterns in the session, its gaps, and the CI backstop).
  - **The CSP result is recorded in the PR and carried into the checkpoint**: either "no `securitypolicyviolation`, CSSOM writes and `CSS.highlights` worked, bridge call worked under the strict policy in the real window", or the exact violations. If pywebview's injected code violates the policy, stop and report; the owner decides before task 3 sets the policy (an exception would be argued case by case, app plan 10).
- **Review focus**: lock files committed and consistent; glob quoting in `npm test` works on Windows; CI uses no network beyond installs; `.editorconfig` and `.gitattributes` match app plan 12; the guard patterns do not false-positive on the plan documents that quote them (the check applies to commits and PR bodies only); `.claude/settings.local.json` is ignored; pins do not depend on the local Node 26 or Python 3.15.

## 2. PythonPathsSettingsFileio ✅
Port paths, settings and atomic script file IO with the new names and fields. Traces to: app plan 3.2, 8.1 to 8.3, 14.1.

- **Depends on**: 1
- **Branch**: `feat/python-paths-settings-fileio`
- **Commit**: `feat(app): add paths, settings and atomic script file io`
- **Files**
  - create `P/paths.py` from `Mpkg\paths.py` (128 lines): `FountScreen` names, `assets_dir`, `config_dir` (`%APPDATA%\FountScreen`), `local_dir`, `workspace_dir()` via `SHGetKnownFolderPath(FOLDERID_Documents)` with `ctypes` and fallback `~\Documents`, `<_MEIPASS>/fountscreen/assets` handling, preview names (`FountScreen-preview`, `Documents\FountScreen Preview`), `FOUNTAIN_EXTENSIONS = {".fountain", ".txt"}`; drop `soundbank_dir` and `MUSICABC_SOUNDBANK`.
  - create `P/settings.py` from `Mpkg\settings.py` (157 lines): fields of app plan 8.3 (`theme`, `zoom`, `editor_width`, `workspace_dir`, `reduced_motion`, `window`, `ai_model`, `page{zoom,show_notes,show_scene_numbers,contd_after_action}`, `pdf_paper`, `tableread{enabled,rate,narrator,read_headings}`, `editor{font_size,show_whitespace,wrap}`), `schema_version`, validated `apply()` per field, `ui_dict` without window geometry, atomic save; drop `cursor_type`, `tempo`, `loop`, `chords_on`, `tap_offset_ms`; `workspace_dir` changes only through a separate method used by `choose_workspace`.
  - create `P/fileio.py` from `Mpkg\fileio.py` (100 lines): `ScriptDocument`, `read_script`/`write_script`, UTF-8 with BOM and newline style preserved, legacy Windows-1252 detected and written back as read, mixed line endings normalised to the dominant style on save, 20 MB cap, `NEW_SCRIPT` template of app plan 8.2 (new files UTF-8, no BOM, LF), shared `replace_with_retry`.
  - create `tests/test_paths.py`, `tests/test_fileio.py`, `tests/test_settings.py` (ports of M's, plus the new cases below).
- **Steps**: port module by module; adapt tests; make the known-folder call injectable and mock it in the test.
- **Acceptance criteria**
  - Tests cover: encodings, BOM and newline preservation, mixed endings normalised, 20 MB cap, atomic write leaves no temp file and a failed replace leaves the old file, `replace_with_retry` retries (mock `os.replace` failing twice), settings validation per field (ranges, enums, unknown keys ignored, newer `schema_version` handled read-only), workspace default fallback, preview paths differ from normal ones.
  - No import of `webview`; no `music`, `abc`, `tune`, `soundbank` names left (grep in review).
- **Review focus**: diff against M only where listed; path functions OS-neutral except the known-folder lookup; the CRLF/LF logic (Fountain depends on blank lines).

## 3. PythonServerAndCsp ✅
Port the hardened loopback server with the strict CSP and font mime types. Traces to: app plan 3.2 (`server.py`), 10, 13 (R9, R18).

- **Depends on**: 2
- **Branch**: `feat/python-server-csp`
- **Commit**: `feat(server): add hardened loopback server with strict csp`
- **Files**
  - create `P/server.py` from `Mpkg\server.py` (171 lines): keep token prefix, Host check, traversal guard, headers; remove the `sf/` route and soundbank; GET/HEAD only (others 501); headers `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `Cross-Origin-Resource-Policy: same-origin`; CSP exactly as app plan 10 (`style-src 'self'`, no `'unsafe-inline'`), on `index.html` only; `mimetypes.add_type` for `.woff2` (`font/woff2`), `.ttf` (`font/ttf`), `.js`/`.mjs` (`text/javascript`), `.json`, `.svg`.
  - an optional content override: URLs under `content/` are served from `content_root` (default `assets_dir()/content`); the launcher may pass another folder (`--content-dir`, preview only, task 8). The same token, Host and traversal guards apply to it.
  - create `tests/test_server.py` (port; patch `server.assets_dir`).
- **Steps**: port; apply the policy; adapt tests; add the header, method, mime and CSP-string tests.
- **Acceptance criteria**
  - Tests: wrong token 404, bad Host 403, `..` and encoded traversal 404, symlink out of root refused, POST/PUT/DELETE 501, headers present, CSP string equals the app plan 10 value character for character, no `unsafe-inline` and no external host in it, `.woff2` and `.ttf` mime types, `.js` served as `text/javascript`, the content override root cannot escape its folder.
  - `grep -n "http" P/server.py` shows no external URL.
  - If task 1 recorded CSP violations from pywebview itself, this task implements the owner's decision recorded there.
- **Review focus**: controls identical or stricter than M; no new dependency; the CSP is the one verified in task 1.

## 4. PythonWorkspaceScripts ✅
Confined, safely named single-file scripts: list, read with version, save with conflict detection, rename, duplicate, delete to trash. Traces to: app plan 3.2 (`script_*`), 8.1, 8.2, 8.5, 14.1, 11.1 (destructive-path probes), R12, R16.

- **Depends on**: 2
- **Branch**: `feat/python-workspace-scripts`
- **Commit**: `feat(workspace): add confined script storage with conflict detection`
- **Files**
  - create `P/workspace.py` from `Mpkg\workspace.py` (375 lines), scripts half: `Workspace(root)` with `ensure()` (creates `scripts/`, `projects/`, `exports/`, `.trash/`), `list_scripts()` (title from the title page when readable, modified time), `read_script(id)` returning `{text, version}` (`version` = `mtime_ns:size`), `save_script(id|None, text, suggested_name, base=None)` returning `{conflict: true}` when `base` differs from the version on disk, `rename`, `duplicate`, `delete` (move to `.trash/`, never erase; colliding trash names get a timestamp suffix), `import_text(name, text)`; the sanitiser (Windows reserved names, length cap, no separators/drive/UNC/`..`, no trailing dots or spaces, `.fountain` enforced, case-insensitive collision gets a numbered name) and confinement (`is_relative_to`, `_real_root`, refusal of reparse points). Ids are workspace-relative POSIX paths in the shapes of app plan 3.2.
  - create `tests/test_workspace_scripts.py`.
- **Steps**: port, rename folders, add `version`/`base`; no `_number_tunes`, no `book_append`.
- **Acceptance criteria**
  - Tests (destructive-path probes included): `../x`, absolute, UNC, `CON.fountain`, trailing-dot ids rejected; case-insensitive collision numbered; delete moves to `.trash` and a second delete of the same name does not overwrite; a replace that fails mid-save leaves the old file; `base` mismatch returns `conflict` and writes nothing; overwrite works only through an explicit `base=None` call; encodings and newline style preserved through save; 20 MB cap; directory symlink and junction escape rejected where creatable; `rename` never overwrites an existing name differing only by case.
  - No method accepts a raw path.
- **Review focus**: no path from JS is trusted; atomic writes go through `fileio`; trash collision handling; the version string cannot be spoofed to hide an external edit (mtime and size both).

## 5. PythonWorkspaceProjects ✅
Projects as folders (main file, drafts, parts, backups), with crash-safe split, join, rename and trash. Traces to: app plan 3.2 (`project_*`), 8.2, 8.5, 11.1, R12, R16; M's task 32 review lesson.

- **Depends on**: 4
- **Branch**: `feat/python-workspace-projects`
- **Commit**: `feat(workspace): add projects with drafts, parts and backups`
- **Files**
  - modify `P/workspace.py`: `project_create(name, text?)`, `project_list`, `project_read(id)` (main file, `drafts/`, `parts/` listings with per-file `version`), `project_save(file_id, text, base?)` (same conflict rule as scripts), `project_delete(file_id)`, `project_rename(id, name)` (renames folder **and** main file as one operation, rolled back if the second step fails), `project_trash(id)` (whole folder to `.trash`), `project_draft(project_id, label, text?)` (next free `D<NNN> <label>.fountain`, label sanitised, default `draft`, never overwrites; with `text` writes that text, else the main file as saved on disk), `script_to_project(id, name)` (moves the script in as the main file after a backup copy in `.trash`), `project_backup(id)` (copies current files to `.backup/<timestamp>/`, prunes to the last 5 and **never prunes the one just made**), `parts_write(project, parts)` (split result: refuses over existing parts unless confirmed, then moves the old parts to `.trash` first), `parts_join(project)` (ordered: `project_backup`, read `parts/` in `NN` order, write the main file atomically, then move each part to `.trash`; detects the half-done state where parts equal the main file and returns a notice instead of acting silently). Names and ids follow app plan 3.2; `script_*` accepts only `scripts/`, `project_*` only `projects/`.
  - create `tests/test_workspace_projects.py`.
- **Steps**: implement over `fileio`; drafts numbering and parts ordering from file names (no `project.json`); tests with temp dirs.
- **Acceptance criteria**
  - Tests: draft numbering with gaps and labels with illegal characters; parts ordering by `NN`; `.backup` pruning spares the just-made backup (regression of M task 32); split over existing parts refuses then confirms; **join crash between the main-file write and the trash moves** (simulate with a failing `move`) leaves main plus parts and is detected on the next call; `project_rename` rollback when the second rename fails; `project_trash` collision suffix; `script_to_project` leaves a backup and fails cleanly when the target name exists; `base` conflict on `project_save`; ids outside `projects/` rejected; no path traversal through labels.
  - Python suite green; no raw-path argument anywhere.
- **Review focus**: every bulk operation takes a backup first; each multi-step operation is ordered so a crash loses nothing; partial state is reported, never hidden.

## 6. PythonProgressStore ✅
Versioned, corruption-tolerant progress persistence (port, with the new operations). Traces to: app plan 3.2, 8.4, 8.5, 14.1.

- **Depends on**: 2
- **Branch**: `feat/python-progress-store`
- **Commit**: `feat(progress): add versioned progress store with recovery`
- **Files**
  - create `P/progress.py` from `Mpkg\progress.py` (529 lines): schema v1 of app plan 8.4; `load()`, `update(op, payload)` for `record_step`, `record_checkpoint`, `set_personalization {genre?, hero?}`, `set_lesson_status`, `set_capstone {status, project?}` (project is a workspace-relative id whose shape is re-validated on load; existence is checked through an injected `project_exists(id)` callable that task 7 wires to `Workspace`; a missing project is reported as "project not found", never resets progress); drop `record_ear` and `personalization.instrument`; `style` becomes `genre` plus `hero`; id regexes (lesson `m<N>-l<M>`, step, checkpoint `m<N>-cp`) unchanged; `reset(scope)` (`all`, `m3`, `m3-l2`, `m3-cp`) with a safety copy; atomic save through `replace_with_retry` with `.bak`; corrupt file renamed `progress.corrupt-<ts>.json` then `.bak` then fresh start with a persistent `notice` until dismissed; attempts capped to 10; unknown ids kept but ignored; newer `schema_version` read-only (writes refused with an error); empty `MIGRATIONS` hook; no raw learner text stored.
  - create `tests/test_progress.py`.
- **Steps**: port; adapt ops and validation; tests with temp dirs.
- **Acceptance criteria**
  - Tests: round trip; corrupt recovery with and without `.bak`; notice persists until dismissed; unknown ids preserved; newer schema read-only; attempts cap; replace retry (mock `os.replace` failing twice); each op rejects bad payloads; reset scopes with safety copy; capstone project id re-validation.
- **Review focus**: no data-loss path; `notice` surfaced rather than silent discard; derived status recomputed on load.

## 7. PythonApiBridge ✅
The `Api` class exposed to JS, free of any `webview` import, with the method set of app plan 3.2 minus the assistant and PDF methods (tasks 47 and 44). Traces to: app plan 3.2, 8.5, 10 (Bridge), 14.1.

- **Depends on**: 4, 5, 6
- **Branch**: `feat/python-api-bridge`
- **Commit**: `feat(api): add the bridge api over workspace, progress and settings`
- **Files**
  - create `P/api.py` from `Mpkg\api.py` (369 lines): methods `get_state`, `progress_update`, `progress_reset`, `progress_dismiss_notice`, `workspace_list`, `script_read/save/delete/rename/duplicate/to_project`, `project_list/create/read/rename/trash/save/delete/draft/backup`, `import_dialog`, `export_dialog`, `settings_update`, `choose_workspace` (refused while a buffer is unsaved), `reveal`, `set_unsaved`, `log_client_error` (rotating local log, message truncated to 300 characters, no script text), `autosave_write(slot, text, for_id?)`, `autosave_list`, `autosave_read(slot)`, `autosave_discard(slot)` (crash-recovery drafts in `local_dir\autosave\` through a small `P/autosave.py`: `slot` matches `^[a-z0-9-]{1,40}$`, `for_id` is null or a valid `scripts/` id, atomic write, 20 MB cap, never a raw path; **app plan 3.2 lists no autosave methods although 8.5, 9.5 and 10 require the draft, so this task adds them and records the deviation, follow-up C8 in `03a`**); keep `_safe`, `_str`, `_id_in`, `_close`; dialogs and window operations injected; every argument type-checked; errors returned as `{ok:false, error}`, cancelled dialogs `{ok:false, cancelled:true}`; private members underscore-prefixed. `get_state` returns `content_hash` (sha256 of `<content_root>/manifest.json` or null; `content_root` is injected, default `assets/content`, so task 8's `--content-dir` works).
  - create `tests/js/fixtures/api-methods.json` (the method list, shared with the mock test of task 25).
  - create `P/autosave.py` and `tests/test_autosave.py`; create `tests/test_api.py` (port).
- **Steps**: port; wire the new methods to `Workspace`; add the method-list test.
- **Acceptance criteria**
  - A test asserts `dir(Api)` public methods equal `api-methods.json` (mechanism from M), and that no method raises (each returns a dict) for wrong types, missing ids, traversal ids and oversized text.
  - Conflict flow: `script_save` with a stale `base` returns `{conflict:true}` and writes nothing; `project_draft` without `text` uses the main file as saved on disk.
  - `choose_workspace` refuses while unsaved; `settings_update` rejects `workspace_dir`.
  - `log_client_error` truncates and writes no more than the message.
  - Autosave: bad slot, traversal `for_id`, oversized text rejected; write then list then read then discard round trip; a failed replace leaves the previous draft; discarding a missing slot is not an error.
- **Review focus**: no raw path accepted; error shapes uniform; the list in `api-methods.json` equals app plan 3.2 plus the four `autosave_*` methods (without `export_pdf` and `ai_*`, which tasks 44 and 47 add together with their tests and mock entries); a discarded draft leaves no file behind.

## 8. PythonAppWindowAndLauncher ✅
Window lifecycle, single instance, close prompt, navigation guard, `--preview`, and the launcher. Traces to: app plan 3.2 (`app.py`, `appcore.py`), 8.1, 10 (Navigation), 11.5.

- **Depends on**: 3, 7
- **Branch**: `feat/python-app-window-launcher`
- **Commit**: `feat(app): add window lifecycle, launcher and preview mode`
- **Files**
  - create `P/appcore.py` from `Mpkg\appcore.py` (191 lines): `parse_args` (`prog="fountscreen"`, `--debug`, `--reset-progress`, `--preview`, and `--content-dir PATH` accepted **only with `--preview`**, the folder must contain a compiled `manifest.json`), `Debouncer`, mutex wrapper (`Local\FountScreen.SingleInstance`, a separate preview mutex), navigation predicate, window colours.
  - create `P/app.py` from `Mpkg\app.py` (240 lines): `FountScreenApp`, the window created with **`text_select=True`** (owner decision 2026-12-18 after task 1's CSP probe: pywebview's default `False` injects a `<style>` that the strict CSP blocks; never call `window.load_css`), window state persistence (debounced), close handler with a native MessageBox only for an unsaved buffer, native open dialog with the `.fountain`/`.txt` filter and save dialogs for `.fountain` and `.pdf`, navigation guard (`NavigationStarting` cancels every URL outside the app origin), `--preview` banner flag in `get_state`; `uv run fountscreen` checks `<content_root>/manifest.json`; if it is missing the window still opens and `get_state` reports `content_hash: null` so the shell can show a "course not built, run `npm run content:build`" notice (the command is also printed to the console); `--content-dir` passes its folder as `content_root` to the server and the `Api`.
  - create `installer/launcher.py` (8 lines), `tests/test_app_pure.py`, `tests/test_launcher.py`.
  - create a placeholder `A/index.html` only if needed for the window test. Task 25 owns the real file and runs in parallel: whichever PR merges second resolves the add/add conflict by taking task 25's file.
- **Steps**: port; wire server, api and window; add the manual window check.
- **Acceptance criteria**
  - Pure tests (no GUI): argument parsing (including `--content-dir` refused without `--preview` and refused for a folder without a manifest; a missing default manifest does not stop startup), debouncer, mutex names differ for preview, navigation predicate allows only the app origin and `about:blank`, workspace and data folders differ in preview.
  - Manual (PR note): `uv run fountscreen` opens a window on the placeholder page, second launch focuses or exits (single instance), preview runs beside the normal app.
- **Review focus**: `webview` imported only in `app.py`; the guard also blocks `window.open`; the close prompt cannot lose an unsaved buffer silently; `create_window` passes `text_select=True` and nothing calls `load_css` (the manual window check reports no `securitypolicyviolation`).

## 9. FountainParserCore ✅
The located Fountain 1.1 parser, the heart of the app. Traces to: app plan 5.1 (all of it), 5.4 code table, 14.4 items 2 and 3, 11.1; content plan 4 (code list), 9 A1, A2, A8; review 01a (reconciled code list and the mapping below).

- **Depends on**: 1
- **Branch**: `feat/fountain-parser-core`
- **Commit**: `feat(fountain): add located fountain 1.1 parser`
- **Files**
  - create `J/fountain/parser.js` (`parseFountain(text, opts) -> ParseResult`, `ENGINE_VERSION`); the parser only (title-page helpers come in task 18).
  - create `tests/js/helpers/fixtures.js` (loads a fixture and returns the LF, CRLF and BOM+LF twins; normalises first), `tests/js/fixtures/fountain/*.fountain` (own fixtures, one per rule of the content plan 20-row coverage table plus the spike-README edge cases: all-caps action, `INT` without a dot, nested boneyard, title-page lookalike `Note: x`, `Cut to:`, `INT:`), `tests/js/parser.test.js`, `tests/js/parser-fuzz.test.js`.
  - starting point (read only, never committed): `spikes/fountain-parser/parser.mjs` (353 lines) and its 62 cases in `parser.test.mjs`. Re-create the code under this layout and port the 62 cases to `node:test` with the fix-ups below. Nothing in `src/`, `tests/` or `tools/` may reference `spikes/` (CI has no such folder).
  - size note: if the task passes about 1,500 lines, split after Steps 1 and 2 (parser and renamed codes) from Steps 3 to 5 (hygiene, fuzz, conformance set) and say so in the PR.
- **Steps**
  1. Implement the data shape of app plan 5.1 (positions, `ParseResult`, `Element`, `runs`, `problem {level, code, line, col?, message}`) and the interpretation table (headings, cues, transitions, dual dialogue, two-space lines, emphasis, title page, notes/boneyard with masking, sections/synopsis/page break/centered/lyric mid-block, tabs, parentheticals).
  2. **Rename spike codes to the plan's vocabulary** (no mapping layer in the app): `HEADING_NEEDS_BLANK_AFTER` to `HEAD_NO_BLANK_AFTER`; `CUE_NO_BLANK` to `CUE_NO_BLANK_BEFORE`, **narrowed** to name-shaped lines (letters, spaces, `.`, `'`, `-`, up to 4 words, optional extension; `The door SLAMS.` and `BANG!` stay silent); `CAPS_LINE_ALONE` becomes `CUE_BLANK_AFTER` when the lone line is short and letters-only (the other two readings of the spike's code, heading shape and transition word, are the format layer's `HEAD_NOT_RECOGNIZED` and `TRANS_NOT_FORCED`, task 15); `DUAL_NO_PARTNER` to `DUAL_NO_PREV`; `DIALOGUE_GAP_LOOKS_LIKE_CUE` to `SPACE_LINE_RUNON`; `CUE_NO_DIALOGUE` and `TITLE_UNKNOWN_KEY` stay internal info codes. Add the parser-layer codes of the 5.4 table: `PAREN_UNCLOSED`, `EMPH_UNCLOSED`, `EMPH_ACCIDENTAL`, `NOTE_UNCLOSED`, `BONEYARD_UNCLOSED`, `SYNOPSIS_MULTILINE`, `TITLE_KEY_NO_COLON`, `TITLE_VALUE_NOT_INDENTED`, `TITLE_PAGE_SUSPECT` (unknown key outside the known set, no `Title`, or a value over 12 words), `NOTE_IN_TITLE_PAGE` and `CONTROL_CHAR` (info), `TOO_LARGE` (error).
  3. Input hygiene: leading BOM, lone `\r`, form feed and control characters; `parseFountain` is total (never throws; over 2 MB returns `TOO_LARGE`).
  4. Record every spec ambiguity in a test comment (heading with text directly below stays Action plus `HEAD_NO_BLANK_AFTER`; the spec text wins over any reference parser).
  5. Conformance with the content plan: a small checked-in set of its snippets (original to this repo) asserts the 01a results (8 defective starts that the parser flags, 13 that it reads without a problem).
- **Acceptance criteria**
  - All 62 spike cases pass as ported, with the renamed codes; one test per spec rule (20 coverage rows); the title-page hazard cases emit `TITLE_PAGE_SUSPECT` for `Note: x`, `Cut to:`, `INT:` and not for a real title page.
  - CRLF, BOM+LF and LF twins give identical results (a dedicated test); two-space lines survive (written with `\u0020\u0020`); a seeded fuzz asserts totality, monotonic positions and that element ranges plus gaps cover the text (seed printed on failure).
  - The parser-layer codes of each covered content-plan start equal the declared set (format-layer codes are asserted in task 15).
  - **Spike-to-plan code mapping (01a):** the parser exports `PARSER_CODES`; a test asserts it equals the 5.4 parser-layer list plus the internal codes and contains none of the spike names (`HEADING_NEEDS_BLANK_AFTER`, `CUE_NO_BLANK`, `CAPS_LINE_ALONE`, `DUAL_NO_PARTNER`, `DIALOGUE_GAP_LOOKS_LIKE_CUE`); each rename of Step 2 has a test on its old input.
  - `ENGINE_VERSION` constant exported; a loose timing test: a generated 120-page text parses in under a generous bound; no import from the DOM, `window` or `fs`.
- **Review focus**: no copying from the spike without the tests proving the behaviour; no copied sample scripts in fixtures; every problem has a stable code and a `line`; masking keeps lines and columns; the narrowed `CUE_NO_BLANK_BEFORE` does not flag legitimate all-caps action.

## 10. FountainParserConformance ✅
Reference-parser fixtures and the differential test. Traces to: app plan 5.1 (licence paragraph, conformance tests), 11.1; `PLAN.md` 7; `THIRD-PARTY-NOTICES.md`.

- **Depends on**: 9
- **Branch**: `test/fountain-parser-conformance`
- **Commit**: `test(fountain): add ported reference fixtures and differential test`
- **Files**
  - create `tests/js/fixtures/fountain/nyousefi/*.fountain` plus `expected/*.json`: the small per-element fixtures `SceneHeaders`, `ForcedElements`, `Dialogue`, `DualDialogue`, `CenteredText`, `MultilineAction`, `PageBreaks`, `Notes`, `Boneyard`, and, **only after the author has read each file and found only generic lines**, `Transitions`, `SceneNumbers`, `SectionHeaders`, `Synopses`, `Simple`. Expected types come from the `*Tests.m` assertions translated to JSON. Each file carries a header comment with the source and the MIT attribution.
  - modify `THIRD-PARTY-NOTICES.md`: the **full MIT notice** of nyousefi/Fountain ("Copyright (c) 2012 Nima Yousefi & John August" and the permission text) and the dev-only `fountain-js` entry.
  - create `tests/js/parser-reference.test.js`, `tests/js/differential.test.js` (`fountain-js` is a devDependency installed by `npm ci`; the test fails, never skips, when it is missing).
  - the reference repository is read from `.reference_material/` or fetched by the author for porting only; no network at test time.
- **Steps**: read each upstream file, port by hand, translate assertions; write the differential harness over a shared small corpus; list the four known differences from the spike (heading with text below, `CUT TO:  ` with trailing spaces, boneyard with blank lines, nested boneyard) with the spec reference and assert them as such.
- **Acceptance criteria**
  - Every ported fixture passes with its expected types; where the spec and the reference disagree the spec wins and the case is recorded in a test comment.
  - **Not present anywhere in the repo**: `Big Fish.fountain`, `Brick And Steel.txt`, the text of `Indenting.fountain` (the indentation rules use an own fixture added in task 9). A test greps `tests/` (excluding itself, which holds only hashed or split markers) for the two script titles' text markers and fails if found.
  - The differential test runs with `fountain-js` and asserts only the four listed differences.
- **Review focus**: licence text complete; no copyrighted script text; fixtures LF-normalised by the helper.

## 11. FountainModel ✅
Scenes, characters, outline, stats, and the model-layer codes. Traces to: app plan 5.2, 5.4 (`SCENE_NUM_DUPLICATE`, `CUE_INCONSISTENT`, `CUE_NOT_INTRODUCED`); content plan 6 (character report), 8.

- **Depends on**: 9
- **Branch**: `feat/fountain-model`
- **Commit**: `feat(fountain): add script model with scenes, characters and outline`
- **Files**: `J/fountain/model.js` (`buildModel(parseResult) -> Script`), `tests/js/model.test.js`, fixtures under `TF/fountain/model/`.
- **Steps**
  1. Scenes: heading split into prefix, location and time (known-time set, `#n#` number stripped), distinct locations and times.
  2. Characters: name normalisation (strip extensions, `^`, `@`), cues, first appearance, speaking lines, words, `variants` (prefix or edit distance 1 for names of 4 or more letters), `introducedInCaps`.
  3. Outline (section tree with synopses and scene indexes), dual groups, detection helpers `hasIntercut`, `hasMontage`, `hasVO` and the rest of `stats` (pages and minutes come from the paginator).
  4. Model-layer problems: `SCENE_NUM_DUPLICATE` reported on the **second** occurrence (content plan m8-l2 s4: the second `#2#` on line 9), `CUE_INCONSISTENT` (`SAM` and `SAMMY`), `CUE_NOT_INTRODUCED`.
- **Acceptance criteria**
  - Tests per bullet above, including: `SCENE_NUM_DUPLICATE` line is the second occurrence; `INT./EXT` and `EST` kinds; a script with no headings; a character first mentioned in lowercase triggers `CUE_NOT_INTRODUCED`; heuristics documented in test names.
  - Totality: `buildModel` on every fuzz output of task 9 never throws.
- **Review focus**: detection helpers are helpers, not parsing rules; no DOM; heuristics narrow with tests in both directions.

## 12. PaginatorCore ✅
Layout constants, wrapping, element spacing, title page and the `PageModel`. Traces to: app plan 5.3 (grid, element table, vertical, wrapping, output, time estimate), 7 (model shape shared with the PDF); review 02a finding 2 (54 rows).

- **Depends on**: 11
- **Branch**: `feat/paginator-core`
- **Commit**: `feat(page): add layout constants, wrapping and page model`
- **Files**: `J/page/layout.js` (all constants: grid 85 x 66, `LINES_PER_PAGE = 54`, columns 15/25/31/37/55 to 71/45, `MORE_COL`, spacing rows), `J/page/paginate.js` (`paginate(script, opts) -> PageModel`), `J/page/page-model.js` (builders, `rowsForLine(model, line)`, validation helper shared with tests), `tests/js/layout.test.js`, `tests/js/paginate.test.js`, golden fixtures `tests/fixtures/pages/*.json` (the same files `tests/test_pdf.py` consumes in task 44).
- **Steps**: element placement and blank rows before each element; greedy wrapping at spaces (one UTF-16 unit = one cell; a word longer than the width is broken); masked notes and boneyard removed from row text with runs keeping source columns; printed-elements-only spacing; right-aligned rows with the right-edge `col`; centered, lyric, parenthetical wrap indent, scene numbers, page number row `-3` from page 2, dual dialogue as two columns; title page as page 0 with its layout; `stats` (`pageCount`, `lastPageRows`, fractional `pages` rounded to one decimal, `minutes`); options `contdAfterAction` and `showSceneNumbers`. Break rules come in task 13: here a page is cut at 54 rows with no rule (one clearly named `PLACEHOLDER_CUT` function that task 13 deletes; task 13 asserts it is gone).
- **Acceptance criteria**
  - Numeric tests of every layout constant (cols 15/25/31/37/55-71, 54 rows, 85 x 66 cells); `LINES_PER_PAGE` is a parameter in tests and no literal 54 or 55 appears elsewhere.
  - Golden `PageModel`s for a one-page scene, a dual dialogue, a title page and a long script; rows carry explicit `row` indexes, header rows negative, no blank rows stored.
  - Extra blank lines in Action are not kept (documented in a test); a masked note inside an action line leaves no double space; a right-aligned transition converts to the expected left column.
  - Deterministic and idempotent; `stats.pages` formatting examples (`4.6 pages, about 5 min`).
- **Review focus**: the single `PageModel` truth for screen, estimate and PDF; every constant in one file; no hard-coded 55.

## 13. PaginatorBreakRules
The eight break rules with their invariants. Traces to: app plan 5.3 (Break rules 1 to 8, Tests), R11, 14.4 item 6; content plan m4-l4 K2/K3.

- **Depends on**: 12
- **Branch**: `feat/paginator-break-rules`
- **Commit**: `feat(page): add page break rules with more and contd handling`
- **Files**: modify `J/page/paginate.js` and `layout.js`; create `tests/js/paginate-rules.test.js`, `tests/js/paginate-invariants.test.js`, more goldens in `tests/fixtures/pages/` (a split speech with `(MORE)`/`(CONT'D)`; a script that ends a page on a heading).
- **Steps**: implement rules 1 to 8 (forced `===`; heading never last unless 2 rows follow; action widow/orphan 2 and no split of 3 rows or fewer; dialogue group keeps the cue with 2 speech rows, splits preferring sentence ends within the last 4 fitting rows, `(MORE)` at `MORE_COL` consuming one row of the 54, next page cue plus ` (CONT'D)` unless already there, a parenthetical is never last on a page nor first after a split; transition never starts a page; atomic dual block with `DUAL_TOO_TALL` info fallback; `contdAfterAction` after extensions such as `MARA (V.O.) (CONT'D)`, not in dual dialogue, typed `(CONT'D)` never doubled, row counts computed with the added text; title page not counted).
- **Acceptance criteria**
  - One test per rule. **Invariants over seeded generated scripts** (seed printed on failure): no page has more than 54 body rows; no page ends with a heading or a parenthetical; no page starts with a transition or a blank row; every dialogue split has `(MORE)` and `(CONT'D)` and never leaves one speech row alone on either side; concatenated row text minus added `(MORE)`/`(CONT'D)` equals the non-masked source text; pagination is deterministic and idempotent.
  - A golden for a speech of 12 lines after about 45 rows of action shows the split with `(CONT'D)` at the top of page 2 at **54 body rows** (not 55); this is the arithmetic that task 40's fixture relies on.
  - A loose performance guard (120-page script).
- **Review focus**: the placeholder cut of task 12 is gone; rows consumed by `(MORE)` are counted; the invariants really run on generated, odd scripts (tiny widths, very long speeches, dual taller than a page).

## 14. CheckRegistryAndCoreChecks ✅
The check registry mechanism and the check families that need only the parse and the model. Traces to: app plan 5.4 (check vocabulary: parse, element, heading, inline, dialogue, source), 14.2 (`checks/index.js` mechanism).

- **Depends on**: 11
- **Branch**: `feat/checks-registry-core`
- **Commit**: `feat(checks): add check registry and core check families`
- **Files**: `J/checks/index.js` (registry, `ctx = {text, parse, script, pages, settings, data, original?}` where `data = {craftWords}` is injected by the caller: tests load `content/data/*.yml` with `js-yaml` through `tests/js/helpers/data.js`, the app and lint load the compiled JSON, check result `{pass, issues[], message}`, issue `{code, severity, line, col?, params, messageKey, location}`, arg validation, the **no vacuous passes** flag `requires`, locator resolution `{text, nth}` and `scene: n` scoping), `J/checks/util.js`, `J/checks/text.js`, `J/checks/parse-checks.js`, `J/checks/element.js`, `J/checks/heading.js`, `J/checks/inline.js`, `J/checks/dialogue.js`; `tests/js/helpers/strings.js` (resolves a dotted key over flat or nested `en.json`, same semantics as `core/i18n.js` of task 25), `A/strings/en.json` keys (flat dotted `check.*`); `tests/js/checks-core.test.js`, `tests/js/check-messages.test.js`. Size note: if over about 1,500 lines, move `inline.js` and `dialogue.js` and their tests into task 15 (already depends on 14) and say so in the PR.
- **Steps**: port the mechanism of M's `validators/checks/index.js` (199 lines) and `util.js` (264); implement the families `parse.*`, `element.*`, `heading.*`, `emphasis.span`/`text.*`/`centered.has`/`indent.kept`, `cue.extension`/`dialogue.lines`/`dual.pairs`/`dual.shown` (the page-dependent part fails closed until task 16)/`lyric.has`/`parenthetical.count`, `source.*`; messages with `{line}`, `{name}`, `{found}`, `{expected}` placeholders, for example "Line 4 looks like a character cue but has no blank line above it".
- **Acceptance criteria**
  - Each check has pass and fail tests, a locator test (a line added above does not move what is checked) and a vacuity test (empty text never passes a check that `requires` elements).
  - `parse.noNewProblems` compares with `ctx.original`; `parse.clean` defaults to error plus warning; `parse.codes` absent and present both work.
  - A registry test lists every implemented name and asserts an unknown name or bad argument shape throws at registration or validation time, not at grade time.
  - `check-messages.test.js` (M's key-coverage idea): every `messageKey` the registry can emit exists in `en.json`; tasks 15 to 20 keep it green as they add checks.
- **Review focus**: closed vocabulary (names are the single source for `spec.js`); no DOM; messages are specific and located, never only "wrong".

## 15. FormatAndTitlePageChecks ✅
The format-layer lookalike heuristics and the title-page family. Traces to: app plan 5.4 (code table: format and lookalike rows), R7; content plan 4 and 01a items 3, 4; follow-ups C4, C5.

- **Depends on**: 14
- **Branch**: `feat/checks-format-titlepage`
- **Commit**: `feat(checks): add format code detectors and title page checks`
- **Files**: `J/checks/format.js` (`HEAD_NOT_RECOGNIZED`, `ACTION_AS_HEADING`, `CUE_LOWERCASE`, `CAPS_ACTION_AS_CUE`, `DIALOGUE_SPLIT`, `TRANS_NOT_FORCED`, `PAREN_AS_ACTION`; the parser-layer codes are re-exposed as checks), `J/checks/titlepage.js` (`titlepage.has/first/value/blankAfter`), `content/data/craft-words.yml` (the **sound-word list** and its first lists; task 19 extends it), `tests/js/checks-format.test.js`, fixtures `TF/fountain/format/`.
- **Steps**: define each lookalike narrowly (app plan 5.4), as severity `info` in the panel and gating only inside steps that name them; detection works in both directions (a true defect and a near miss each); every FIX defect in later content is also checked by `element.type`.
- **Acceptance criteria**
  - **Content plan follow-up C5:** `CAPS_ACTION_AS_CUE` is a hint; the sound-word list in `craft-words.yml` contains at least `BANG`, `CRASH`, `BOOM`, `SMASH`, `SILENCE` (a test asserts each); a sound-word cue whose dialogue reads as narration is detected, while `BANG!` as legitimate all-caps action inside an action block is not flagged as `CUE_NO_BLANK_BEFORE`. The documented rule for authors: a step about this defect **grades by `element.type`** (the line must become Action), never by the code alone.
  - **Content plan follow-up C4 (engine side, part 1):** a test runs the emitted set available so far (parser plus format plus model at error, warning and lookalike-info level, minus the fixed ignore list `TITLE_UNKNOWN_KEY`, `NOTE_IN_TITLE_PAGE`, `CUE_NO_DIALOGUE`, `DUAL_TOO_TALL`) over a six-code cp2-style start (`HEAD_NOT_RECOGNIZED`, `CUE_NO_BLANK_BEFORE`, `PAREN_UNCLOSED`, `CUE_BLANK_AFTER`, `CAPS_ACTION_AS_CUE`, `TRANS_NOT_FORCED`; all six are produced by tasks 9 to 15) and the m9-l3 s2 start (fixtures written for this repo from the content plan) and asserts exactly those sets: for m9-l3 s2 three codes here (`HEAD_NOT_RECOGNIZED` line 1, `CUE_NO_BLANK_BEFORE` line 4, `PAREN_AS_ACTION` line 7); `CHAT_STYLE_CUE` line 6 completes it in task 17, which owns the shared `emitted.js`.
  - `TRANS_NOT_FORCED` fires for `FADE OUT.` and `INTERCUT WITH:` without `>` and not for `CUT TO:` or a forced `>`.
  - Title-page checks cover `TITLE_KEY_NO_COLON`, `TITLE_VALUE_NOT_INDENTED`, the `TITLE_PAGE_SUSPECT` hazard and a real title page.
- **Review focus**: no false positives on legitimate scripts (lesson solutions in the tests); lookalikes are info by default; the sound-word list is data, not code.

## 16. StructureCharacterAndPageChecks
The remaining families: structure, characters, pages and scene numbers. Traces to: app plan 5.4 (structure, characters, pages, scene numbers rows), capstone criteria 1 to 7 (content plan 5).

- **Depends on**: 13, 14
- **Branch**: `feat/checks-structure-characters-pages`
- **Commit**: `feat(checks): add structure, character, page and scene number checks`
- **Files**: `J/checks/structure.js`, `J/checks/characters.js`, `J/checks/pages.js`, `J/checks/scenenumbers.js`, finish the page-dependent part of `dual.shown`; `tests/js/checks-structure.test.js`; `en.json` keys.
- **Steps**: implement `scenes.count`, `sections.count`, `synopses.count`, `note.has`, `note.wordsMax`, `boneyard.has`, `structure.has {intercut|montage|dual|vo|lyric|centered|pagebreak|scenenumbers}`, `structure.under`, `transitions.count`; `characters.speaking/introduced/consistent/distinct`; `pages.between` (fractional `stats.pages`), `pages.increased` (vs `original`), `pages.count` (whole); `scenenumbers.unique/sequence/present`.
- **Acceptance criteria**
  - Tests per check, including every capstone criterion 1 to 7 expressed as a rubric over a passing and a failing sample (an original sample capstone script in `TF/`), `pages.between 3 to 8` on a generated script, and `0.3 to 1.5` for the cp5 solution of about 0.35 page (01a finding 1).
  - `characters.introduced` fails on a lowercase first mention; `characters.consistent` fails on `SAM`/`SAMMY`; `scenenumbers.unique` reports the second occurrence.
- **Review focus**: page checks use the same `PageModel` as the screen; heuristics documented; no vacuous pass.

## 17. CleanupAndCompare
AI-output repair helpers and the element-sequence compare. Traces to: app plan 5.5 (`cleanup.js`, `compare.js`), 9.5 (compare summary), 14.4 item 5; content plan m9-l3, m9-l4.

- **Depends on**: 14, 15
- **Branch**: `feat/fountain-cleanup-compare`
- **Commit**: `feat(fountain): add ai output cleanup and element compare`
- **Files**: `J/fountain/cleanup.js` (`stripFences`, chatter removal before the first and after the last Fountain-looking line, `chatStyleCues` detecting `**MARA:** text` and `MARA: text` with a fix that rewrites them as cues, prose-summary detection, codes `CODE_FENCE`, `CHATTER`, `CHAT_STYLE_CUE`, `NO_HEADINGS`), `J/fountain/compare.js` (normalise whitespace, ignore boneyard, notes and scene numbers optional; LCS over `(type, normalizedText)`; scene-level hunks `{kind, sceneIndex, lines}`), `J/checks/emitted.js` (`emittedCodes(text, ctx)`: the compared set of app plan 4.6, every problem from parser, format, model and cleanup at error, warning and lookalike-info level minus the ignore list; the single function that task 23's lint, task 28's problems panel and the tests call), `tests/js/cleanup.test.js`, `tests/js/compare.test.js`, `tests/js/emitted.test.js`, `tests/js/codes-complete.test.js` (test-only samples; the course's `ai-output-samples` are authored in tasks 48 and 51).
- **Steps**: port the idea of M's `prescan.js` fence and chatter rules (not a Fountain parser); define the compare normalisation and hunks; make `CHAT_STYLE_CUE` complete the m9-l3 s2 emitted set of task 15.
- **Acceptance criteria**
  - Fence variants (with and without language, unclosed fence), chatter on both sides, chat-style cues with and without bold, prose-only summaries; cleanup never alters text between the first and last Fountain-looking line except the listed repairs.
  - Compare: identical scripts give no hunks; reordered scenes, an edited line and a removed scene give the right hunks; CRLF vs LF identical; scene-number and note options.
  - The m9-l3 s2 four-code set is complete through `emittedCodes` (`HEAD_NOT_RECOGNIZED`, `CUE_NO_BLANK_BEFORE`, `CHAT_STYLE_CUE`, `PAREN_AS_ACTION`) and the cp2 six-code set still holds.
  - `codes-complete.test.js`: the union of the code lists exported by parser, format, model, cleanup and paginator equals the content plan's 25 format codes plus the listed internal and cleanup codes, nothing missing, nothing extra.
- **Review focus**: cleanup is conservative (never drops script text); compare is pure and deterministic; both are used unchanged by the UI later.

## 18. ProjectOperationsAndChecks
Pure project operations and the `project.*` checks. Traces to: app plan 5.5 (`project.js`, `scene-numbers.js`, `title-page.js`), 5.4 (project checks), 8.2; content plan 8.1 to 8.5, cp8; M's `validators/book.js` lessons.

- **Depends on**: 16, 17
- **Branch**: `feat/fountain-project-ops-checks`
- **Commit**: `feat(fountain): add project operations and project checks`
- **Files**: `J/fountain/project.js` (`splitBySections(text, depth)`, `splitByScenes(text)`, `joinParts(parts)` keeping the first title page and dropping duplicates with one blank line between, `renumberScenes`, `stripSceneNumbers`, `setTitlePage`, `normalizeBlankLines`, `dedupeScenes`, `removeTransitions`; each returns `{text, report}`), `J/fountain/scene-numbers.js`, `J/fountain/title-page.js`, `J/checks/project.js` (`project.fileCount`, `scenesPreserved {originals}`, `compareEqual`, `titleOnlyInFirst`, `draftExists`, `draftDateChanged`, `exported`; it extends `ctx` with `project = {files:[{name,text}], drafts, exports}`), `tests/js/project.test.js`, `tests/js/checks-project.test.js`.
- **Steps**: operate on parse positions, not regexes on raw text; keep the file's end-of-line style and every byte they do not edit; learn from M's `book.js` (byte-preserving split and join, EOL preservation, no dropped stray comment blocks).
- **Acceptance criteria**
  - Round trip: split then join compares equal (`compare.js`); untouched text is byte for byte identical (a test hashes the unedited regions); CRLF and BOM files keep their style; a boneyard or note spanning a split point is not split inside it; renumber handles `#1A#` and `#I-1-A#`; duplicate title pages dropped on join; `setTitlePage` keeps unknown keys.
  - `project.scenesPreserved` collapses duplicates per `uniqueScenes`.
  - Adversarial: empty text, one scene, no headings, section depth beyond 3.
- **Review focus**: no data-loss path (every function returns a report of what moved); the same functions grade `PROJECT` and drive the manager UI.

## 19. CraftConvertTightenChecks
Coaching-only craft heuristics and the tighten/convert families. Traces to: app plan 5.4 (craft, tighten/convert rows), 4.5 (`tighten`, `convert`), content plan 4 (TIGHTEN token matching, craft list).

- **Depends on**: 12, 14
- **Branch**: `feat/checks-craft-convert-tighten`
- **Commit**: `feat(checks): add craft coaching, tighten and convert checks`
- **Files**: `J/checks/craft.js` (`craft.actionParagraph {maxRows: 4}`, `weSee`, `camera`, `unfilmable`, `parentheticals {ratio}`, `dialogueBlock {maxRows: 8}`, `cutTo`, `wordsPerLine`), `J/checks/tighten.js` (`tighten.limits`, `tighten.banned`, `tighten.required`, `convert.noProseVerbs`, `convert.factsKept`), extend `content/data/craft-words.yml` (we-see, camera words, unfilmable verbs, prose verbs; read through `ctx.data.craftWords`, so a check without the data fails closed with a clear message); "rendered lines" and paragraph rows come from the wrapping in `J/page/layout.js` and `paginate.js` (task 12), `tests/js/checks-craft.test.js`.
- **Steps**: word lists live in data; `tighten.banned` matches whole words, `tighten.required` matches as word prefixes (`sand` matches `sands`, `drip` matches `drips`, `rent` matches `Rent's`); limits gate only inside the step that states them; every `craft.*` check reports `coaching: true` in its result.
- **Acceptance criteria**
  - Tests for the prefix and whole-word matching examples; counts of words, lines and paragraph rows use the paginator's wrapped rows where the plan says "rendered lines"; `craft.*` never produces a gate (the rubric-level rejection of a `craft.*` item without `coaching: true` is tested in task 21).
  - `convert.factsKept` accepts token groups in any order.
- **Review focus**: coaching never gates; tuning is data-only; no taste judgements in messages.

## 20. RubricFeedbackMessagesProgressRules ✅
Port the grading glue and the lesson-completion rules. Traces to: app plan 3.4, 5.4 (`rubric.js`, `feedback.js`), 14.2.

- **Depends on**: 14
- **Branch**: `feat/validators-rubric-feedback-progress-rules`
- **Commit**: `feat(validators): add rubric, feedback, messages and progress rules`
- **Files**: `V/rubric.js` (150), `V/feedback.js` (235), `V/messages.js` (41), `V/progress-rules.js` (315); tests `tests/js/rubric.test.js`, `feedback.test.js`, `progress-rules.test.js`; `en.json` keys.
- **Steps**: port as built in M: pass rule (no `passAt`: every non-stretch, non-coaching item must pass; with `passAt` the `required` items gate and the weighted ratio reaches it, checkpoints 0.7; an empty rubric never passes); feedback assembly (per-defect list for `fix`, per-line tags for `tag`, per-criterion rows, escalating hint ladder, show-solution from 3 failed checks or on request, a reveal before a pass makes it `completed_with_help`); lesson completion (all required steps passed; skip after 3 failed checks is `completed_with_help`; optional steps are stretch; checkpoints gate the ring and badge, not unlocking; `unlockAll` for `--preview`; `unlock: sequential` policy from `course.yml`).
- **Acceptance criteria**
  - M's tests ported and green (including the all-six-badge rule that must not count help-finished lessons as clean, M session 8); "70% of weighted checks" with six equal weights means 5 of 6 (01a finding 8); a unit test for module opening (a module opens when the earlier module's lessons are done).
  - Coaching items never gate; stretch items never gate.
- **Review focus**: behaviour identical to M as built, not as planned; no music-specific names left.

## 21. SpecAndGraders
Build-time exercise spec validation and the pure graders. Traces to: app plan 4.5 (all of it), 5.5 (`spec.js`, `grade-project.js`), 9.6, 14.2; content plan 4.

- **Depends on**: 15, 16, 18, 19, 20
- **Branch**: `feat/validators-spec-and-graders`
- **Commit**: `feat(validators): add exercise spec validation and graders`
- **Files**: `V/spec.js` (port and shrink M's 762 lines), `V/grade-choice.js` (207), `V/grade-edit.js` (332, uses the new registry), `V/grade-project.js` (new), `V/index.js` (85), tests `tests/js/spec.test.js`, `grade-*.test.js`.
- **Steps**: validate the 14 types and their per-type fields (4.5): common fields, `read` requires `alt` and `evidence` per correct option, `fix` 1 to 6 defects with `check`, `fill` blanks, `board` constraints, `project` rubric with `project.*` checks, `tighten` limits; checks and argument shapes looked up in the registry; **`prompt` steps reject `requiredItems` and `passAt`**; `craft.*` items in a rubric must carry `coaching: true`; `needsTwoSpaceLines`; `kind` front matter values (`lesson`, `checkpoint`, `capstone`); `onePage`, `expect` and `src=` fence attributes; `grade-edit` runs `parse.noNewProblems` for `fix`.
- **Acceptance criteria**
  - A typo in a check name or argument fails validation with a located message; `read` without `alt`, a correct option without `evidence` and a `prompt` with `passAt` each fail; a `craft` item without `coaching: true` fails; `fix` with 0 or 7 defects fails.
  - Graders: a `fix` passes only when every defect check passes and no new problem appears; `compareToSolution` rejects valid alternative fixes only when it should (M task 37 lesson); `live` without a goal passes on a detected change plus acknowledgement; `write` never passes on an empty rubric.
- **Review focus**: closed vocabulary comes from the registry only; nothing gates on taste; error messages name the file, id and field.

## 22. ContentCompiler
Markdown + YAML + fenced exercise blocks compiled to JSON, whitespace preserving. Traces to: app plan 4.1 to 4.4, 14.3; content plan 6; follow-up C6.

- **Depends on**: 21
- **Branch**: `feat/content-compiler`
- **Commit**: `feat(content): add the content compiler`
- **Files**: `tools/content-build.mjs` (replaces the stub), `tools/lib/compile.mjs` (port of M's 652 lines), `tools/lib/run-lint.mjs` hook (build runs lint first and writes only when clean; a no-op until task 23 fills it), `tests/js/content-compiler.test.js`, `tests/js/fixtures/content-min/` (a tiny course: one module, one lesson with `qc`, a fountain example, a table, a two-space line).
- **Steps**: port; ```` ```fountain ```` fences with info-string attributes (`fragment`, `expect=`, `onePage=false`, `src=<example>`) read; `exercise` YAML blocks; `{{genre}}`/`{{hero}}` tokens only where allowed; compile `course.yml`, lessons, glossary, prompt checklist, `craft-words.json`, cheat sheets, `samples/*.json`, `projects/<fixture>.json` (`{files:[{name,text}]}`), `examples/<name>.json` (`{text}`) and `stories/<name>.json` (`{text}`); every data file is optional (absent until its owner task lands) and `content/` without a `course.yml` prints "no course yet" and exits 0 without writing, so `main` stays green between tasks 22 and 36; the compiled data is also reachable by `kind` and name for the loader of task 29; `manifest.json` with `contentVersion` hash; `--src`/`--out` flags (a mistyped `--src` must not wipe the output, `--out` cleanup only deletes files the compiler wrote: M task 16 lessons); `markdown-it` with `html:false`.
- **Acceptance criteria**
  - **Content plan follow-up C6:** the compiler **rejects** any Markdown table whose delimiter row carries alignment colons (`:---`, `:---:`, `---:`) with a located error, and a test asserts no compiled HTML contains `style=`.
  - Whitespace rule (content plan A2): fence text is kept byte for byte (LF; CRLF source normalised; trailing spaces not trimmed); a test shows a line of exactly two spaces survives compile; a `needsTwoSpaceLines: true` exercise whose text has none fails.
  - The tree shape of app plan 4.2 compiles; links other than `#/...` rejected; raw HTML rejected.
  - Mistyped `--src` leaves the previous output intact; `--write-snapshot` cannot silently drop ids (snapshot test).
- **Review focus**: destructive paths on `--out`; fence byte fidelity; deterministic `contentVersion`.

## 23. ContentLint
The lint of app plan 4.6, with the C2, C3, C4 and C6 gates. Traces to: app plan 4.6 (all rows), 14.3, 14.4 items 8 and 10; follow-ups C2, C3, C4, C6.

- **Depends on**: 13, 17, 22
- **Branch**: `feat/content-lint`
- **Commit**: `feat(content): add content lint with fountain checks`
- **Files**: `tools/content-lint.mjs` (flags `--src <dir>` so the dev courses of tasks 29 to 34, 45 and 48 can be linted; default `content/`), `tools/lib/lint.mjs` (port of M's 359 lines; exports `lintCourse(dir)` for tests; the compared emitted set comes from `J/checks/emitted.js` of task 17; lint passes `ctx.data` from the compiled word lists; a `content/` without `course.yml` is a pass; `prereqs[]` must resolve once a course exists), `tests/js/content-lint.test.js`, `tests/js/fixtures/content-bad/` (a fixture per rule), the manifest-snapshot mechanism (one file per module, `--write-snapshot` never drops ids), `content-lint-report.json` (git-ignored; records `ENGINE_VERSION` of parser and paginator).
- **Steps**: implement each row of the 4.6 table: front matter and spec; structure (interleave rule, 1 exercise per 3 key points, no raw HTML); every Fountain text parses (zero errors and format warnings unless `expect:`); heading-first and caps rules unless `fragment`; solutions pass and starts fail; READ (`alt`, evidence); whitespace (two-space lines, no CRLF, no tabs except `tabs: true`); page sanity with the real paginator; prompt samples classification; reference overlap (12 words, only where `.reference_material/` exists, silent skip in CI); accessibility; no `style=` or `<style>`; personalization tokens; URL scan of built assets and content (outside an allowlist); report and exit code.
- **Acceptance criteria**
  - **C4 (lint side):** for a `fix` start the compared emitted set equals the step's `expect:` exactly (every problem at error, warning and lookalike-info level minus the fixed ignore list); a missing or extra code is an error and the **diff report is a gate** (printed per file and step, and in the JSON report); a solution must emit none. Tested with a start that over-emits and one that under-emits.
  - **C2 (lint side):** a `src=examples/split-speech` fence (`onePage:false`) is checked by the real paginator at 54 body rows: its page model must contain a `(MORE)` row and a `(CONT'D)` row, and `(CONT'D)` must be at the top of page 2; a fixture that fits one page fails; a one-page example that spills over fails (`onePage:true` default).
  - **C3 (lint side):** every `evidence` string occurs in `alt` (case-insensitive); a READ step whose correct option has no evidence, or whose evidence is absent from `alt`, fails.
  - **C6 (lint side):** no `style=`/`<style>` and no alignment marker survives into compiled HTML.
  - A fixture with `needsTwoSpaceLines` but trimmed text fails; `npm run content:lint` is green on the repo's `content/` as it stands.
- **Review focus**: lint and runtime import the same engine modules so they cannot disagree; the report is stable and diffable; destructive options cannot wipe content. Size note: if over about 1,500 lines, split the Fountain-specific rules (C2, C3, C4, whitespace, page sanity) from the structural ones and say so in the PR.

## 24. TableReadEngine ✅
Pure table-read logic: turns, voice assignment, reader state machine, highlight mapping. Traces to: app plan 6 (Design, Tests), R3, R4, 2.1 (speech injection); review 02a finding 12.

- **Depends on**: 11
- **Branch**: `feat/tableread-engine`
- **Commit**: `feat(tableread): add turns, voice assignment and reader state machine`
- **Files**: `J/tableread/turns.js`, `voices.js`, `reader.js`, `highlight.js` (pure mapping from reader events to source and page positions; the DOM and CSS Custom Highlight use come in task 37), `tests/js/fake-speech.js`, `tests/js/tableread-turns.test.js`, `tableread-voices.test.js`, `tableread-reader.test.js`.
- **Steps**: `scriptToTurns` (one utterance per speaker turn; narrator reads headings as spoken text with `INT.` to "Interior." and ` - DAY` to " Day.", and action; not by default transitions, parentheticals, sections, synopses, notes, boneyard, scene numbers, title page except "Title. By Author."; a spoken substitution maps its whole span to the whole source span; dual pairs left then right; very long action split at sentence ends, about 220 characters); `pickVoices` (`localService === true` and `lang` starting `en`, sorted by name) and `assign` (narrator `voices[0]` at 1.0/1.0; characters by FNV-1a hash of the normalised name with linear probing over `voices x [(1.0,1.0),(1.1,0.8),(0.92,1.25)]` skipping the narrator's, in order of first appearance, round-robin reuse beyond the combos; the combo list is one constant); `createReader({synth, UtteranceCtor, getVoices, onEvent})` (states `idle|loading|speaking|paused|stopped|done|unavailable|error`, **run token** so stale handlers are ignored, `interrupted` and `canceled` are normal stops, any other error ends in `error` with the text alternative and never retries, immediate `getVoices()` then `voiceschanged` or a 1.5 s poll, repeated `voiceschanged` re-picks voices between runs only, recovery from `unavailable`, `charLength` 0 highlights to the next whitespace, `sentence` events ignored, `start/pause/resume/stop/seek`, rate multiplier).
- **Acceptance criteria**
  - A fake `speechSynthesis` (queue, `speak`, `cancel` firing `error:'interrupted'`, `pause/resume`, scripted `word` boundaries, delayed and repeated `voiceschanged`, empty list, only a Portuguese voice, non-local voices) drives: ordering; **cancel race (a stale `end` after `cancel()` never advances the reader)**; pause/resume; no-voice fallback and recovery; boundary to source mapping including inside a substituted heading; seek; text change and route change stop the run; one-voice and zero-voice cases.
  - Golden assignment tests: the same script and voice set give the same assignment; adding a character that first appears **later** does not change earlier assignments (an earlier new speaker may displace one; the test documents both).
  - No network use, no DOM; `synth` is injected.
- **Review focus**: async-race probes (stale events, double `start`, `voiceschanged` mid-run); the reader never assumes voice names.

## 25. FrontendShellFoundation ✅
App shell, tokens, bridge, bridge mock, core utilities, router. Traces to: app plan 3.3, 9.1, 9.8, 10, 14.2 (shell rows), R9.

- **Depends on**: 3, 7
- **Branch**: `feat/frontend-shell`
- **Commit**: `feat(shell): add the app shell, bridge and theme foundation`
- **Files**: `A/index.html` (no inline style or script), `A/app.css` (sets `user-select: none` on UI chrome such as nav, buttons and toolbars, and leaves lesson text, the editor and the page selectable; this replaces pywebview's injected rule, owner decision 2026-12-18 recorded in task 8), `A/tokens.css` (M's palette, contrast-tested; fixed paper and ink tokens that do **not** change with the theme), `A/icon.svg`, `A/fonts/` (Plus Jakarta Sans variable and `OFL.txt`; Courier Prime arrives in task 27), `J/bridge.js`, `J/bridge-mock.js` (flags `?mock=1`, `?readonly=1`, `?cancel=1`; in-memory workspace; mirrors the validation of `progress.py`, `workspace.py`, `Settings.apply`), `J/core/{util,dom,store,i18n,motion}.js` (no abc engine), `J/shell/{app,nav,router,home,views,confirm,unsaved,shortcuts-help,shortcuts-model,progress-notice}.js` (skeleton views), `J/components/{dialog,toast}.js`, `A/strings/en.json`, `tools/smoke-cdp.mjs` (port, headless Edge; fails on console errors **and on any `securitypolicyviolation`**; starts its own server and Edge, prints their PIDs and stops only those; exposed as `npm run smoke`, run by the reviewer, not part of CI), `tools/a11y-contrast.mjs` (port; paper/ink pair added), tests `tests/js/{i18n,router,bridge-mock,bridge-mock-rules,a11y-static,contrast,shell-assets}.test.js`.
- **Steps**: port; the routes of app plan 3.3 (`#/home`, `#/lesson/<id>/<step>`, `#/sandbox`, `#/library`, `#/project/<name>`, `#/prompts`, `#/cheatsheet`, `#/settings`); a global `securitypolicyviolation` listener reporting through `log_client_error` (name and directive only, never text); a static test greps shipped JS and HTML for `setAttribute('style'`, `style="`, `cssText`, `<style` and for `innerHTML` outside the compiled-lesson renderer; the mock test compares its method list with `tests/js/fixtures/api-methods.json`.
- **Acceptance criteria**
  - The shell loads under the strict CSP in the smoke run with zero console errors and zero CSP violations; theme `auto|light|dark` switches; the paper token is identical in both themes (contrast pairs tested: paper/ink, read-along highlight, problem markers on white in both themes).
  - Router, i18n key coverage, mock rules and the static greps pass; `?mock=1` works in a normal browser.
  - Manual (PR note): `uv run fountscreen --preview` shows the shell with the "course not built" notice (or, with a course built by the recipe of task 29, the home) and the log has no CSP report. Task 25 owns `A/index.html` (see task 8's note about the placeholder).
- **Review focus**: no inline styles anywhere; the mock mirrors the real validation; one primary action per view (M session 8 lesson) with a test that counts them.

## 26. EditorAndProblemMarkers ✅
The Fountain text editor. Traces to: app plan 9.3, 4.3 (whitespace rule), 14.2 (`editor.js`, `editor-model.js`); content plan A2.

- **Depends on**: 9, 25
- **Branch**: `feat/editor-problem-markers`
- **Commit**: `feat(editor): add the fountain editor with problem markers`
- **Files**: `J/editor/editor.js` (port of 435 lines), `J/editor/editor-model.js` (port of 336), `A/app.css` block, `tests/js/editor-pure.test.js`, `en.json` namespace `editor.*`.
- **Steps**: textarea plus line gutter; Tab inserts spaces via `execCommand` for undo (Esc then Tab or Ctrl+M moves focus: WCAG 2.1.2); `lockedLines`; **problem markers** from parser, format checks and cleanup (a pure input array in the model); a visible marker for lines holding only spaces and an optional show-whitespace mode; a title-page block marker in the gutter; wrap on by default; auto-indent off; no smart typography; shortcuts Ctrl+Enter (check), Ctrl+S, Ctrl+B/I/U wrap selection in `**`, `*`, `_` only if it does not break a marker, Ctrl+/ toggles `[[note]]` on the selected lines, Ctrl+Shift+Enter inserts `===`; 120 ms debounce, **generation numbers** so a result older than the newest is dropped, and a synchronous run on Check and Save; a warning above 500 KB.
- **Acceptance criteria**
  - Model tests: the whitespace-only-line marker (a two-space line is marked, an empty line is not), locked lines refuse edits, wrap-selection refuses to break a marker, the generation logic drops a stale result, a Check pressed while a debounced run is pending grades the **current** text (async-race test).
  - The editor receives problem ranges only through the model input; it never imports a check.
- **Review focus**: caret and undo behaviour; the two-space marker; no `innerHTML`; reading never steals focus.

## 27. PagePreviewRenderer
The DOM renderer of the `PageModel` and the page styles. Traces to: app plan 9.2, 5.3 (Output), 10 (CSP rule for own code), 14.2; review 02a finding 20 (fonts, mime types).

- **Depends on**: 13, 25
- **Branch**: `feat/page-preview-renderer`
- **Commit**: `feat(page): add the page preview renderer`
- **Files**: `J/page/render.js`, `J/components/page-view.js`, `A/page.css` (all 85 `col-0`..`col-84` classes, **generated** by `tools/gen-page-css.mjs` between marker comments and committed; a test regenerates them in memory and compares; paper and ink tokens, highlight styles), `A/fonts/CourierPrime-{Regular,Bold,Italic,BoldItalic}.ttf` (**TTF as shipped upstream**, decided: no conversion step and no conversion tool; `.woff2` stays registered in the server only because task 3 already does so) with `OFL.txt`, `THIRD-PARTY-NOTICES.md` entries, `tests/js/page-render.test.js` (DOM-free where possible, with a small DOM stub), `en.json` namespace `page.*`.
- **Steps**: each page a `section` with `aria-label="Page N"`, each element a block, each row a block-level `span` with `white-space: pre`; rows positioned by classes only (right-aligned rows converted to a left column with `col - text.length`); bold, italic and underline as classes on run spans; the title page always sheet 0 labelled "Title page"; dual dialogue as two columns; notes optional and boxed and labelled "Note"; `(MORE)` and `(CONT'D)` muted; zoom 0.6 to 1.6 and "fit width" through custom properties set with `el.style.setProperty`; semantic DOM; click a page row to jump to its source line and `rowsForLine(model, line)` for caret to page; read-along highlight through the **CSS Custom Highlight API** with a row-class fallback (the reader hookup is task 37); the page stays white paper with black ink in both themes.
- **Acceptance criteria**
  - Tests: every `PageModel` row becomes exactly one row element with the right class; the 85 classes exist; no `style=` attribute is ever produced (a DOM-stub test walks the output); a right-aligned row lands in the right column; the server serves the fonts with the right mime type (task 3 test extended).
  - Smoke run (`npm run smoke`) in headless Edge under the strict CSP: page renders, fonts load (`document.fonts.check`), no violation; the script measures `getBoundingClientRect().left` of a heading, cue, dialogue, parenthetical and transition row and asserts each equals its column times the measured cell width within 1 px (the standard indents, checkable by command); the reviewer may also look at a screenshot.
- **Review focus**: nothing inline; the renderer holds no layout knowledge besides the model; accessibility of the page (the editor text is the accessible equivalent).

## 28. WorkbenchComponent
Editor plus page plus stats, problems and navigator. Traces to: app plan 9.1, 9.2, 14.2 (`workbench.js`, `example-block.js`).

- **Depends on**: 15, 17, 26, 27
- **Branch**: `feat/workbench-component`
- **Commit**: `feat(editor): add the workbench with page, problems and navigator`
- **Files**: `J/components/workbench.js` (port of 453) and `workbench-model.js` (124), `J/components/{navigator,problems-panel,stats-bar,example-block,diff}.js` (`diff.js` is a port of M's 59 lines rendering `compare.js` hunks and a plain line diff; it moves here from task 45 because tasks 32 (`live`), 45 and 49 all use it), tests `tests/js/workbench-model.test.js`, `example-block.test.js`, `en.json` namespace `workbench.*`.
- **Steps**: two panes with a splitter; editor left and page right; stats bar (`4.6 pages, about 5 min (estimate)`, scenes, characters, problem count); problems panel (errors and warnings by default, info on a toggle; click jumps to the line; the same codes the checks use); navigator drawer (Title page with its chip, Scenes with page, Characters with variant warning, Outline); narrow windows stack with Edit | Page tabs, minimum 640 x 420; two-way linking; `example-block.js` raw text left and page right for read-only fences, with a `onePage:false` flag and a `src=` loader taken as an injected `loadExample(name)` function (task 29 wires it to the compiled `examples/<name>.json`); problems come from `emittedCodes` of task 17; keep the root-scoped shortcuts and the rule that a lesson workbench must not swallow the shell's Ctrl+Enter; parse, model and paginate on the debounce with generation numbers.
- **Acceptance criteria**
  - Pure model tests: problems panel filtering and ordering, stats text, navigator tree from a script, stale-generation drop, the estimate wording says "estimate".
  - Headless smoke: type text, the page and counts update, a problem appears and clicking it moves the caret; no CSP violation.
- **Review focus**: one derived-state pipeline (parse, model, paginate, problems) shared with the checks; races between typing and Check.

## 29. LessonRuntimeAndExerciseEngine
Lesson loader and view, step runner, exercise engine, feedback panel. Traces to: app plan 3.3, 3.4, 9.4, 14.2 (`lesson/*`, `exercises/engine.js`, `feedback-panel.js`).

- **Depends on**: 20, 21, 22, 28
- **Branch**: `feat/lesson-runtime-exercise-engine`
- **Commit**: `feat(lesson): add lesson runtime and exercise engine`
- **Files**: `J/lesson/{loader,lesson-view,lesson-model,step-runner,sessions}.js`, `J/exercises/{engine,feedback-panel,mock,index,builtin}.js`, `tests/js/{engine,lesson-runtime}.test.js`, `tests/js/fixtures/content-lesson/` (a dev course used by later widget tasks as their base), a documented **check course** recipe: `npm run content:build -- --src <dev course> --out <folder>` then `uv run fountscreen --preview --content-dir <folder>`.
- **Steps**: port; the loader exposes `loadData(kind, name)` for `examples`, `stories`, `projects` and `samples` and wires the example block's `src=` loader; `ctx` carries the progress and personalization calls (backed by the real client in task 30, by a mock here); widgets mount through `mount(el, spec, ctx) -> {getAnswer, reset, destroy}`; every step has Run, Reset, Hint, Check, Show solution (after 3 failed checks or on request), Skip with help; no timers or streaks; example blocks render raw text plus page; tokens `{{genre}}`, `{{hero}}`; drafts of long `WRITE` steps kept in session memory and flagged unsaved (M task 42 lesson); a step wedged by leaving mid-check and a widget mount failure must not disable Next (M task 22 lessons).
- **Acceptance criteria**
  - Tests: a step passes and persists through the progress client mock; show-solution rule and `completed_with_help`; leaving mid-check releases the step; a widget that throws on mount shows an error panel and Next still works; stale check results after navigation are dropped (async-race test); registering a widget type is one line.
- **Review focus**: destructive and async paths (leave mid-check, double Check, rapid Next); no learner text in logs.

## 30. ProgressWiringHomeAndSettings
Progress client, home, progress map, settings. Traces to: app plan 3.3, 8.3, 8.4, 9.1, 9.5 (Settings), 14.2.

- **Depends on**: 7, 29
- **Branch**: `feat/progress-home-settings`
- **Commit**: `feat(shell): wire progress, home and settings`
- **Files**: `J/shell/{progress-client,home-model,progress-map,settings}.js`, `J/shell/home.js` finish, `tests/js/{progress-client,home-model,settings-model}.test.js`, `en.json` namespaces `home.*`, `settings.*`.
- **Steps**: progress client with debounced 500 ms writes flushed on close and a retry queue (a failed op is retried, M task 23 lesson); the home screen with outcome summary O1 to O7; the progress map; personalization (genre, hero); settings fields of 8.3 that exist so far (theme, zoom, page options, editor options, workspace folder, reset progress with scopes; table-read, PDF paper and Claude key controls are added by tasks 37, 44 and 50 in their own namespaces); `--preview` banner; the persistent notice.
- **Acceptance criteria**
  - Tests: unlock rules from `progress-rules` through the client; a failing write is retried and then surfaced; reset confirms and keeps a safety copy; settings changes validate through the mock rules; the home outcome list maps O1 to O7.
  - Manual (PR note): `uv run fountscreen --preview --content-dir <built content-lesson dev course>` shows the home and settings (no real course exists yet); the log has no CSP report.
- **Review focus**: no lost progress on close; notices persist until dismissed.

## 31. ExerciseTypesChoiceGroup
`qc`, `match` and `order` widgets. Traces to: app plan 4.5 (qc, match, order), 9.4, 9.7; own dev course `content-choice`.

- **Depends on**: 23, 29
- **Branch**: `feat/exercise-choice-group`
- **Commit**: `feat(exercises): add qc, match and order widgets`
- **Files**: `J/exercises/types/{qc,match,order}.js`, `J/components/dnd.js` (port of 186), `tests/js/fixtures/content-choice/`, `tests/js/{qc,match,order}.test.js`, `en.json` namespace `ex.choice.*`, one CSS block.
- **Steps**: port M's widgets; `qc` single, multi and preference modes (preference stores `genre` or `hero` and always passes); keyboard modes for `match` and `order`; `order` names the first wrong position; per-option explanations on feedback.
- **Acceptance criteria**: widget model tests; keyboard-only completion of `match` and `order` (no drag required); preference mode persists; the dev course lints and compiles; the check-course recipe is in the PR.
- **Review focus**: accessibility (keyboard, announce), no colour-only feedback, no touching the shared fixture or snapshot (own dev course).

## 32. ExerciseTypesEditingGroup
`fill`, `fix`, `live`, `write` widgets. Traces to: app plan 4.5, 9.4, 14.2; content plan 4 (behaviour rules); own dev course `content-edit`.

- **Depends on**: 23, 29
- **Branch**: `feat/exercise-editing-group`
- **Commit**: `feat(exercises): add fill, fix, live and write widgets`
- **Files**: `J/exercises/types/{fill,fix,live,write}.js`, `edit-common.js`, `edit-types.js`, `tests/js/fixtures/content-edit/`, `tests/js/{fill,fix,live,write}.test.js`, `en.json` namespace `ex.edit.*`, one CSS block.
- **Steps**: `fill` blanks `@{b1}` with accept sets, regex and choices (case never normalised for forced names such as `McKAY`), the filled template must parse; `fix` shows the defective text with problem markers **hidden until Check**, a defect list with fixed and remaining defects, a hint ladder naming first the line then the code message; `live` shows a diff against the start and the page change; `write` runs the rubric with per-criterion rows, `lockedLines`, coaching and stretch items; `compareToSolution`; the page and counts sit next to the editor.
- **Acceptance criteria**
  - Pure tests on the grader glue: a `fix` start fails, its solution passes, an equivalent alternative fix passes, a fix that introduces a new problem fails; a `write` with an empty text never passes; a `live` without a goal passes on a detected change; a fill answer that does not parse fails its template check.
  - Async: Check on a stale draft grades the current text (generation test); a long draft is kept when leaving and flagged unsaved.
  - The dev course covers all four types and lints.
- **Review focus**: valid alternative answers are not rejected (M task 37 lesson); locators `{text, nth}` survive an added line above; hidden markers do not leak through the gutter.

## 33. TagReadAndConvertExercises
`tag`, `read` (text alternative and evidence; audio is added in task 37) and `convert`. Traces to: app plan 4.5 (tag, read, convert), 9.4; follow-up C3 (engine side); own dev course `content-tag`.

- **Depends on**: 19, 23, 32
- **Branch**: `feat/exercise-tag-read-convert`
- **Commit**: `feat(exercises): add tag, read and convert widgets`
- **Files**: `J/exercises/types/{tag,read,convert}.js`, `J/components/read-along.js` (the always-visible read-along text with speaker labels and the narrator colour, scrolling to a highlighted turn), `tests/js/fixtures/content-tag/`, `tests/js/{tag,read,convert}.test.js`, `en.json` namespace `ex.tag.*`.
- **Steps**: `tag` is a per-line native `<select>` list (no drag), wrong lines highlighted with the right type, `answer` override map; `read` shows the read-along text first and is answerable from the text alone, the question is a `qc` body whose correct options carry `evidence` anchors, the evidence lines are highlighted on feedback, no audio dependency (the Play control is injected later by task 37 through a slot); `convert` shows live counts next to the editor and grades a rubric (element types present, key facts as token sets, banned prose words).
- **Acceptance criteria**
  - `read` is fully answerable with audio absent; **C3:** a correct option without an `evidence` string that occurs in `alt` is rejected by `spec.js`, and the widget highlights the evidence line on feedback (test); `tag` is compared with the parser's types with overrides honoured and the native select reachable by keyboard; `convert` passes only when all required rubric items pass.
  - The dev course lints.
- **Review focus**: text alternative sufficiency; the `tag` answer key derives from the parser, not a hand-typed list; no colour-only marking.

## 34. TightenAndBoardExercises
`tighten` and `board` widgets. Traces to: app plan 4.5 (tighten, board), 9.4; own dev course `content-tighten`.

- **Depends on**: 19, 23, 32
- **Branch**: `feat/exercise-tighten-board`
- **Commit**: `feat(exercises): add tighten and board widgets`
- **Files**: `J/exercises/types/{tighten,board}.js`, `J/components/beat-board.js`, `tests/js/fixtures/content-tighten/`, `tests/js/{tighten,board}.test.js`, `en.json` namespace `ex.tighten.*`, one CSS block.
- **Steps**: `tighten` shows counts live (words, lines, paragraph rows), the failing phrase, `scope: all|action|dialogue|{scene:n}`, limits gate only inside the step that states them; `board` is cards plus lane buttons (select a card, press a lane; drag as an extra), constraints `{card,in}`, `{before,after}`, `{card,between}`, names the card that breaks one; keyboard mode; `fromStory: <id>` builds one card per `=` synopsis of a compiled `stories/<id>.json` through a pure `cardsFromStory(text)` (used by module 7).
- **Acceptance criteria**: banned phrases whole word and required tokens as prefixes shown in the failure message; a board solved by keyboard only; a constraint failure names the card; an unsolvable board spec is rejected by `spec.js` or the lint (M task 30 lesson); the dev course lints.
- **Review focus**: counts equal the paginator's wrapped rows where "rendered lines" is stated; keyboard parity.

## 35. SandboxAndScriptLibrary
Free sandbox, My Scripts, save-to-script. Traces to: app plan 9.5 (Sandbox, My Scripts), 8.5 (autosave, lost update), 14.2.

- **Depends on**: 28, 30
- **Branch**: `feat/sandbox-script-library`
- **Commit**: `feat(tools): add the sandbox and script library`
- **Files**: `J/tools/{sandbox,sandbox-model,script-library}.js`, `J/exercises/save-to-script.js`, `tests/js/{sandbox-model,script-library}.test.js`, `en.json` namespaces `sandbox.*`, `library.*`.
- **Steps**: sandbox with New, Open from My Scripts, Save, Save as, Import (native dialog), Export (`export_dialog`), a template picker (blank, scene, short-film skeleton), a cheat sheet panel hook; autosave draft through the `autosave_*` bridge methods of task 7 (restored after a crash with a notice, deleted on save and discard); the **conflict dialog** (Reload, Save as copy, Overwrite); My Scripts list (title from the title page, pages, modified time; Rename, Duplicate, Delete to trash, Import, Reveal, Convert to project); the shell unsaved flag; `save-to-script.js` for m1-l3, m5 and m10.
- **Acceptance criteria**
  - Model tests: a stale `base` shows the conflict flow and Overwrite is an explicit second call; autosave restore and removal; Convert to project confirms; a queued Ctrl+S cannot write text the learner discarded (M task 26 lesson, async test); `choose_workspace` blocked while unsaved.
  - Manual (PR note): `uv run fountscreen --preview --content-dir <built content-lesson dev course>`, open the sandbox, create and save a script, edit the file in Notepad, save again and see the conflict dialog.
- **Review focus**: lost-update protection end to end; no data loss on discard; names and collisions shown to the learner.

## 36. FirstVerticalSliceModule1
Course skeleton and Module 1 (3 lessons), the first real content. Traces to: content plan 3 (Module 1), 2, 5, 6, 8; app plan 4.2 to 4.6; follow-up C3 (m1-l1 s1).

- **Depends on**: 23, 31, 32, 33, 35
- **Branch**: `feat/content-module-1`
- **Commit**: `feat(content): add the course skeleton and module 1`
- **Files**: `content/course.yml` (ten modules, titles, minutes, `unlock: sequential`, token defaults `genre: drama`, `hero: Alex`), `content/m01-orientation/{01-what-a-screenplay-is,02-anatomy-of-a-fountain-file,03-your-first-scene}.md` (ids `m1-l1` to `m1-l3`), `content/data/glossary.yml` (module 1 terms), `content/data/cheatsheets/m01.md`, `J/tools/{cheatsheet,cheatsheet-model}.js` (port of M's 124 and 39 lines: the `#/cheatsheet` view and the sandbox panel hook; reflowing), the manifest snapshot fixture (one file per module under `tests/js/fixtures/content-snapshot/` so content tasks do not collide), `tests/js/content-m01.test.js` (ported pattern; each later content task adds its own `content-mNN.test.js`).
- **Steps**: author each lesson (key point, then step, at most 3 consecutive non-interactive blocks): m1-l1 (`READ`, `QC`, genre preference), m1-l2 (`TAG`, `MATCH`, `QC`), m1-l3 (`LIVE`, `WRITE`, `LIVE`; "Save to My Scripts"). The content plan snippets are the starting point and are linted.
- **Acceptance criteria**
  - `npm run content:lint` and `content:build` green; solutions pass and starts fail; the lessons are reachable in `uv run fountscreen --preview` (verified with `evaluateProgress(manifest, emptySnapshot, {unlockAll:true})` on the built manifest before the owner check).
  - **C3:** the m1-l1 s1 `READ` step has an `alt` read-along and an `evidence` string on each correct option that occurs in `alt`.
  - The m1-l3 `WRITE` rubric is objective (heading, action, one dialogue exchange, page estimate); the "about 1/3 of a page" claim is a general question (01a finding 19).
  - Manual (PR note): complete Module 1 in the app; the page and page estimate update live.
- **Review focus**: concision and tone; terms taught with their Fountain spelling in one breath; ids stable; nothing quoted from `.reference_material`.

## 37. TableReadControlsAndListeningCheck
Read controls over the engine, wired into the workbench, sandbox and `read` widget, plus the by-ear pitch check. Traces to: app plan 6 (UI, Settings, Manual check), 9.7, R3; review 02a verification item 2.

- **Depends on**: 24, 33, 36
- **Branch**: `feat/tableread-controls`
- **Commit**: `feat(tableread): add read controls and wire the table read`
- **Files**: `J/components/read-controls.js`, extend `J/tableread/highlight.js` with the DOM side (CSS Custom Highlight for the page, a gutter line class and scroll-into-view for the source, never a textarea selection; row class fallback), wire into `workbench`, `sandbox` and the `read` widget through its slot, `page.css` `::highlight(read)` block, settings `tableread {enabled, rate, narrator, read_headings}` in the settings panel, `tests/js/read-controls.test.js`, `en.json` namespace `tableread.*`.
- **Steps**: Play/Pause, Stop, speed 0.75 to 1.5, "start from here" (a page row or the caret line), Narrator and Voices toggles, a read-along list with speaker labels, live announcements per turn (never per word), reduced motion (no smooth scroll); `speechSynthesis.cancel()` on route change, window close, `READ` step unmount and text change; the "few voices installed" and "No offline English voice is installed. Read the script below; this step works without sound." messages (no URL).
- **Acceptance criteria**
  - Tests with the fake synth: controls reflect reader state; leaving a `READ` step mid-speech cancels and a stale `end` does nothing; `enabled:false` hides the controls but `READ` steps still show `alt`.
  - **Manual by-ear check (verification item 2 of review 02a; `--preview`, m1-l1 and the sandbox with a three-speaker script):** (1) with the owner's installed voices, do two characters sound different when only the pitch differs? (2) is rate variation audible? (3) does the highlight follow the voice? Results are recorded in the PR and the checkpoint. **If pitch variation is inaudible, the combos fall back to rate-only in the same PR** (one constant in `voices.js`, tests updated) and the PR says so.
  - The numbered steps for the owner are written in the PR. **Exception to the merge policy:** the session does not merge this PR until the owner has reported the by-ear verdict, because the result can change the code in the same PR; everything else about the policy applies.
- **Review focus**: no focus stealing or caret movement while reading; the reader never advances after cancel; the text alternative is always visible.

## 38. ContentModule2ThePage
Module 2 (6 lessons) and Checkpoint 2. Traces to: content plan 3 (Module 2), 4 (code table); follow-ups C4, C5.

- **Depends on**: 36
- **Branch**: `feat/content-module-2`
- **Commit**: `feat(content): add module 2 the screenplay page`
- **Files**: `content/m02-page/{01-why-the-page-looks-like-this,02-scene-headings,03-action,04-cues-and-dialogue,05-parentheticals-and-transitions,06-blank-line-rules}.md`, `checkpoint.md` (`m2-l1`..`m2-l6`, `m2-cp`), glossary terms, `content/data/cheatsheets/m02.md`, snapshot update, `tests/js/content-m02.test.js`.
- **Steps**: author per the content plan; all FIX, FILL, LIVE, MATCH, QC, TAG and WRITE steps with `{text, nth}` locators.
- **Acceptance criteria**
  - Lint green; solutions pass and starts fail; **C4:** every FIX start (m2-l6 and the six-defect cp2 included) emits exactly the codes its `expect:` names (the lint diff report is empty); m2-l2 s2 says "line 1 is not read as a heading: it stays Action", never "reads as a character cue".
  - **C5:** the m2-l6 s2 and cp2 caps-action steps use `BANG.` and grade by `element.type` (the line must become Action), not by `CAPS_ACTION_AS_CUE`.
  - cp2 weights: "70% of weighted checks (equal weights, so 5 of 6)".
  - Manual: complete Module 2 in `--preview`; the checkpoint passes at 70% (PR note).
- **Review focus**: concision; blank-line rules verified against the parser (each stated rule is exercised by a step); the spec ambiguity is not taught as a rule.

## 39. ContentModule3WritingAction
Module 3 (5 lessons) and Checkpoint 3. Traces to: content plan 3 (Module 3).

- **Depends on**: 34, 38
- **Branch**: `feat/content-module-3`
- **Commit**: `feat(content): add module 3 writing action`
- **Files**: `content/m03-action/{01..05}-*.md`, `checkpoint.md` (`m3-l1`..`m3-l5`, `m3-cp`), glossary, `m03.md` cheat sheet, snapshot update.
- **Steps**: author per the content plan; cp3 `CONVERT` plus `TIGHTEN`; m3-l1 s4 `QC` on a camera direction; m3-l4 accidental italics; m3-l5 `EST. 1962` as a heading, forced `!`, centered, indentation (`tabs: true` where tabs are taught).
- **Acceptance criteria**: lint green; coaching items marked `coaching: true`; TIGHTEN banned phrases and required tokens follow the prefix and whole-word rules; the `we see` key point says "redundant", not "unfilmable"; FIX starts emit exactly their codes (C4); manual module run-through.
- **Review focus**: craft statements are filmable and objective; checks never gate on taste.

## 40. ContentModule4Dialogue
Module 4 (5 lessons) and Checkpoint 4, including the split-speech fixture. Traces to: content plan 3 (Module 4), 9 A2, A8, 01a findings 6 and 10; follow-ups C2, C3.

- **Depends on**: 39
- **Branch**: `feat/content-module-4`
- **Commit**: `feat(content): add module 4 dialogue`
- **Files**: `content/m04-dialogue/{01..05}-*.md`, `checkpoint.md` (`m4-l1`..`m4-l5`, `m4-cp`), `content/data/examples/split-speech.fountain`, glossary, `m04.md`, snapshot update, `tests/js/content-m04.test.js`.
- **Steps**: author per the content plan; the two-space lines in m4-l3 and cp4 (exactly two spaces, `needsTwoSpaceLines: true`); the `DIALOGUE_SPLIT` remainders "so be early." and "and mind the step."; m4-l4 K2/K3 and its fixture.
- **Acceptance criteria**
  - **C2:** `examples/split-speech.fountain` is sized for **54 body rows**: about 45 rows of action then a 12-line OTTO speech, and the real paginator (task 13) gives a page model with a `(MORE)` row and a `(CONT'D)` row, `(CONT'D)` at the top of page 2, at least 2 speech rows on each side; `content-m04.test.js` asserts it and the lint rule of task 23 passes. The fence is `fountain onePage=false src=examples/split-speech`.
  - **C3:** the two READ steps (m4-l1 and m4-l2) each have `alt` and `evidence` anchors on every correct option, occurring in `alt`.
  - The two-space lines survive compile (byte check in the test); cp4 `TIGHTEN`, `FIX` (two defects, run-on cue after a two-space line), `LIVE` dual dialogue; FIX starts emit exactly their codes (C4).
  - Lint green; manual module run-through.
- **Review focus**: K2 says typing `(CONT'D)` is optional and never doubled; the fixture is original; trimmed whitespace is caught by the lint.

## 41. ContentModule5BuildingAScene
Module 5 (4 lessons) and Checkpoint 5. Traces to: content plan 3 (Module 5); follow-ups C3, C4.

- **Depends on**: 40
- **Branch**: `feat/content-module-5`
- **Commit**: `feat(content): add module 5 building a scene`
- **Files**: `content/m05-scene/{01..04}-*.md`, `checkpoint.md` (`m5-l1`..`m5-l4`, `m5-cp`), glossary, `m05.md`, snapshot update.
- **Steps**: author per the content plan; m5-l2 `READ`; m5-l3 transitions without `CUT TO:`; m5-l4 montage, flashback, series of shots (a forced heading that starts `.MONTAGE`, `> FADE OUT.` forced); cp5 `ORDER` then `WRITE` (page estimate range 0.3 to 1.5, the solution is about 0.35 page: 01a finding 1; beat cards listed consistently).
- **Acceptance criteria**: lint green; **C3:** the m5-l2 `READ` step carries `alt` and `evidence` on its correct options; every FIX start emits exactly its declared codes (**C4**); the cp5 solution passes its own rubric; manual module run-through.
- **Review focus**: scene-craft claims are paraphrased and original; rubric checks are objective.

## 42. ContentModule6CharactersAndEnsembles
Module 6 (4 lessons) and Checkpoint 6. Traces to: content plan 3 (Module 6); follow-ups C3, C4.

- **Depends on**: 41
- **Branch**: `feat/content-module-6`
- **Commit**: `feat(content): add module 6 characters and ensembles`
- **Files**: `content/m06-characters/{01..04}-*.md`, `checkpoint.md` (`m6-l1`..`m6-l4`, `m6-cp`), glossary, `m06.md`, snapshot update.
- **Steps**: author per the content plan; m6-l2 (`READ`, `FIX` on `SAM`/`SAMMY` and cue consistency), m6-l3 phone calls versus `INTERCUT` (`> INTERCUT WITH:`, a forced heading for the second place, cues for both speakers after it, DEV given an age in the intercut: 01a finding 2), m6-l4 ensembles and dual dialogue in practice; cp6 `WRITE` ensemble with three speaking characters and one intercut.
- **Acceptance criteria**: lint green; **C3:** the two READ steps (m6-l2, m6-l3) have `alt` and `evidence` on every correct option; FIX starts emit exactly their codes (**C4**); the m6-l3 check does not demand that both speakers speak under their own heading; manual run-through.
- **Review focus**: the rubric equals the content plan checkpoint 6; each character is introduced in capitals before the first cue.

## 43. ContentModule7StructureAndOutlining
Module 7 (4 lessons) and Checkpoint 7 with the beat board and the story file. Traces to: content plan 3 (Module 7); follow-up C4.

- **Depends on**: 34, 42
- **Branch**: `feat/content-module-7`
- **Commit**: `feat(content): add module 7 structure and outlining`
- **Files**: `content/m07-structure/{01..04}-*.md`, `checkpoint.md` (`m7-l1`..`m7-l4`, `m7-cp`), `content/data/stories/the-last-ferry.fountain` (original story, BOARD cards, module 7 and 8 sample), glossary, `m07.md`, snapshot update.
- **Steps**: author per the content plan; m7-l2 (seven cards, 01a finding 16), m7-l3 sections and synopses, m7-l4 notes and boneyard (a blank line inside a note needs two spaces); cp7 `BOARD` then outline `WRITE` (sections, synopses, a draft scene under each).
- **Acceptance criteria**: lint green; the board constraints are solvable (lint); FIX starts emit exactly their codes (**C4**: `NOTE_UNCLOSED`, `BONEYARD_UNCLOSED`, `SYNOPSIS_MULTILINE` where used); m7-l2 says its sources honestly (ideas only); manual run-through.
- **Review focus**: original story; AD210-style ideas paraphrased; checks objective.

## 44. PdfWriterAndExportBridge
Stdlib PDF writer from the page model and the `export_pdf` bridge method. Traces to: app plan 7 (all), 3.2 (`export_pdf`), 9.5 (Export PDF), R5, 14.4 item 5; review 02a finding 19.

- **Depends on**: 7, 13, 25, 30
- **Branch**: `feat/pdf-writer-export`
- **Commit**: `feat(pdf): add the page model pdf writer and export bridge`
- **Files**: `P/pdf.py` (about 250 lines), modify `P/api.py` (`export_pdf(model, name, options)`), `P/workspace.py` (exports folder helpers, name sanitising with `(2)` suffix, never overwriting without Save as), `tests/fixtures/pages/*.json` (the goldens of tasks 12 and 13, plus an A4 and a bad-model set), `tests/test_pdf.py`, update `tests/js/fixtures/api-methods.json` and `J/bridge-mock.js` (fake export result), `J/tools/export-model.js` (applies export options in JS: title page or not, scene numbers or not, builds the `PageModel`), settings field `pdf_paper` in the settings panel, `tests/js/export-model.test.js`, `en.json` namespace `pdf.*`.
- **Steps**: validate the model strictly (at most 600 pages, 66 rows per page, `row` -6 to 53 and unique per page, 200 characters per row, `col` 0 to 84 and `col + len <= 85`, runs within row text, allowed `kind` and style flags, `paper` one of `letter`/`a4`, call capped at 8 MB); write PDF 1.4: Catalog, Pages, one Page per page (MediaBox 612 x 792 or 595 x 842, same grid, same page count, top-anchored baselines, A4 17 pt narrower and 50 pt taller), four base-14 Courier font objects with WinAnsi, Flate content streams, Info with `Title` as a UTF-16BE hex string with BOM and `Producer`, xref entries exactly 20 bytes with offsets from the binary buffer, trailer, `%%EOF`; rows placed by `x = col * cell` (`left = col - len(text)` for right-aligned) and `y = H - (topRows + row + 1) * rowHeight + 3`; underline as a 0.5 pt line; per-character cp1252 encoding in a `try`, unsupported characters replaced with `?` and a `PDF_UNSUPPORTED_CHARS` warning (count and first line); a script over 600 pages refused plainly; atomic write via `replace_with_retry`; 20 MB cap; result `{ok, id, pages, totalPages, bytes, warnings[]}` (`pages` is the body page count, title page excluded).
- **Acceptance criteria**
  - A small own PDF reader in the tests checks: header, every object present, xref offsets point at `N 0 obj`, 20-byte entries, `startxref`, stream `Length`, `/Count` equals pages, `%%EOF`; letter and A4 give the same page count and the same top-anchored baselines; decompressed content streams carry the expected operators and positions for each golden; escapes (parentheses, backslash); cp1252, the five undefined code points and an emoji; validation rejections (oversized model, bad `col`, unknown `kind`, 601 pages); atomic write and name collision.
  - The golden files are **the same files** the JS paginator tests produce (a drift in the model shape fails both suites).
  - Fallback rule: if `pdf.py` exceeds about 400 lines or fails the checks, stop and report; Screenplain is a fallback only after its licence is re-checked.
  - Manual (PR note): export a script and open it in Edge and in a second PDF reader; compare with the page preview in print preview.
- **Review focus**: no layout knowledge in Python beyond the model; model rejection paths; `Title` encoding; page counts match `stats.pageCount`; a failed write or a name collision never destroys an earlier export (destructive-path probe); the Settings panel from task 30 is extended, not rewritten.

## 45. ProjectManagerAndProjectExercise
Project manager, the `project` widget over the pure operations, and the capstone project glue. Traces to: app plan 9.5 (Project manager), 4.5 (`project`), 5.5, 8.2, 14.2 (`tunebook-*`, `book.js`); content plan 8.

- **Depends on**: 18, 23, 35, 44
- **Branch**: `feat/project-manager-exercise`
- **Commit**: `feat(tools): add the project manager and project exercise`
- **Files**: `J/tools/{project-manager,project-manager-model}.js`, `J/exercises/types/project.js`, `J/exercises/capstone-project.js`, `tests/js/fixtures/content-project/` (own dev course with a messy project fixture), `tests/js/{project-manager-model,project-exercise}.test.js`, `en.json` namespaces `project.*`, `ex.project.*`, one CSS block.
- **Steps**: title-page form (exact key spellings, through `title-page.js`); drafts (Save draft with a label, list, compare any two with the diff view; the UI flushes and confirms a save first and refuses to draft when it failed); parts (Split by sections or by scenes, preview, write after `project_backup`; Join; the half-done-join notice); scene numbers (Add, Renumber, Remove); format problems for the whole project; Export PDF (paper letter/A4 with `pdf_paper` default, include title page, include scene numbers; shows page count and the unsupported-characters warning; `reveal`). The `project` widget runs the same pure operations over an **in-memory fixture project**; nothing touches the workspace except "Save as draft" (m8-l3) and "Export PDF" (writes into `exports/` without a dialog so the step is passable); grading uses `project.*` checks through `grade-project.js`.
- **Acceptance criteria**
  - Model tests: preview before write; split then join compares equal in the UI flow; the half-done join notice; draft refused when the save failed; the widget passes a solved fixture and fails the start; the export result is recorded for `project.exported`, which compares `export_pdf.pages` with `stats.pageCount` (title page excluded, `totalPages` reported separately).
  - Destructive-path test: Split over existing parts asks; Join with a missing part refuses.
  - Manual (PR note): `uv run fountscreen --preview`, build a project, save two drafts, compare, split, join, export a PDF.
- **Review focus**: preview-then-write logic; no operation without a backup; the exercise never writes into the learner's real projects except the two named actions.

## 46. ContentModule8ScriptProject
Module 8 (5 lessons) and Checkpoint 8 with the messy project fixtures. Traces to: content plan 3 (Module 8), 9 open points; follow-up C4.

- **Depends on**: 43, 45
- **Branch**: `feat/content-module-8`
- **Commit**: `feat(content): add module 8 managing a script project`
- **Files**: `content/m08-project/{01..05}-*.md`, `checkpoint.md` (`m8-l1`..`m8-l5`, `m8-cp`), `content/data/projects/messy/{ferry-a,ferry-b}.fountain` (and more as the checkpoint needs), glossary, `m08.md`, snapshot update.
- **Steps**: author per the content plan; m8-l1 K2 and s2 (`Note:` as the first line becomes a title page: `FIX` with `expect: [TITLE_PAGE_SUSPECT]`), m8-l2 page breaks and scene numbers (`SCENE_NUM_DUPLICATE` on the second occurrence, line 9), m8-l3 drafts (save as draft from the in-memory fixture), m8-l4 split and join, m8-l5 export (body page count versus estimate; **no named screenwriting tool** until someone verifies which tools import Fountain); cp8 `PROJECT` clean up.
- **Acceptance criteria**: lint green; FIX starts emit exactly their codes (**C4**); fixtures compile into `projects/messy.json`; the cp8 `PROJECT` rubric is solvable by the supplied operations (a test solves it); m8-l5 names no tool; manual run-through including the PDF step.
- **Review focus**: original fixtures; honest claims about other tools (the file is plain Fountain, "check each tool's import support").

## 47. PythonClaudeBackend
The assistant backend: key storage, one-call rule, bridge methods. Traces to: app plan 9.6, 10 (Assistant), 3.2 (`ai_*`), 14.1, R13; M's `ai.py` and task 46 lessons.

- **Depends on**: 7, 25
- **Branch**: `feat/python-claude-backend`
- **Commit**: `feat(ai): add the claude assistant backend`
- **Files**: `P/ai.py` (port of 318 lines: Fountain-only system prompt asking for Fountain 1.1 only, no code fences and no commentary, original characters and scenes, no reproduction of produced scripts or quoted passages; DPAPI key in `local_dir\ai-key.bin`, never in settings, never sent to JS, never logged, never in error text; credential lookup order as M; one `messages.create` per click; one call at a time so cancel and resend cannot run two billed calls; refusals and `stop_reason`; fixed path-free errors; the only module importing `anthropic`, lazily), `pyproject.toml` (`anthropic>=2.16.0`) and `uv.lock`, `THIRD-PARTY-NOTICES.md` (Anthropic SDK, MIT), modify `P/api.py` (`ai_status`, `ai_set_key`, `ai_clear_key`, `ai_generate(prompt, context?)` carrying the request id back, `ai_cancel`), `tests/js/fixtures/api-methods.json` and `J/bridge-mock.js`, `tests/test_ai.py`.
- **Steps**: port; swap the prompt; cap context at 60,000 characters; `ai_status` returns `{configured, source, model, consent}` and never the key.
- **Acceptance criteria**
  - Tests with a fake SDK: no network without `ai_generate`; the SDK is not imported at app start; a second call while one runs is refused; cancel then resend cannot run two billed calls; the key never appears in logs, errors or `ai_status`; stale answers carry the old request id; oversized context rejected; refusal and `stop_reason` handled; the DPAPI wrapper is injected and tested.
  - `api-methods.json` equals `dir(Api)` again; the mock mirrors the new methods.
- **Review focus**: nothing outbound except the click; error text leaks no key or path; the one-call race.

## 48. PromptScoreAndPromptExercise
Prompt-checklist scoring and the `prompt` widget. Traces to: app plan 4.5 (`prompt`), 5.5 (`prompt-score.js`), 9.6, 14.2; owner decision (checklist coaching only, cp9 included); own dev course `content-prompt`.

- **Depends on**: 17, 23, 32
- **Branch**: `feat/prompt-score-exercise`
- **Commit**: `feat(exercises): add prompt score and the prompt widget`
- **Files**: `V/prompt-score.js` (port of 378: rules from `prompt-checklist.json`, **no gating use of the score**; the nine detectors are also registered as `prompt.*` in the check registry, coaching only), `J/exercises/types/prompt.js` (port of 265), `J/components/prompt-parts.js` (42), `content/data/prompt-checklist.yml` (the nine items), `content/data/ai-output-samples/*.txt` (original sample answers with the typical defects: Markdown fences and chatter, chat-style names, missing blank lines, headings without `INT.`/`EXT.`, prose summaries; metadata declares the codes found), `tests/js/fixtures/content-prompt/`, `tests/js/{prompt-score,prompt-exercise}.test.js`, `en.json` namespace `ex.prompt.*`.
- **Steps**: modes `write`, `repair`, `followup`; the live checklist is coaching (score and hints only); a write-mode prompt step passes once a non-empty prompt is submitted; what gates is the **output**: strip fences with `cleanup.js`, then `parse` plus format checks through `outputRubric`; repair routes to a `fix`-style editor; paste mode works without a key.
- **Acceptance criteria**
  - **M's `prompt-score` gating tests are rewritten**: with every detector failing, the step still passes on submission; `spec.js` rejects `requiredItems` and `passAt`; the output rubric gates (a fenced sample fails until repaired); each AI sample classifies as its metadata says (lint, task 23).
  - The nine detectors never block navigation or a checkpoint in any test.
- **Review focus**: no gate on the checklist anywhere; samples are original; paste works offline.

## 49. PromptWorkshopTool
The prompt workshop with the live checklist, fence stripping, repair and compare/accept flow. Traces to: app plan 9.5 (Prompt workshop), 5.5, 14.2 (`prompt-workshop.js`).

- **Depends on**: 35, 48
- **Branch**: `feat/prompt-workshop`
- **Commit**: `feat(tools): add the prompt workshop`
- **Files**: `J/tools/{prompt-workshop,prompt-workshop-model}.js` (port of 405 and 118), `J/tools/ai-client.js` seam (the real client is task 50; here a stub answering "not configured"), tests `tests/js/prompt-workshop-model.test.js`, `en.json` namespace `prompts.*`.
- **Steps**: prompt editor with the live nine-item checklist; paste box; fence stripping; repair routing to a `fix`-style editor; "apply a provided AI reply" with the compare summary (`compare.js` and `diff.js`) and accept or reject (m9-l4); replace-all only through compare (never overwrites edited text silently).
- **Acceptance criteria**: model tests for the accept/reject flow and for "AI result replacing edited text" (the learner's edit after the request wins unless accepted); paste mode end to end with a sample; the checklist is coaching only; no network.
- **Review focus**: async race (a result arriving after edits); the tool is fully usable without a key.

## 50. ClaudeAssistantUi
Send to Claude in the prompt workshop and `prompt` steps; consent; key settings. Traces to: app plan 9.6, 10, R13, 11.1 (stale answers); content plan 7.

- **Depends on**: 47, 49
- **Branch**: `feat/claude-assistant-ui`
- **Commit**: `feat(tools): add send to claude with consent and key settings`
- **Files**: `J/components/ai-send.js` (port of 116), `J/tools/ai-client.js` (port of 73, request ids), wiring in `prompt.js` and the workshop, settings panel Claude section (key entry, clear, model), `tests/js/{ai-client,ai-send}.test.js`, `en.json` namespace `ai.*`.
- **Steps**: no toggle (works when a key is configured; without a key the prompt inputs show a notice pointing to Settings and paste mode stays available); a one-time consent notice naming exactly what is sent (the prompt, plus the script text only when chosen, with the cap shown) and to whom (Anthropic's API, the learner's own key); nothing without a click on **Send to Claude**, nothing at startup or in the background; one Send at a time (the button disables, cancel supported); request ids so a stale answer after cancel, route change or a newer request is ignored; AI output is untrusted text (`textContent` only).
- **Acceptance criteria**
  - Tests: consent shown once; send disabled while a call runs; stale answer dropped; route change cancels; the key is never rendered or stored in JS; errors show the fixed path-free messages.
  - Manual (PR note): with an owner key, or with a mocked backend through `--preview`: send a prompt, receive Fountain, strip fences, repair.
- **Review focus**: privacy text equals behaviour; no background call; the cancel and resend race.

## 51. ContentModule9WritingWithAi
Module 9 (5 lessons) and Checkpoint 9. Traces to: content plan 3 (Module 9), 9 A3, 01a findings 3 and 21; follow-up C4; owner decisions on coaching-only detectors.

- **Depends on**: 39, 50
- **Branch**: `feat/content-module-9`
- **Commit**: `feat(content): add module 9 writing with ai`
- **Files**: `content/m09-ai/{01..05}-*.md`, `checkpoint.md` (`m9-l1`..`m9-l5`, `m9-cp`), more `ai-output-samples`, glossary, `m09.md`, snapshot update.
- **Steps**: author per the content plan, written from the course's own practice and samples (no craft source: owner decision); m9-l2 K1 items 1 to 5, `MATCH`, K2 items 6 to 9 plus the reference prompt, `PROMPT`, `ORDER`; m9-l3 s2 start with one blank line after line 1 and the exact defect lines (`HEAD_NOT_RECOGNIZED` 1, `CUE_NO_BLANK_BEFORE` 4, `CHAT_STYLE_CUE` 6, `PAREN_AS_ACTION` 7); m9-l4 compare and accept; m9-l5 attribution notes; cp9 gates on the returned Fountain and its repair (zero format errors, two speaking characters, a valid heading, 70% of weighted checks), never on the nine detectors.
- **Acceptance criteria**: lint green; front matter `prereqs[]` name only lessons of modules 1 to 3 (content plan prerequisite map; this task does not wait for modules 4 to 8); **C4:** the m9-l3 s2 start emits exactly those four codes; no `requiredItems` or `passAt` anywhere and no stale sentence about gating; claims about AI behaviour limited to defects the course's own samples show; paste mode completes the checkpoint without a key; manual run-through (paste mode and, if a key exists, Send).
- **Review focus**: honest wording; no vendor claims; coaching language for the checklist.

## 52. CapstoneModule10
Module 10 (2 lessons), the capstone check and the starter. Traces to: content plan 3 (Module 10), 5 (Capstone criteria 1 to 8); app plan 8.4 (`capstone`), 14.2 (`capstone-project.js`).

- **Depends on**: 45, 46, 51
- **Branch**: `feat/content-capstone`
- **Commit**: `feat(content): add module 10 capstone`
- **Files**: `content/m10-capstone/{01-plan-your-short-film,02-build-polish-and-ship}.md` (`m10-l1`, `m10-l2`), the starter template (outline sections, synopses, note scaffolds), the capstone `PROJECT`/`WRITE` rubric (criteria 1 to 7 objective, criterion 8 honour system), snapshot update, `tests/js/content-capstone.test.js`.
- **Steps**: author; wire `set_capstone` through `capstone-project.js`; the final "can do" summary O1 to O7 with the exercises that proved each; stretch items (second draft, scene numbers, PDF, lyric, `Contact`).
- **Acceptance criteria**
  - The starter passes nothing it should not (tests); an original sample capstone script passes criteria 1 to 7 (3 to 8 pages by `pages.between`); a missing `[[CHANGED: ...]]` note fails criterion 6; "one INT and one EXT, or one DAY and one NIGHT" reads per 01 section 10; the capstone project id is re-validated and a missing project shows "project not found" without resetting progress.
  - Criterion 6 stays required for every learner (paste mode makes it possible without a key).
  - Manual run-through in `--preview` (PR note).
- **Review focus**: criteria are objective; the honour-system item is clearly labelled; the summary links each outcome to evidence.

## 53. AccessibilityAndThemePolish
Accessibility and design pass. Traces to: app plan 9.7, 9.8, 11.1 (accessibility layer).

- **Depends on**: 37, 52
- **Branch**: `feat/accessibility-theme-polish`
- **Commit**: `feat(shell): polish accessibility, themes and reflow`
- **Files**: `tools/a11y-contrast.mjs` extended (paper/ink, problem markers on white in both themes, read-along highlight), `tests/js/a11y-static.test.js`, CSS and `tokens.css` fixes, `tools/smoke.md` (manual checklist), `en.json` additions.
- **Steps**: keyboard and focus audit; contrast tokens at least 4.5:1 text and 3:1 UI in both themes; never colour alone for pass/fail or problems; reduced motion; UI zoom plus page zoom; minimum target 32 px; reflow of cheat sheets and long panels at narrow widths (M session 8 lessons: check computed styles in the browser, not only rules; one primary action per view, with a test); an NVDA pass on one lesson of each widget family (recorded in the PR).
- **Acceptance criteria**: contrast script green for every pair; no keyboard trap (Esc then Tab leaves the editor); the page preview announces as pages; reflow at 640 px; static tests pass; computed-style checks by the reviewer for dialogs and panels that share classes.
- **Review focus**: the white page stays white in the dark theme and its highlights are readable; regressions between widgets.

## 54. PackagingAndInstaller
PyInstaller build, Inno Setup installer, frozen-exe smoke. Traces to: app plan 11.3, 14.3, R15.

- **Depends on**: 53
- **Branch**: `feat/packaging-installer`
- **Commit**: `feat(installer): add pyinstaller build and inno setup installer`
- **Files**: `build.ps1` (port of 70, no sound-bank steps), `installer/FountScreen.spec` (77), `installer/FountScreen.iss` (85; new `AppId` GUID; per-machine; WebView2 check; Start menu shortcut; `/DAppVersion`; output `FountScreen-Setup-<version>.exe`; no file association; uninstall leaves the workspace and `%APPDATA%` data), `installer/version_info.txt`, `tools/smoke-installer.ps1`, `tools/make_icon.py`, `tests/test_packaging.py`, `THIRD-PARTY-NOTICES.md` completed (Courier Prime OFL, Plus Jakarta Sans OFL, pywebview BSD-3, Anthropic SDK MIT, PyInstaller note, Inno Setup, nyousefi/Fountain fixtures MIT dev/test only, `fountain-js` MIT dev-only), `OFL.txt` files.
- **Steps**: PyInstaller one-folder windowed with datas `assets` (compiled content, fonts) under `fountscreen/assets`, `collect_data_files("webview")`, hidden imports `clr`, `webview.platforms.edgechromium`, `webview.platforms.winforms`, `anthropic` collected; no sound bank anywhere; build locally (not in PR CI); install, launch and uninstall on a clean user profile.
- **Acceptance criteria**
  - `tests/test_packaging.py` (pure) checks the spec, `.iss` and notices (no soundbank, no file association, a new `AppId`, licence files present); the local build produces the installer; installed size in the expected 45 to 70 MB range (noted in the PR).
  - Manual (PR note): the frozen exe opens a lesson, the sandbox saves a script, the table read plays, a PDF exports, **no CSP violation is logged** (the task 1 check repeated on the frozen app), and the uninstaller keeps `Documents\FountScreen`.
- **Review focus**: no generated artifact committed; licences complete; the WebView2 check message.

## 55. ReleaseDocsAndReadme
README, release notes and the final checklist. Traces to: `PLAN.md` 9; app plan 10 (privacy wording), 11.4.

- **Depends on**: 54
- **Branch**: `docs/release-readme`
- **Commit**: `docs: add readme, release notes and release checklist`
- **Files**: `README.md` (what it is, install, `uv run fountscreen` and `--preview`, privacy wording "the app sends nothing" with the WebView2 limit stated, licence), `CHANGELOG.md`, `docs/release-checklist.md` (smoke on the frozen exe, NVDA pass, owner checks), `docs/plan/05-implementation-checkpoint.md` final status.
- **Steps**: write; verify every command in the README on a clean checkout; after the PR merges under the merge policy, ask the owner before tagging `v0.1.0` or publishing a GitHub release (public repo; whether to attach the installer is the owner's call).
- **Acceptance criteria**: every README command works as written; no claim the app cannot keep (no "no network" over-claim, no named screenwriting tools); links valid; the checklist is complete.
- **Review focus**: honesty of the privacy and compatibility statements; nothing generated is committed.

---

## Differences from the draft outline of `PLAN.md` section 9.2

The 46-task draft became 55 tasks. Dependency order and the reviewed plans required each change.

| Draft | Now | Reason |
|---|---|---|
| 1 RepoScaffoldingAndCi | 1, plus attribution guard and the real-window CSP check | The two verification items of review 02a and `PLAN.md` 8 item 8 must be settled before the server task fixes the policy |
| 4 PythonWorkspaceStore | 4 Scripts and 5 Projects | Scripts with conflict detection and projects with crash-safe split, join, rename and backups each carry their own destructive-path tests; one task would exceed 1,500 lines |
| 2, 3, 5, 6, 7 | 2, 3, 6, 7, 8 | Renumbered; `--content-dir` for owner checks added to the launcher |
| 8 FountainParser | 9 Core and 10 Conformance | The spike port with code renames, hygiene and fuzz is one task; ported reference fixtures with MIT notices and the `fountain-js` differential need their own licence review |
| 9 FountainModel | 11 | Same |
| 10 Paginator | 12 Core and 13 BreakRules | Layout, wrapping and the model shape (shared with the PDF) are separate from the eight break rules and their invariant tests |
| 11 to 15 (format, structure/compare, project ops, craft, rubric) | 14 to 21 (registry and core checks, format and title page, structure and pages, cleanup and compare, project ops, craft, rubric, spec and graders) | The registry mechanism and `spec.js` were not in the draft; compare moved with cleanup (needed by the prompt flow); `spec.js` needs every check to exist for the closed vocabulary |
| 16 Compiler, 17 Lint | 22, 23 | Whitespace byte fidelity and the C2, C3, C4, C6 gates make the lint the guard of every content task |
| (none) | 24 TableReadEngine | The draft folded the whole table read into task 29 after the slice; the pure engine does not depend on the UI and belongs in the engine chain |
| 18 FrontendShell | 25 | Same |
| 19 EditorAndPagePreview | 26 Editor and 27 PagePreviewRenderer | Two independent modules with different dependencies (parser vs paginator and fonts) |
| 20 to 22 | 28 to 30 | Same |
| 23, 24, 27, 28 | 31 to 34 | Four widget tasks: `tag`, `read`, `convert`, `tighten` and `board` move **before** the first content slice, because Module 1 itself uses `READ` and `TAG` (the draft put them after the slice) |
| 25 SandboxAndScriptLibrary | 35 | Adds the conflict dialog, autosave and `save-to-script` (m1-l3 needs it) |
| 26 FirstVerticalSliceModule1 | 36 | Now after the widgets it uses |
| 29 TableReadAndReadExercise | 37 TableReadControlsAndListeningCheck | The `read` widget is text-only in task 33; audio controls and the by-ear pitch check come after real lessons exist |
| 33 to 39 Modules 2 to 8 | 38 to 43 (Modules 2 to 7), 46 (Module 8) | Module 8 waits for the PDF writer and the project manager; C2 to C6 become criteria of the tasks that author or lint the content |
| 32 PdfExport | 44 | Needs the golden page models from tasks 12 and 13 and the shell mock |
| 31 ProjectManager | 45 | Needs the PDF export for its Export action |
| 30 PromptScore, 40 PromptWorkshop, 41 ClaudeAssistant | 47 PythonClaudeBackend, 48, 49, 50 ClaudeAssistantUi | The assistant splits into backend (Python) and UI; the prompt score is rewritten to **coaching only** (owner decision of 2026-12-18) |
| 42 to 46 | 51 to 55 | Same scope, renumbered |

Parallel work: backend (2 to 8) and engine (9 to 24) run in parallel after task 1; frontend base (25 to 30) starts when tasks 3 and 7 are on `main` and overlaps the rest of the engine chain; tasks 31 and 32 are parallel widget tasks, then 33 and 34 (they reuse task 32's `edit-common.js`), each with its own dev course and `strings/en.json` namespace; tasks 38 to 43 are one sequential content lane (linted `prereqs[]` and `glossary[]`, shared glossary, snapshot per module) that overlaps tasks 44 to 45 and 47 to 50; task 51 needs only modules 1 to 3. Before merging PRs from parallel chains, run the full suite on the combined branches.

Additions of the review (`03a`): `emitted.js` and `codes-complete.test.js` (task 17), `autosave_*` bridge methods (task 7), `--src` lint and `lintCourse` (task 23), `diff.js` moved to task 28, `cheatsheet` tool owned by task 36, `stories/` compiled by task 22, task 37 held for the owner's by-ear verdict.

## Critical path

Longest dependency chain, 24 tasks: 1, 9, 11, 12, 13, 16, 18, 21, 22, 23, 32, 33, 36, 38, 39, 40, 41, 42, 43, 46, 52, 53, 54, 55 (depths computed by script from the Depends on lines; no cycles, no forward edges). Slack: the backend chain ends at depth 6 (task 8), the frontend base at 11 (task 30), the tool tasks 44 to 50 at 12 to 14, so the engine, checks and content lane decides the finish. The tail 38 to 43 then 46 then 52 is 8 tasks of sequential content on purpose.

## Coverage map

| Source | Task(s) |
|---|---|
| Module 1 / 2 / 3 / 4 / 5 / 6 / 7 / 8 / 9 / 10 (lessons, checkpoints) | 36 / 38 / 39 / 40 / 41 / 42 / 43 / 46 / 51 / 52 (capstone check and starter in 52) |
| Exercise types `qc match order` / `fill fix live write` / `tag read convert` / `tighten board` / `prompt` / `project` | 31 / 32 / 33 / 34 / 48 / 45 |
| Follow-ups C2 / C3 / C4 / C5 / C6 (C1 already applied in 01, C7 no action) | 23, 40 / 21, 23, 33, 36, 40, 41, 42 / 15, 17, 23, 38 to 43, 46, 51 / 15, 38 / 22, 23 |
| Real pywebview CSP check / by-ear pitch check / spike-to-plan code mapping | 1 (repeated in 54) / 37 / 9 (`PARSER_CODES` test), 17 (`codes-complete`) |
| App plan 3.2 modules / 3.3 modules / 4 / 5.1 to 5.5 / 6 / 7 / 8 / 9.1 to 9.8 / 10 / 11 | 2 to 8, 44, 47 / 25 to 37, 45, 49, 50 / 22, 23 / 9 to 21, 48 / 24, 37 / 44 / 2, 4 to 7, 35 / 25 to 37, 45, 49, 50, 53 / 1, 3, 8, 25, 47, 50 / 1, 23, 53, 54 |
