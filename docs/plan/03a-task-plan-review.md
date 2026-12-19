# Review: Task Plan (03) and Implementation Handoff (04)

Verdict: **approved after edits.** The 55-task plan follows M's format and bar, covers every part of the app plan and content plan, and its graph has no cycles. The defects were real gaps that would have stopped an implementer mid-task: tasks that used a module only a later task creates, a shared function nobody owned, a Python feature (autosave) with no bridge method, an attribution claim that was out of date, manual checks that could not be reached before the first real course exists, and a merge policy that did not say how an approval is recorded. All fixed in `03-task-plan.md` and `04-implementation-handoff.md`. Nothing committed.

## What was checked

- **Against `PLAN.md`** sections 8 (owner decisions), 9.1 to 9.5 (process, definition of done, version control, lessons from M) and the 46-task outline of 9.2 (the "Differences" table at the end of 03 accounts for every change).
- **Against the committed specs** `01`, `01a`, `02`, `02a`: every task's Files and Steps were traced for modules, fixtures, data files and bridge methods that a task uses, and each was matched to the task that creates it. The 25 format codes were assigned to a layer and a task (parser 9, format 15, model 11, cleanup 17; internal codes 9 and 12). Every dotted check name of 02 5.4 has an owner (14 to 19, 48 for `prompt.*`). Every module, exercise type and follow-up C2 to C6 was mapped to a task (coverage map added to 03).
- **Against M**: `03-task-plan.md` format (headings, summary, Depends on, Branch, Commit, Files, Steps, Acceptance criteria, Review focus; status legend added) and `05-implementation-checkpoint.md` section 4 (process lessons, see the list below).
- **Dependency graph by script** (`graph.py` in the session scratchpad, not committed): the overview table equals the per-task "Depends on" lines for all 55 tasks; no cycles; no forward edges; depths and longest path computed before and after the fixes.
- **The machine**: the attribution hook, `~/.claude`, `C:\Program Files\ClaudeCode`, git remote (`origin` is `geocarlos/fountscreen`).

## Findings

| # | Severity | Finding | Fix applied |
|---|---|---|---|
| 1 | High | **The attribution hook is not "unknown".** 04 and task 1 said M's `block-coauthor` hook has an unknown location and planned a project hook plus CI as the fallback. The hook is the managed, machine-wide `C:\Program Files\ClaudeCode\hooks\block-coauthor.js` (registered in `managed-settings.json`) and it fired during this review. Its real gaps: matcher `Bash` only (not PowerShell), no `gh pr merge` or `gh api`, whole-command-text scan (a Bash heredoc that quotes the phrases is blocked), cannot parse `--body-file "<path>";` | Task 1 and 04 section 3 step 5 state the path and the gaps and tell agents to use Bash for git and `gh`, to write files that quote the phrases with the Write tool, and to run `gh pr create` last. The planned project hook (`.claude/settings.json`, `tools/hooks/...`) was **removed as unjustified scope**; the CI check stays as the backstop (now case-insensitive, `fetch-depth: 0`, Markdown-link form); `.claude/settings.local.json` is git-ignored |
| 2 | High | **Autosave had no bridge.** Task 35 (and 02 8.5, 9.5, 10) needs crash-recovery drafts in `local_dir\autosave\`, but 02 3.2 lists no method and no task owned the Python side | Task 7 adds `autosave_write/list/read/discard` and `P/autosave.py` with tests; `api-methods.json` equals 3.2 plus these four; task 35 uses them. 02 follow-up C8 below |
| 3 | High | **Missing dependency edges.** (a) Task 28's problems panel needs cleanup codes (task 17) through `emittedCodes`; (b) task 19 counts "rendered lines" from the paginator (12); (c) task 44 extends the settings panel created in task 30; (d) tasks 31 to 34, 45 and 48 claim "the dev course lints" but lint (23) was not an ancestor, and lint had no way to target a dev course; (e) `diff.js` was created in task 45 but used by 32 (`live`) and 49 (workshop); (f) task 53 did not wait for task 37 (read controls, highlight contrast) and so neither did 54; (g) 52 relied on 46 only transitively | Edges added: 28 -> 17, 19 -> 12, 44 -> 30, 31/32/33/34/45/48 -> 23, 53 -> 37, 52 -> 46. Task 23 gets `--src <dir>` and `lintCourse(dir)`. `diff.js` moved to task 28 |
| 4 | High | **No owner for the "emitted set" function** shared by the content lint (C4), the problems panel and the tests, and task 15's C4 criterion required `CHAT_STYLE_CUE`, which task 17 creates | Task 17 owns `J/checks/emitted.js` and `codes-complete.test.js` (the union of all layers equals the 25 codes plus the listed internal and cleanup codes). Task 15 asserts the cp2 six-code set and the three-code part of m9-l3 s2; task 17 completes the four |
| 5 | High | **Manual checks unreachable.** Between task 22 and task 36 no course exists, so `uv run fountscreen --preview` (the owner check of tasks 25, 30, 35) had nothing to open; the app plan said the launcher "prints the command". Also task 37's by-ear result can change code in the same PR, which the auto-merge policy would have merged before the owner heard anything | Task 8: the window opens with a "course not built" notice; checks before 36 use `--preview --content-dir <built dev course>`; `content_root` is injected into server and `Api` so `content_hash` follows. Task 37 and 04 section 5: this one PR waits for the owner's verdict |
| 6 | High | **"Approval recorded in the PR" was undefined.** The owner's account cannot approve its own PR on GitHub, and a later push would silently void an approval | Approval = a PR comment by the session naming the reviewed head SHA; merge only if the head still equals it and CI is green on it (03 merging bullet, definition of done 3, 04 sections 3 and 5) |
| 7 | Medium | Pure checks (task 15, 19) read the sound-word and craft lists "from data" with no injection path (the YAML is compiled in task 22, after them) | `ctx.data = {craftWords}`; tests load YAML with `js-yaml` through a helper; the app and lint pass the compiled JSON; a check without data fails closed |
| 8 | Medium | `strings/en.json` was created by no task before task 14 wrote keys into it (task 25 ports `i18n.js` later) and the key-coverage test had no home | Task 1 creates it as `{}`; task 14 adds `helpers/strings.js` and `check-messages.test.js`; conventions: sorted keys, mind the comma between blocks |
| 9 | Medium | **"Four parallel widget tasks" was false**: 33 and 34 reuse task 32's `edit-common.js` | 03 and 04 now say 31 and 32 parallel, then 33 and 34 |
| 10 | Medium | **Content chain (38 to 43)**: sequential order looks needless but is justified: `prereqs[]` and `glossary[]` are linted against lessons and terms that must exist, and tasks share the glossary and snapshot. But 51 (Module 9) waited for 46 although the content plan says module 9 needs modules 1 to 3 | 51 now depends on 39 and 50 and its criteria limit `prereqs[]` to modules 1 to 3; the justification is written into 03; the manifest snapshot is one file per module and tests are per module (`content-mNN.test.js`) to cut collisions |
| 11 | Medium | Ownerless items: `stories/the-last-ferry` was in no compile list and `board.fromStory` in no widget; the cheat sheet tool (M's `cheatsheet.js`, 124 + 39 lines) was in no task; the sandbox "cheat sheet panel hook" had nothing behind it | 22 compiles `stories/<name>.json`; 34 implements `fromStory` through `cardsFromStory`; 36 owns the cheat sheet tool |
| 12 | Medium | Behaviour between tasks 22 and 36 undefined (no `course.yml`): compile or lint could fail CI on `main` | Compiler and lint print "no course yet" and exit 0 when `course.yml` is absent; all data files optional until their owner task |
| 13 | Medium | Task 10's differential test "skipped if `fountain-js` absent" contradicts "no skip left behind" (it is a devDependency) | Fails, never skips |
| 14 | Medium | Task 12 asked for "a test that fails if the placeholder remains" in the same task that adds it | Named `PLACEHOLDER_CUT`; task 13 deletes it and asserts it is gone |
| 15 | Medium | Task 6 re-validates the capstone project id on load, which needs the workspace (task 5, not an ancestor) | Existence through an injected `project_exists`, wired in task 7 |
| 16 | Medium | Task 27: font format left open ("TTF or woff2"), the `col-N` generator script unnamed, and "the reviewer checks a screenshot" is not a command | TTF decided; `tools/gen-page-css.mjs` with a regeneration test; `npm run smoke` measures each row's `left` against `col x cell width` |
| 17 | Medium | Tasks 8 and 25 both create `A/index.html` in parallel chains (add/add conflict) | Task 25 owns it; task 8's placeholder is conflict-resolved by taking 25's |
| 18 | Medium | Sizes: tasks 9, 14, 23 and 25 are the likely oversize ones (parser plus 62 ported cases, fuzz and 20 fixtures; registry plus seven families; 4.6's twelve lint rows plus C2, C3, C4, C6; shell, mock, tokens, fonts, smoke, a11y) | Pre-agreed split lines written into 9, 14 and 23 (25 was a single task in M and stays one) |
| 19 | Medium | Update method for pushed branches: 04 said "update the next branch from `main`" while M learned the classifier blocks `git push --force-with-lease`; `git switch main` fails inside a sibling worktree | Merge `origin/main` in and push normally for pushed branches; rebase only unpushed; worktrees start from `origin/main`; if the classifier blocks `gh pr merge`, report, do not work around |
| 20 | Low | Conventional-commit scope `validators` (tasks 20, 21) missing from the list; `docs(docs)` in task 55; `anthropic` licence entry missing from task 47; `prompt.*` detectors registered nowhere; spike-to-plan code names not asserted | Scope added; subject `docs: ...`; notice entry added to 47; 48 registers `prompt.*`; 9 gets a `PARSER_CODES` test against the five spike names |
| 21 | Low | M's 03 has a status legend and coverage tables; 03 had neither | Legend, critical path and coverage map added |
| 22 | Low | Upkeep docs (checkpoint, status markers) were not covered by "planning docs go straight to main" | Treated as planning docs, from a sibling docs worktree (assumption, see owner items) |

Verified without change: the three chains start correctly after task 1; the destructive-path and async-race probes are in the Review focus of 4, 5, 6, 22, 24, 26, 29, 30, 32, 35, 37, 45, 47, 49, 50; per-widget dev courses and namespaces; PR body by literal path as the last command; sibling worktrees instead of Agent isolation; agents stop only their own processes; two-space lines, CRLF twins, 54-row arithmetic, the CSP greps; the follow-ups C2 to C6, the real-window CSP check (tasks 1 and 54), the by-ear pitch check (37) and the spike-to-plan mapping (9) each sit in the acceptance criteria of a named task; every READ step (m1-l1, m4-l1, m4-l2, m5-l2, m6-l2, m6-l3) is covered by a task with `evidence`.

## Critical path and parallelism

- Longest chain: **24 tasks** (1, 9, 11, 12, 13, 16, 18, 21, 22, 23, 32, 33, 36, 38, 39, 40, 41, 42, 43, 46, 52, 53, 54, 55). Before the fixes it was 25; the shorter path comes from 51 no longer waiting for 46. Adding the lint edge to the widget tasks (23 -> 31 to 34) costs no depth because task 23 and task 29 sit at the same depth.
- **The three chains are genuinely parallel.** Backend ends at depth 6 (task 8). Engine and checks run to depth 10 (task 23). The frontend base (25 to 30) runs depth 6 to 11 and joins the engine chain at task 29 (depth 10), so it has one task of slack.
- **The frontend waiting for tasks 3 and 7 is justified**: the shell smoke runs under task 3's real server and CSP, and the bridge mock must mirror the method list that task 7 creates (`api-methods.json`). Dropping the edge would not shorten the critical path (22 gates 29, not the frontend) and would cost a late mock rewrite. It stays.
- The content lane (38 to 43, then 46, 52) is sequential for a stated reason (linted `prereqs[]`/`glossary[]`) and is the tail of the critical path; tool tasks 44 to 50 overlap it.

## Judgment calls of the author

| Call | Verdict |
|---|---|
| Attribution guard: look for M's hook first, else add `tools/hooks/block-attribution.mjs` plus a CI check | The hook exists (finding 1), so **the project hook is removed**; the CI check stays as the backstop for PowerShell, other machines and `gh api`. Task 1 confirms the hook fires and records its gaps |
| `--content-dir PATH` (preview only) | **Kept.** Small (server second root plus `parse_args`), preview-only, refuses folders without a manifest, and it is the only documented way to give the owner a ready check before task 36 and for widget tasks (M's repeated complaint). Extended so `content_hash` follows the override |
| Tag `v0.1.0` after owner approval | **Kept**, widened to "tag or publish a GitHub release" (public repo; whether to attach the installer is the owner's call) |
| TTF vs woff2 | **TTF as shipped upstream**, no conversion tool; `.woff2` mime stays only because task 3 already registers it |
| Generated vs hand-written `col-N` classes | **Generated**, committed between markers, with a test that regenerates and compares; script named |

## Left for the owner (genuine)

1. **Task 37 by-ear check** (pitch audible? rate? highlight follows?): the session holds that PR until you answer; numbered steps will be in the PR.
2. **Task 1 CSP result**: only if pywebview's own code violates the strict policy; otherwise nothing.
3. **After task 55**: approve tagging `v0.1.0` and publishing a release (and whether the installer is attached).
4. **Assumption to confirm** (not blocking): upkeep docs (`05-implementation-checkpoint.md`, status markers in 03) go straight to `main` like the planning docs. Say so if you want them through PRs.
5. Optional: enable branch protection on `main` requiring the CI check, so a merge on red CI is impossible even by mistake. The session cannot change repository settings.

## Follow-ups for other documents

- **C8 (for 02, not edited here):** add `autosave_write`, `autosave_list`, `autosave_read`, `autosave_discard` to the bridge table in 3.2 (task 7 implements them and says so).
- **C9 (for 02):** 4.5 lists `fromStory` for `board` and 4.2 lists `stories/`, but 4.4 does not list `stories/<name>.json` among the compiled artifacts; task 22 compiles it.

## Ready to commit

Yes: `03-task-plan.md`, `04-implementation-handoff.md` and this file, as planning docs straight to `main` once the coordinator has read them. Nothing was committed or pushed.
