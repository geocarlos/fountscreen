# Implementation Checkpoint

Updated at every implementation stop (handoff `04`, section 1).

## 1. Status (2026-12-18)

| Task | PR | State |
|---|---|---|
| 1 RepoScaffoldingAndCi | [#1](https://github.com/geocarlos/fountscreen/pull/1) | CI green, reviewer approved head `be25ce7`. **Merge held for the owner's CSP decision** (section 2). |

**Resume at:** the owner's decision on section 2, then merge PR #1 (`gh pr merge 1 --merge --delete-branch`, only while the head is still `be25ce7`) and start task 2. Tasks 2 to 8, 9 to 24 and (after 3 and 7) 25 to 30 can then run as parallel chains.

## 2. Open owner decision: real-window CSP result (task 1)

Probe: pywebview 6.2.1, Python 3.14.10, WebView2 Edg/159, the exact app plan 10 policy, served from loopback.

- Bridge call, `el.style.setProperty`, `CSS.highlights`, `adoptedStyleSheets` and a local font all work under the strict policy.
- **One violation with pywebview's default window**: `style-src-elem`, blocked-uri `inline`. pywebview's default `text_select=False` makes `webview/js/customize.js` inject a `<style>` element with `user-select: none`.
- With `create_window(..., text_select=True)`: **no violations**.
- Proposed (no CSP exception): task 8 passes `text_select=True`, and the app sets `user-select` in its own `app.css` for UI chrome only. Never call `window.load_css` (`pywebview.api._loadCss` injects a `<style>` too). Task 54 repeats the probe on the frozen exe.

## 3. Facts from reviews and checks

- **Attribution hook** (`C:\Program Files\ClaudeCode\hooks\block-coauthor.js`, Bash tool only): it blocks both patterns and lets clean messages through. New gap: it cannot read Git Bash `/c/...` paths, so it blocks them as unreadable. Pass `-F`/`--body-file` as `C:/...` paths.
- **CI attribution check** follow-ups (deferred from PR #1):
  - The pattern is not anchored, so it false-positives on prose; this errs towards blocking.
  - Cosmetic evasions pass ("by" instead of "with", odd whitespace, split links).
  - A missing `origin/main` gives a raw stack trace, but it still fails closed.
- A PR body or comment that quotes the forbidden phrases fails the CI check. Describe them; don't quote them.

## 4. Process notes

- Sessions so far: the first session wrote task 1 and the probe but stopped before running either (the owner then switched accounts). The second session ran the probe, the hook checks, the review and the PR.
- The docs worktree is `../screenplay-tuts-docs` on `main`.
