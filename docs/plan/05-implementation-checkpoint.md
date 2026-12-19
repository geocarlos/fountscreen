# Implementation Checkpoint

Updated at every implementation stop (handoff `04`, section 1).

## 1. Status (2026-12-18)

| Task | PR | State |
|---|---|---|
| 1 RepoScaffoldingAndCi | [#1](https://github.com/geocarlos/fountscreen/pull/1) | Merged (`e83a774`) after the owner's CSP decision (section 2). |
| 2 PythonPathsSettingsFileio | | In progress. |

**Resume at:** task 2. After task 2, tasks 3 to 8, 9 to 24 and (after 3 and 7) 25 to 30 can run as parallel chains.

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

## 4. Process notes

- Sessions so far: the first session wrote task 1 and the probe but stopped before running either (the owner then switched accounts). The second session ran the probe, the hook checks, the review, the PR and the merge.
- The docs worktree is `../screenplay-tuts-docs` on `main`.
