# Implementation Checkpoint

Updated at every implementation stop (handoff `04`, section 1).

## 1. Status (2026-12-19)

| Task | PR | State |
|---|---|---|
| 1 RepoScaffoldingAndCi | [#1](https://github.com/geocarlos/fountscreen/pull/1) | Merged (`e83a774`) after the owner's CSP decision (section 2). |
| 2 PythonPathsSettingsFileio | [#2](https://github.com/geocarlos/fountscreen/pull/2) | Merged (`12254ed`). Round 1 review found 3 blocking bugs (temp-name race, UTF-16 corruption, lossy cp1252); all fixed and re-reviewed. |
| 3 PythonServerAndCsp | [#3](https://github.com/geocarlos/fountscreen/pull/3) | Merged (`c079e59`). Round 1 fixes: CSP missing on `index.html` aliases (now decided on the resolved file); `stop()` hung before `start()` and leaked the socket. |
| 4 PythonWorkspaceScripts | [#4](https://github.com/geocarlos/fountscreen/pull/4) | Merged (`8751351`). Round 1 fixes: unpaired surrogates raised a raw error; a new-file save could replace a file another process created meanwhile. |
| 9 FountainParserCore | not yet | In progress (worktree `../screenplay-tuts-engine`). |

**Resume at:** tasks 5 and 6 (backend) and task 9 (engine, in progress). Tasks 25 to 30 can start once task 7 is on `main`.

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

## 4. Process notes

- Sessions so far: the first session wrote task 1 and the probe but stopped before running either (the owner then switched accounts). The second session ran the probe, the hook checks, the review, the PR and the merge.
- The docs worktree is `../screenplay-tuts-docs` on `main`.
