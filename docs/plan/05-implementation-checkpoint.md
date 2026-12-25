# Implementation Checkpoint

Updated at every implementation stop (handoff `04`, section 1).

## 1. Status (2026-12-25)

**Where things stand:** 20 of 55 tasks are merged (1 to 12, 14, 15, 20, 24 to 26). The session that was implementing stopped on its usage limit with tasks 13 and 47 unfinished. No PR is open.

**`main` at `136e43b`**, checked locally after the last merge: 618 JS tests and 389 Python tests pass (3 skipped), `npm run smoke` passes, and CI on the merge was green. `content:lint` and `content:build` report "no content yet".

| Task | PR | State |
|---|---|---|
| 1 RepoScaffoldingAndCi | [#1](https://github.com/geocarlos/fountscreen/pull/1) | Merged (`e83a774`) after the owner's CSP decision (section 2). |
| 2 PythonPathsSettingsFileio | [#2](https://github.com/geocarlos/fountscreen/pull/2) | Merged (`12254ed`). Round 1 review found 3 blocking bugs (temp-name race, UTF-16 corruption, lossy cp1252); all fixed and re-reviewed. |
| 3 PythonServerAndCsp | [#3](https://github.com/geocarlos/fountscreen/pull/3) | Merged (`c079e59`). Round 1 fixes: CSP missing on `index.html` aliases (now decided on the resolved file); `stop()` hung before `start()` and leaked the socket. |
| 4 PythonWorkspaceScripts | [#4](https://github.com/geocarlos/fountscreen/pull/4) | Merged (`8751351`). Round 1 fixes: unpaired surrogates raised a raw error; a new-file save could replace a file another process created meanwhile. |
| 5 PythonWorkspaceProjects | [#5](https://github.com/geocarlos/fountscreen/pull/5) | Merged (`c34a000`). Round 1 fixes: `a.fountain.fountain` made an unopenable project; a join of blank parts could blank the main file; the half-joined test was a substring match (now a suffix match). |
| 6 PythonProgressStore | [#7](https://github.com/geocarlos/fountscreen/pull/7) | Merged (`020ba7d`). Approved with non-blocking findings; fixed: huge-int `OverflowError`, a newer-schema main written after load was overwritten at save. |
| 7 PythonApiBridge | [#9](https://github.com/geocarlos/fountscreen/pull/9) | Merged (`c025c2c`). Round 1 fix: names with control characters made files that no bridge method could open again. |
| 9 FountainParserCore | [#6](https://github.com/geocarlos/fountscreen/pull/6) | Merged (`169b868`). Round 1 fixes: quadratic hostile inputs, dual `^` chain. Round 2 fix: U+2028/U+2029 in a line made `.` patterns fail and the whole parse fell back to `PARSER_INTERNAL` (all such patterns now use the `s` flag; the fuzz fails on `PARSER_INTERNAL`). |
| 10 FountainParserConformance | [#8](https://github.com/geocarlos/fountscreen/pull/8) | Merged (`61da1b6`). Round 1 fix: two fixture lines came from the fountain.io sample and were replaced. |
| 11 FountainModel | [#11](https://github.com/geocarlos/fountscreen/pull/11) | Merged (`b6d39d1`). Round 1 fix: quadratic time on names that differ only in punctuation. |
| 14 CheckRegistryCore | [#14](https://github.com/geocarlos/fountscreen/pull/14) | Merged (`1b0e659`). Round 1 fixes: `parse.noNewProblems` passed a new defect of an old code; no way to count lines. |
| 8 PythonAppWindowAndLauncher | [#15](https://github.com/geocarlos/fountscreen/pull/15) | Merged (`7661de6`). Fixes: no visible message on startup failures; a reset could skip the safety copy; stacked close prompts. |
| 12 PaginatorCore | [#16](https://github.com/geocarlos/fountscreen/pull/16) | Merged (`6ec9da1`). Round 1 fix: guessed run columns lost text and merged words. `ENGINE_VERSION` 1.0.3. |
| 24 TableReadEngine | [#17](https://github.com/geocarlos/fountscreen/pull/17) | Merged (`a475f96`). Round 1 fix: a lyric inside a speech dropped the dialogue after it. |
| 15 FormatAndTitlePageChecks | [#18](https://github.com/geocarlos/fountscreen/pull/18) | Merged (`4a2c24f`). Fixes: `Authors` did not satisfy `Author`; a skip rule hid sound-effect cues. |
| 25 FrontendShellFoundation | [#12](https://github.com/geocarlos/fountscreen/pull/12) | Merged (`3e7c0bd`). Round 1 fixes: hover contrast; the unsaved-work flag had no tests. |
| 26 EditorAndProblemMarkers | [#19](https://github.com/geocarlos/fountscreen/pull/19) | Merged. Fixes: refusal messages vanished; a refused IME composition left stale text on screen; locked blank lines could be deleted. |
| 20 RubricFeedbackMessagesProgressRules | [#20](https://github.com/geocarlos/fountscreen/pull/20) | Merged (`9999a3f`). Fix: an issue without a message key rendered as "undefined". |
| Server fix (no task number) | [#21](https://github.com/geocarlos/fountscreen/pull/21) | Merged (`136e43b`). Listen backlog raised from 5 to 128. Likely cause of the intermittent smoke failure; not reproduced end to end. |
| Rule change (no task number) | [#13](https://github.com/geocarlos/fountscreen/pull/13) | Merged. The two owner decisions below. `ENGINE_VERSION` 1.0.2. |
| Parser fix (no task number) | [#10](https://github.com/geocarlos/fountscreen/pull/10) | Merged (`e75248e`). Notes inside emphasis; quadratic time on long whitespace runs. `ENGINE_VERSION` 1.0.1. |

### Unfinished work (both committed locally, **not pushed**, worktrees clean)

**Task 13 PaginatorBreakRules**: `feat/paginator-break-rules` at `47aa058`, worktree `../screenplay-tuts-engine`.
- Review round 1 (on `50de9cf`) requested changes: a page could end on a parenthetical, and the invariant test missed one just before `(MORE)`. The implementer reports both fixed in `47aa058` (583 JS and 388 Python tests passed on its base).
- **The re-review did not finish. There is no verdict on `47aa058`.**
- Put in the PR body: one case still ends a page on a parenthetical (the speech has no legal split, has the page to itself, and unsplittable dual dialogue follows); a test caps it. Consecutive centered lines are separate blocks, so one can be left alone at the bottom of a page.
- Next: rebase on `main` (4 behind, no conflicts in a trial merge), full suite, review, PR.

**Task 47 PythonClaudeBackend**: `feat/python-claude-backend` at `6c639cc`, worktree `../screenplay-tuts-parserfix`.
- Review **requested changes**. No fix is committed or in the worktree. Two blocking findings:
  1. **Page script can read the stored API key and send without consent.** pywebview 6.2.1 resolves a JS function name by dotted `getattr` with no underscore filter (`webview/util.py`, `get_nested_attribute`), and `app.py` passes `js_api=self.api`. The reviewer reproduced `_ai._stored_key` and `_ai.generate(...)` with a dummy key. Suggested fix (untested): `js_api=None` and `window.expose` plain closures, or reject dotted names before dispatch. A facade of bound methods is not enough (`get_state.__self__`). Test it through `js_bridge_call`.
  2. **The DPAPI wrapper is not thread-safe** (`ai.py`, about lines 86-103): each call redefines `Blob` and reassigns `argtypes` on the shared `crypt32`, so concurrent bridge calls raise `ctypes.ArgumentError`. Define both once on a private `ctypes.WinDLL` and add a threaded test.
- **The traversal in finding 1 is already on `main`** (same `js_api`, checked in the installed pywebview). No key or billed call is behind it there yet, but `_workspace`, `_settings` and `_progress` are reachable by script running in the page. The strict CSP limits how script could get there.
- Non-blocking: cancelled-early ids are never consumed; `ai_cancel()` with no id can be lost (task 50 must pass the id); add log capture to the error-kind test; SDK credential errors map to `unknown`; an unreadable stored key falls back silently to the environment credential; consider `open_telemetry=False`; add the SDK's `LICENSE-MIT` and the transitive dependencies to the notices before packaging; fix "MIT" to Apache-2.0 for the SDK in the app plan.
- For task 50: the consent text should say another Claude model may answer, at its own rates, and the UI should show the returned `model`.
- Next: fix, rebase on `main` (no conflicts in a trial merge), full suite, re-review, PR.

**Resume at:** tasks 13 and 47 above. Tasks 17 and 19 are also ready and not started. Tasks 16 and 27 wait for 13.

**Owner decisions (2026-12-25), recorded in app plan 5.1 and 5.2:**
- `CUE_INCONSISTENT` skips names that differ only by a final number and names that are both introduced in capitals.
- A first line that is only `FADE IN:` is not a title page. An opening `CUT TO:` still is, with `TITLE_PAGE_SUSPECT`.
- Both are in PR #13. Text directly below an opening `FADE IN:` makes it a cue (Fountain rule); task 15 could add a hint.

**Open for the owner:**
- `MARA SMITH` introduced in capitals also counts as introducing `MARA`, so that pair is silent. Proposal: a name inside a longer name is not an introduction.
- Module opening order: content plan section 5 lets module 8 open after module 3, and module 9 need only 1 to 3. App plan 3.4 and task 20 require strict sequential unlocking, which is what was built. The content plan or the app plan needs to change.
- Consecutive centered lines are double-spaced, as app plan 5.3 words it (task 12).

## 2. Decided: real-window CSP result (task 1)

Probe: pywebview 6.2.1, Python 3.14.10, WebView2 Edg/159, the exact app plan 10 policy, served from loopback.

- The bridge call, `el.style.setProperty`, `CSS.highlights`, `adoptedStyleSheets` and a local font all work under the strict policy.
- With pywebview's default window there is one violation: `style-src-elem`, blocked-uri `inline`. The default `text_select=False` makes `webview/js/customize.js` inject a `<style>` element with `user-select: none`.
- With `create_window(..., text_select=True)` there are **no violations**.
- **Owner decision (2026-12-18): keep the policy unchanged, with no exception.**
  - Task 8 passes `text_select=True`.
  - Task 25's `app.css` sets `user-select: none` on UI chrome only.
  - Nothing may call `window.load_css`, because `pywebview.api._loadCss` injects a `<style>` too.
  - Task 54 repeats the probe on the frozen exe.
- Recorded in app plan 10 and in the text of tasks 8 and 25.

## 3. Facts from reviews and checks

- **Attribution hook** (`C:\Program Files\ClaudeCode\hooks\block-coauthor.js`, Bash tool only): it blocks both patterns and lets clean messages through. New gap: it cannot read Git Bash `/c/...` paths and blocks them as unreadable. Pass `-F`/`--body-file` as `C:/...` paths.
- **CI attribution check** follow-ups (deferred from PR #1):
  - The pattern is not anchored, so it false-positives on prose; this errs towards blocking.
  - Cosmetic evasions pass ("by" instead of "with", odd whitespace, split links).
  - A missing `origin/main` gives a raw stack trace, but it still fails closed.
- A PR body or comment that quotes the forbidden phrases fails the CI check. Describe them; don't quote them.
- `gh pr merge --delete-branch` cannot delete the local branch while the docs worktree has `main` checked out. Delete it by hand after switching the main checkout.

- **Task 2 facts for later tasks:**
  - `fileio.read_script` refuses UTF-16 and NUL bytes and keeps CR-only files as CR.
  - `ScriptDocument.mixed_newlines` drives the first-save toast (app plan 8.2).
  - `write_script` serialises writers in the process with a module lock; use `fileio.make_temp_path()` for any new atomic writer (progress store, task 6).
  - `Settings.set_workspace_dir` requires an absolute local path.
  - The plan gave no defaults for the new settings groups; task 2 chose them (see the PR #2 body); the owner may adjust them.
  - `ai_consent` is not in the settings; task 47 adds it if needed.

- **Task 3 facts for later tasks:**
  - `AppServer(content_root=None)` takes the `--content-dir` folder (task 8). The default `assets_dir()/content` is resolved per request.
  - The CSP is sent for any request that resolves to `assets/index.html`, and only for that.
  - `stop()` is safe before `start()` and idempotent. A stopped `AppServer` cannot be started again; create a new one.
  - File-symlink tests skip on this machine and probably in CI (no symlink privilege). The directory variants use junctions and run.
- **Task 4 facts for later tasks:**
  - `save_script(..., base=None)` is the explicit overwrite. **Task 7's bridge must always pass `base` from the editor, with a test.**
  - New files (`save_script(None, ...)`, `import_text`, `duplicate`) are placed by hard link and never replace a name. Task 5 should reuse `_place`, `_unique_name`, `_confined` and the sanitiser. `_path_for` accepts only `scripts/`, so task 5 needs its own id parser for `projects/`.
  - `_confined` refuses any link or reparse point between the workspace root and the target; the root itself may be a link (redirected Documents).
  - Text with an unpaired surrogate raises `WorkspaceError`. Task 7 must still turn every exception into `{ok: false}`.
  - Known unclosable windows: an external edit between the version check and the replace, or between the replace and the returned stat.

- **Task 5 facts for later tasks:**
  - `sanitize_name` strips `.fountain` repeatedly and drops Cf and Cs characters.
  - `parts_join` detects a half-done join by suffix: parts are trashed in order, so the main file ends with the remaining parts. `finish=True` completes it.
  - Follow-ups: `_move` has a check-then-replace window for files (use `_place`); leftover `.new-*`/`.partial-*` staging folders are never cleaned; no total-size cap on `parts_write`.
- **Task 6 facts for later tasks:**
  - **Task 7:** the recovery `notice` is memory-only; surface it on the first `get_state` and do not call `load()` casually. Wire `project_exists` to `Workspace`. Catch `ProgressError`/`ReadOnlyError` into `{ok: false}`.
  - Only `reset("all")` makes a dedicated safety copy; scoped resets rely on the `.bak`.
  - Follow-up: unify `workspace.is_valid_name_stem` (used for capstone ids) with the project-name rule of task 5 (it accepts Cf characters and names ending in `.fountain`; harmless because `project_exists` says not found).
- **Task 9 facts for later tasks:**
  - Notes inside emphasis were fixed in PR #10. Notes are masked with U+FFFC for the emphasis scan and carry no style.
  - The 2 MB limit counts the BOM; a page break between speakers makes `^` report `DUAL_NO_PREV` (kept).
  - Fuzz replay: `FOUNTAIN_FUZZ_SEED=<n> FOUNTAIN_FUZZ_ROUNDS=<n> node --test tests/js/parser-fuzz.test.js`.
- **Task 7 facts for later tasks:**
  - Differences from app plan 3.2 (update 3.2 when it is next edited): four `autosave_*` methods (C8); `script_save` and `project_save` take `overwrite=False`, and the deliberate overwrite is `base: null` plus `overwrite: true` (a null base alone is refused, because pywebview turns `undefined` into null); `project_read` also accepts one file id; a draft from another workspace has `for_id: null`.
  - **Task 8:** `set_unsaved` may return before `on_unsaved` has run; ask the Api for the real state. The Api owns `logs/app.log`; no second rotating handler on it.
  - **Frontend (25, 35):** serialise autosave calls per slot; a late write can recreate a discarded draft.
  - **Task 45:** `parts_write` and `parts_join` have no bridge method. `project_rename` does not update `capstone.project`.
- **Task 10 facts for later tasks:**
  - `tests/js/forbidden-text.test.js` stops the titles of the two copyrighted scripts and some fountain.io sample lines from entering `tests/`. Do not write them in clear anywhere, commits included.
- **Task 11 facts for later tasks:**
  - `Script.problems` holds only the three model codes: task 14 merges it with `parseResult.problems` for `parse.clean` and `parse.codes`.
  - `Script.elements` is the parse's own element array (an addition to app plan 5.2). A preamble or a script with no headings is in no scene.
  - `introducedInCaps: false` also covers "never mentioned" and "mentioned only after the first cue" (task 16).
  - `INTERCUT` and `MONTAGE` in action count only in capitals. Use `characterKey(name)` to map a cue element to its character.
- **Task 14 facts for later tasks:**
  - New check families plug in through a family object listed in `checks/index.js`, with their own problem codes.
  - `dual.shown`'s page part fails closed until the page checks exist; `parse.codes` fails for a code no layer detects yet.
  - Task 23: the content lint should refuse `(a|a)+`-style `text.matches` patterns.
- **Task 8 facts:** follow-up: a reset can still skip the safety copy if a file lock clears between two reads (`progress.py`; raise while the file is unavailable). The missing-WebView2 box was checked only by simulation.
- **Task 12 facts for later tasks:** paginator warnings (`SCENE_NUMBER_CUT`, `TITLE_PAGE_OVERFLOW`) have no `en.json` strings yet (task 27 or 44). For the right speech of a dual block use `run.line`, not `row.src`. Open for the owner: consecutive centered lines are double-spaced, as the plan words it. Parser follow-up: `!*word*/* cut */ x` prints the boneyard.
- **Task 24 facts for task 37:** keep one reader at a time and `dispose()` it; pass `window` or wrappers as `clock`; read `reader.state` after creating it. `model.js` undercounts words when a two-space line precedes a lyric.
- **Task 15 facts for later tasks:** tasks 22, 23, 26 and 28 must compile `content/data/craft-words.yml` and pass it as `ctx.data.craftWords`, or three codes detect nothing; task 17's emitted codes should require it. Content solutions need `> FADE IN:` (a bare one gives `TRANS_NOT_FORCED`).
- **Task 26 facts for later tasks:** `setValue` replaces the textarea (use `editor.textarea` live); task 28 supplies `titlePage` from the parser and lists the editor shortcuts. Not tried: real IME, AltGr keyboard, screen reader, WebView2.
- **Task 20 facts for later tasks:**
  - Task 21: reject `passAt: 0` (it passes a rubric where every item fails) and step ids the progress store cannot record or that belong to another lesson (the lesson could never complete, locking the rest).
  - Task 22: compile the unlock policy of `course.yml` to `manifest.unlock`; unknown values are treated as sequential and reported.
  - Task 30: add lesson titles and links to `outcomeEvidence`; do not record `helped` when a learner revisits a passed step (the flag is sticky).
  - Task 33 at the latest: fix the wording "Line 3 is scene heading." and "1 of 1 problems fixed".
  - Test gap worth closing: nothing covers the rule that a started checkpoint never re-locks.
- **Task 25 facts for later tasks:**
  - Manual check open (task 8 is merged): `uv run fountscreen --preview` shows the shell with the "course not built" notice, and the log has no CSP report.
  - `npm run smoke` runs the shell in headless Edge under the real CSP; extend it with each frontend task. `tests/js/fixtures/bridge-cases.json` runs against both the mock and the real Api: add a case for every new bridge rule.
  - Task 26 makes `openDialog` without `cancelValue` neutral. Tasks 28 and 35: `beforeunload`, a hung autosave call (warn the user), history after a refused Back.
  - Task 30 must put the settings returned by `choose_workspace` into the store.
  - No "Projects" entry in the top bar (app plan 9.1 lists one); projects open from My Scripts.

## 4. Process notes

- Sessions so far: the first session wrote task 1 and the probe but stopped before running either (the owner then switched accounts). The second session ran the probe, the hook checks, the review, the PR and the merge.
- The docs worktree is `../screenplay-tuts-docs` on `main`.
- Session 3 stopped mid-review of tasks 5, 6 and 9 (implementations committed in their worktrees, nothing pushed, no verdict saved). Session 4 committed the pending parser fixes, re-ran fresh reviews of all three, fixed the findings and merged them. Lesson: write each reviewer verdict to the scratchpad (or the PR) as soon as it arrives, so an interrupted session can resume without re-reviewing.
- Session 5 (2026-12-25): the hook reads `--body-file` before the command runs, so write the file in an earlier call, never in the same command. `gh pr merge` without `--delete-branch` plus `git push origin --delete` keeps the worktree. Rebase an unpushed branch before its PR and check with `git range-diff`.
- Session 5 ended on its 5-hour limit at 16:46 UTC on 2026-12-25 (reset 17:20 America/Sao_Paulo), with the task 13 re-review and the task 47 fixes in flight. Its reviewers' scripts, and the `check2.sh` it used, are only in its temporary scratchpad; don't rely on them.
- Worktrees `-checks`, `-progress` and `-workspace` hold merged branches and can be removed. Merged local `feat/*` and `fix/*` branches can be deleted.
