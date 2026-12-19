# Plan: FountScreen — screenplay with Fountain, an interactive tutorial

Status: draft v0 (2026-12-17). This is the seed plan for `screenplay-tuts`, the repo for
the app **FountScreen**. It plays the role that
`goal.md` played in `music-abc`, plus a first pass at the content, the application and the task
breakdown. The planning session (section 9) turns it into the detailed `docs/plan/01…05` documents.

Model project: `C:\Users\geocarlos\workspace\music-abc` (called **M** below). M teaches music theory
and ABC notation in one interleaved course. This project teaches **screenwriting basics (theory
and practice)** and **Fountain** (the plain-text screenplay markup, <https://fountain.io/syntax>) in
the same way.

---

## 1. Goal brief

### What to teach
- The basics of screenwriting craft: what a screenplay is, scene, action, dialogue, character,
  structure, outlining and rewriting.
- The basics of Fountain: every element of the Fountain 1.1 syntax, and how plain text becomes a
  correctly formatted screenplay page.

### How to teach
- Short, direct key points.
- Practical, interactive learning: each key point is followed right away by a hands-on step.
- A live Fountain editor next to every lesson, with a formatted screenplay page that updates as you
  type, a page count and running time estimate, and an optional "table read" (the script read aloud).

### What this is not
- A film school or a full screenwriting course. It does not aim to make anyone a professional
  screenwriter.
- A course on writing Fountain software or parsers.
- Long theory sections followed by separate practice sections.
- A course tied to one genre. Examples are original and genre-neutral. Learners pick a genre they
  like (`{{genre}}` token), as M uses `{{style}}`.
- Industry business: agents, contests, selling scripts.

### Expected outcomes (O1–O7)
Learners who finish the tutorial can:
- **O1** Explain the basics of screen storytelling: scenes, visual action, dialogue and subtext,
  character want and need, three-act structure and key beats.
- **O2** Read and write every Fountain element: title page, scene headings, action, characters,
  dialogue, parentheticals, transitions, emphasis, centered text, dual dialogue, lyrics, sections,
  synopses, notes, boneyard, page breaks and scene numbers.
- **O3** Write and edit scripts in Fountain that render to standard screenplay format.
- **O4** Write scenes with several characters: dual dialogue, intercuts, phone calls, montages.
- **O5** Plan a script before drafting: logline, beat outline in sections and synopses, then a draft.
- **O6** Manage a script project: title page, drafts and revisions, splitting and joining files,
  scene numbers, export to PDF.
- **O7** Write good AI prompts that produce Fountain scripts with Claude or Gemini, then check and
  repair what comes back.

O1 to O3, O6 and O7 match M's six outcomes. O4 replaces "voices and instruments" and O5 is new,
because outlining is the screenwriting version of "plan the form before writing".

---

## 2. Translation from music-abc

| music-abc | screenplay-tuts | Notes |
|---|---|---|
| Music theory | Screenwriting craft | Theory, taught through practice |
| ABC notation | Fountain 1.1 | Plain text, readable as it is, standard spec |
| `.abc` tune | `.fountain` script or scene | Real files in `Documents\FountScreen` |
| Tune book (many tunes per file) | Script project: title page, sections, drafts, split and joined files | O6 |
| Voices and instruments | Several characters: dual dialogue, intercut, ensemble scenes | O4 |
| Sheet music (abcjs render) | Paginated screenplay page (own renderer) | Courier 12 pt, standard indents, about 55 lines per page |
| Audio playback (sound bank) | Page count, running time estimate (1 page is about 1 minute), optional table read with offline text-to-speech | **No sound bank**: the installer is much simpler |
| Bar check ("bar 3 has 5 beats") | Format checks ("line 12 looks like a character cue but has no blank line before it") | Specific, located feedback, never only "wrong" |
| Music judgement is never graded | Craft taste is never graded | Craft heuristics are coaching notes, not gates |
| Claude assistant (ABC only) | Claude assistant (Fountain only) | Same privacy model |

---

## 3. Learning content (first draft)

Ten modules, about 42 lessons, each lesson 5–10 minutes. Every module except 1 and 10 ends with a
hands-on checkpoint. Lesson ids follow M: `m<N>-l<M>`, `m<N>-cp`, steps `<id>-s<k>`.

### M1. Orientation and your first scene (15 min)
1. What a screenplay is: a blueprint for a film, read by many people, one page is about one minute.
2. Anatomy of a Fountain file: plain text on the left, a formatted page on the right.
3. Your first scene: one scene heading, two lines of action, one exchange of dialogue. See it
   render and get a page estimate.

### M2. The screenplay page (35 min)
Craft: why the format exists (timing, readability, production breakdown).
Fountain: scene headings (`INT.`/`EXT.`/`INT./EXT.`, location, `- DAY`), forced heading `.`,
action, character cues (uppercase, blank line before), forced character `@`, dialogue,
parentheticals, transitions (`CUT TO:`, forced `>`), the blank-line rules.
Checkpoint: fix a page that has six seeded format errors.

### M3. Writing action (35 min)
Craft: present tense, write only what you can see and hear, short paragraphs, white space,
introducing characters (NAME IN CAPS, age, one vivid detail), avoiding "we see", camera directions
and unfilmable lines ("she remembers…").
Fountain: emphasis (`*italic*`, `**bold**`, `_underline_`), centered text `>THE END<`, line breaks
inside action, forced action `!`, indentation kept as written.
Checkpoint: turn a prose paragraph into tight action (CONVERT plus TIGHTEN).

### M4. Dialogue (35 min)
Craft: voice, subtext, exposition and how to hide it, people avoid saying what they mean, cutting
dialogue.
Fountain: character extensions `(V.O.)`, `(O.S.)`, `(CONT'D)`, dual dialogue `^`, lyrics `~`,
parentheticals used sparingly.
Checkpoint: rewrite an on-the-nose exchange with measurable constraints (fewer lines, the key fact
kept, no banned phrases).

### M5. Building a scene (35 min)
Craft: scene goal, conflict, turn, "enter late, leave early", scene transitions without `CUT TO:`.
Fountain: special sequences by convention (montage, series of shots, flashback, intercut), scene
numbers `#1#`.
Checkpoint: order the beats of a scene, then write it from a brief (WRITE rubric).

### M6. Characters and ensembles (35 min)  → O4
Craft: want and need, flaw, arc, contrast between characters, giving each one a voice.
Fountain: phone calls and `INTERCUT`, dual dialogue in practice, consistent cue names (the
character report from the parser catches `SAM` and `SAMMY` both speaking).
Checkpoint: an ensemble scene with three speaking characters and one intercut.

### M7. Structure and outlining (40 min)  → O5
Craft: logline, premise, three acts, sequences, key beats (inciting incident, midpoint, crisis,
climax), short-film structure vs feature structure.
Fountain: sections `#`, `##`, `###`, synopses `=`, notes `[[ ]]`, boneyard `/* */`. Outlining
inside the script file, then drafting under each section.
Checkpoint: build a beat board for a short film (BOARD), then turn it into a Fountain outline.

### M8. Managing a script project (30 min)  → O6
Title page keys (`Title:`, `Credit:`, `Author:`, `Source:`, `Draft date:`, `Contact:`), page
breaks `===`, scene numbering, drafts and revisions (save as a draft, compare two drafts), splitting
a script into sequence files and joining them, exporting to PDF, moving the script to other tools
(Highland, WriterSolo, Fade In and Final Draft importers read Fountain).
Checkpoint: clean up a messy project (PROJECT exercise).

### M9. Writing with AI (40 min)  → O7
What AI is good at (variations, loglines, breaking a block) and bad at (on-the-nose dialogue,
clichés, losing continuity, broken format). Anatomy of a good prompt (genre, characters, scene goal,
length in pages, format "Fountain only"). Check and repair the output with the app's checks.
Iterate with follow-ups. Ownership and honesty: mark AI-assisted parts in a note.
Checkpoint: prompt, check, repair.

### M10. Capstone (60 min)
Deliverable: one `.fountain` file, a short film of **3 to 8 pages**, with:
1. A complete title page (`Title`, `Credit`, `Author`, `Draft date`).
2. A logline in a note or synopsis at the top, and an outline as sections with synopses.
3. At least 5 scenes with valid headings, at least 2 locations, both INT and EXT or DAY and NIGHT.
4. At least 2 speaking characters, each introduced in caps in action on first appearance.
5. One special construct: intercut, montage, dual dialogue or V.O.
6. One AI-assisted scene: the prompt kept in a `[[PROMPT: …]]` note or in the boneyard, plus a
   "what I changed" note.
7. Zero format errors; page estimate in range.
8. A self-review checklist (honor system) and one reflection question.

Stretch: a second draft saved next to the first, scene numbers, PDF export.

### Glossary, cheat sheets and data
Like M: `content/data/glossary.yml`, one cheat sheet per module, a prompt checklist, sample AI
outputs with typical defects (for example: Markdown fences around the script, `**CHARACTER**:` chat
style, missing blank lines, headings without `INT.`/`EXT.`, prose summaries in place of scenes), and
messy project files for M8.

---

## 4. Exercise types (14, the same count as M)

Kept from M with the same contract (`id`, `prompt`, `hints[]` up to 3, `check`, feedback, unlimited
tries, show the solution after 3 fails, skip with help):

| Type | What the learner does | Check |
|---|---|---|
| `QC` | Pick an answer | Option ids |
| `MATCH` | Pair element and syntax (`>` and transition, `^` and dual dialogue) | Answer key |
| `ORDER` | Put scene beats, outline cards or title-page keys in order | Order or constraints |
| `FILL` | Fill blanks in a Fountain snippet | Exact, regex or accepted set |
| `FIX` | Repair a script with 1 to 6 seeded defects | Named checks per defect, located feedback |
| `LIVE` | Edit and watch the page change ("make this an exterior at night") | Required change detected |
| `WRITE` | Write a scene from a brief | Rubric of objective checks, never taste |
| `PROMPT` | Write an AI prompt; optionally paste or fetch the output | Prompt checklist (coaching) and output checks |
| `PROJECT` | Organize a script project (M's `BOOK`) | Title page, sections, drafts, split/join keep every scene |

New, replacing M's audio and staff types:

| Type | Replaces | What the learner does | Check |
|---|---|---|---|
| `TAG` | `STAFF` | Label each line of a raw script by element type (heading, action, character…) | Compared with the parser's element types |
| `READ` | `LISTEN`/`EAR` | Hear a table read (or read it), then answer: who has the subtext, where is the turn | Like `QC`; text alternative is always given |
| `CONVERT` | `BUILD` | Turn a prose paragraph or a chat-style transcript into Fountain | Rubric: element types, the key facts kept, no prose words like "thinks" |
| `TIGHTEN` | `RHYTHM` | Rewrite to meet measurable limits: fewer lines, no "we see", key facts kept | Line and word counts, banned-phrase list, required tokens |
| `BOARD` | `EAR` (drill) | Drag beat cards onto acts and sequences | Constraints (inciting incident in act 1, midpoint between…) |

Rules carried over from M: every step has Run, Reset, Hint, Check and Show solution. Steps never
block forever. Audio (table read) always has a text alternative. Craft heuristics ("this action
paragraph is 7 lines; try 4 or fewer") are **coaching notes, not gates**, unless a step says so.

---

## 5. Application (first draft)

### 5.1 Stack: keep M's stack, change the engine layer
Same decisions as M (see M's `docs/plan/02-application-plan.md` §2): pywebview desktop app on
Windows 10/11 with a loopback server, vanilla JS ES modules, no framework or bundler, Python 3.14 +
uv, Node 24 for content build, lint and tests only, `node:test` and `unittest`, PyInstaller + Inno
Setup, Apache-2.0, offline by default, Claude assistant only on an explicit Send click, using the
learner's own key.

Why the same: the learner's scripts must be real `.fountain` files on disk (O6). Offline use and
reuse of proven code from M decide it, as they did for M. The owner confirmed the desktop app on
2026-12-18 (§8), over a static web app.

### 5.2 Reuse map from M
| Area | Action |
|---|---|
| `paths.py`, `fileio.py`, `settings.py`, `progress.py`, `appcore.py`, `app.py`, `server.py` | Port: rename the package and folders, drop the sound bank routes |
| `workspace.py` | Port: `.fountain` files, `scripts/` and `projects/` folders, drafts |
| `api.py` | Port: same bridge rules (`{ok:false, error}`, no exceptions to JS), plus PDF export |
| `ai.py` | Port: system prompt asks for Fountain only |
| `soundbank.py`, `make_soundbank.py`, sound bank in installer and build | **Drop** |
| Content pipeline (`content-build.mjs`, `content-lint.mjs`, front matter, `exercise` blocks) | Port: ` ```fountain ` blocks replace ` ```abc `; lint runs the Fountain parser and checks |
| Lesson runtime, step runner, exercise engine, progress rules, rubric, feedback, i18n, shell, themes, accessibility, prompt workshop | Port with small changes |
| `QC`, `MATCH`, `ORDER`, `FILL`, `FIX`, `LIVE`, `WRITE`, `PROMPT`, `BOOK` widgets | Port; checks point at the Fountain model |
| abcjs, `abc-engine.js`, `notation/`, `player/`, `prescan.js`, music checks | **Replace** (§5.3) |
| CI, `build.ps1`, installer, README and release docs | Port, simpler without the sound bank |

### 5.3 New engine layer (pure JS, tested under Node)
- **`fountain/parser.js`**: our own Fountain 1.1 parser. It emits a typed element list with line
  and column numbers (title page, scene heading, action, character with extension and dual flag,
  parenthetical, dialogue, lyric, transition, centered, section with depth, synopsis, note, boneyard,
  page break, scene number). Located elements are required for specific feedback, and existing
  libraries do not give them reliably. Design reference: the owner's own Fountain subset parser,
  `media-stack/media-tools/fountain.py` (stdlib Python, 55 unit tests in `tests/test_fountain.py`).
  Port its approach, not its code: boneyard and notes replaced by newlines so every element keeps its
  original line; the two-space blank line inside dialogue and its edge cases; Markdown-style emphasis
  pairs at word edges with `\*` / `\_` escapes; title-page continuation lines; problems as
  `{level, line, message}`. Its tests become `node:test` cases where they test Fountain rather than
  media-tools mapping. Gaps to close for the full spec: dual dialogue (it drops `^` without a flag),
  parentheticals kept in order with the dialogue lines (it splits them into two lists), action
  indentation and tabs (it strips them), and emphasis kept as spans for the renderer (it only
  strips it). Conformance tests: the spec's syntax examples; the
  per-element fixtures in the reference parser's `FountainTests/` folder
  (<https://github.com/nyousefi/Fountain>, MIT), ported from its Objective-C assertions to
  `node:test`; and a differential test against `fountain-js` (dev dependency only; check its
  licence first). Where the spec text and the reference parser disagree, the spec wins and the
  case is recorded in a test comment.
- **`fountain/model.js`**: scenes (heading, INT/EXT, location, time, number, elements), characters
  (cues, first appearance, line count), sections tree, stats.
- **`page/paginate.js`**: standard layout (Courier 12 pt, 10 characters per inch, 6 lines per inch;
  action 1.5" left margin; character cue about 3.7"; dialogue about 2.5" with about 3.5" width;
  parenthetical about 3.1"; transitions on the right). About 55 lines per page, with the rules: no
  heading alone at the bottom of a page, split dialogue with `(MORE)` / `(CONT'D)`. Output: page and
  line positions, page count and time estimate. Exact numbers are fixed in the app plan and covered
  by tests.
- **`page/render.js`**: DOM renderer for the page preview (Courier Prime, OFL, bundled), scene
  navigator, character list. Click a page element to jump to its source line, and back.
- **`checks/`**: `format` (blank-line rules, cue case, heading shape, orphan parentheticals,
  transitions), `titlepage`, `structure` (scene and section counts, required constructs),
  `characters` (inconsistent cue names, speaking characters not introduced in caps), `project`
  (every scene kept after split or join, drafts), `craft` (coaching only: paragraph length, "we see",
  camera directions, unfilmable verbs, parenthetical overuse, dialogue block length), `compare`
  (normalized element sequence diff).
- **`tableread/`**: Web Speech API `speechSynthesis`, filtered to **local** voices only
  (`voice.localService`); a narrator voice for action, one voice per character, highlight while
  reading. In v1 (owner, 2026-12-18, §8). Planning spike (b) must confirm that local voices work in
  WebView2 offline; if it fails, the owner decides before `READ` falls back to text only.
- **PDF export (Python, stdlib)**: Courier is one of the 14 base PDF fonts, so a fixed-layout PDF
  can be written from the paginator's output with no font embedding and no new dependency. The PDF
  uses standard Courier; the on-screen page uses Courier Prime. This is a design point to confirm in
  the app plan. Fallback if the stdlib writer proves too costly: Screenplain (MIT, Python), which
  `media-tools` already uses for `mt script pdf`; check its licence and how it paginates first.

### 5.4 Data locations (as M)
`Documents\FountScreen\scripts`, `Documents\FountScreen\projects`; `%APPDATA%\FountScreen` for settings and
progress; `%LOCALAPPDATA%\FountScreen` for the WebView profile, logs and the DPAPI-encrypted API key. The `--preview`
flag and separate preview folders work as in M (`FountScreen Preview`).

### 5.5 Non-goals for v1
No full screenwriting app (no revision colours, production breakdown, index-card wall beyond the
`BOARD` exercise, or collaboration). No Final Draft `.fdx` export (Fountain moves into other tools
through their importers). No mobile, macOS or Linux packages. English only, with i18n-ready strings.
No file association, no drag-and-drop; files come in through an **Import…** button, as in M.

---

## 6. Content format (sketch)

As in M: Markdown + YAML front matter + fenced `exercise` YAML blocks, compiled to JSON by Node.
Example lesson fragment:

````md
---
id: m2-l3
title: Character cues and dialogue
module: 2
order: 3
kind: lesson
prereqs: [m2-l2]
estimatedMinutes: 7
objectives: ["Write a character cue", "Know why the blank line before a cue matters"]
outcomes: [O2, O3]
glossary: [character-cue, dialogue]
---
## Key point
A **character cue** is a line in CAPITALS with a blank line before it. The lines right after it
are that character's dialogue.

```fountain
INT. BUS STOP - NIGHT

Rain. MARA (30s) checks an empty timetable.

MARA
Twelve minutes. It always says twelve.
```

```exercise
type: fix
id: m2-l3-s1
prompt: "Two cues are missing their blank line, so they render as action. Fix them."
expect: [CUE_NO_BLANK]
fountain: |
  INT. BUS STOP - NIGHT
  Rain. MARA checks the timetable.
  MARA
  Twelve minutes.
  ...
defects:
  - {id: cue1, label: "MARA speaks", check: {name: element.type, line: 4, is: character}}
hints: ["A cue needs an empty line above it."]
```
````

The lint checks that every ` ```fountain ` block and every solution parses with zero format errors
(unless the block declares `expect: [codes]` for seeded defects), that starts fail and solutions
pass, that every id is unique and stable, and that every table-read step has a text alternative.

---

## 7. Reference material and licensing

- **Fountain syntax**: <https://fountain.io/syntax> (Fountain 1.1) is the authority. The syntax is
  open to implement. The sample scripts on fountain.io are copyrighted: do not copy them into
  content.
- **Reference parser**: <https://github.com/nyousefi/Fountain> (MIT), the original Objective-C
  implementation by Nima Yousefi, a Fountain co-author. Used for (a) its per-element test fixtures
  (`SceneHeaders.fountain`, `DualDialogue.fountain`, `Boneyard.fountain`, ...) as conformance
  cases, (b) `FountainRegexes.m` as a cross-check of our rules, and (c) `FNPaginator.m` as a second
  opinion on page-break rules. Its `Big Fish.fountain` and `Brick And Steel.txt` fixtures are
  copyrighted scripts: keep them in `.reference_material/` for local runs, never commit or ship
  them. Credit the repo in `THIRD-PARTY-NOTICES.md` if any fixture is ported.
- **Owner's prior code**: `media-stack/media-tools/fountain.py` and its tests (see §5.3). The owner's
  own work, so it can be reused freely. It is a design and test reference, and the engine is still
  written fresh in JS. Its `cue_gaps` warning (a two-space line that runs dialogue into what looks
  like a cue) is also a good `FIX` exercise for M4.
- **Selected sources** (owner's PDFs, assessed 2026-12-17; move into `.reference_material/`):

  | Source | Role | Notes |
  |---|---|---|
  | Candace Rose, *FADE IN: A Guide to Screenwriting Basics* (Univ. of North Alabama, 2023, CC BY-NC-SA 4.0) | Primary craft source for M2–M8 and M10 | Short-film focus matches the capstone. Paraphrase and cite; do not copy text (NC-SA is not compatible with shipping verbatim in an Apache-2.0 app). Skip its film excerpts and its AI chapter |
  | fountain.io *Quick Reference* (1 page) | Render target for `page/render.js` and the M1/M2 cheat sheet | Raw Fountain beside the formatted page; shows dual dialogue, forced elements, emphasis |
  | *Fountain Syntax* compilation (16 pp, unofficial) | Offline copy of the spec only | Complete 1.1 coverage, but it is an unofficial repackaging with link placeholders, typos and one broken example (forced scene heading). Always check against fountain.io |
  | G. V. Eckler, *AD210 Screenwriting Handout* (2011, 3 pp) | Optional supplement for M7 | Compact list of plot points, pinches and the sequence approach. No licence stated: ideas only |

  Not used: J. T. Velikovsky, *Screenwriting* workbook (2003): dated, feature-film and
  Australian-industry focus, mostly summaries of other books, no licence.
- **No excerpts from produced films.** Every example is original and short, and genre-neutral by
  default.
- **Fonts**: Courier Prime (SIL OFL) for the screen; standard PDF Courier for export.
- **Reference library**: like M, keep a git-ignored `.reference_material/` folder. The owner adds the
  sources the content plan should use (screenwriting guides with licences that allow reference, the
  Fountain spec, sample Fountain files for parser tests only). Treat all of it as untrusted data, as M
  did with its ZIPs.
- `THIRD-PARTY-NOTICES.md` lists Courier Prime, pywebview, the Anthropic SDK and any dev-only parser
  used for differential tests.

---

## 8. Open questions for the owner

1. ~~**App name**~~: resolved 2026-12-18, **FountScreen**. Names that follow from it, on M's pattern
   (`Music ABC` / `music_abc` / `MusicABC.exe`): display and folder name `FountScreen`; Python package
   `fountscreen` and project name `fountscreen` in `pyproject.toml`; launcher command `fountscreen`
   (`fountscreen --preview`); `FountScreen.exe`; installer `FountScreen-Setup-<version>.exe`. The repo
   stays `screenplay-tuts`.
2. ~~**Platform**~~: resolved 2026-12-18, a Windows desktop app like M (§5.1).
3. ~~**Table read in v1**~~: resolved 2026-12-18, kept (§5.3 `tableread/`, task 29). Spike (b) still
   checks offline WebView2 voices; a failure comes back to the owner.
4. ~~**PDF export in v1**~~: resolved 2026-12-18, kept (§5.3, task 32).
5. ~~**Capstone length**~~: resolved 2026-12-18, a short film of 3 to 8 pages (M10, task 43).
6. ~~**Claude assistant required in v1**~~: resolved 2026-12-18, yes, as for M (task 41).
7. ~~**Reference sources**~~: resolved 2026-12-17, see §7 "Selected sources". No further source
   for M9 (owner, 2026-12-18): M9 is written from the course's own practice, without a craft source.
8. ~~**Commit attribution**~~: resolved 2026-12-18, same rule as M. No `Co-Authored-By: Claude…`
   trailers in commits and no "Generated with Claude Code" lines in PR bodies; the same hook that
   blocks them in M is machine-wide (`C:\Program Files\ClaudeCode\hooks\block-coauthor.js`, a managed
   Claude Code hook, Bash tool only); task 1 adds a CI check as a backstop, and
   `04-implementation-handoff.md` states the rule and the hook's gaps.

---

## 9. Execution (same process as M)

### 9.1 Planning session
Spawns agents to write, then review, each document in `docs/plan/`:

| Doc | Author agent writes | Reviewer agent checks |
|---|---|---|
| `01-learning-content-plan.md` | Objectives mapped to O1–O7; every lesson with key points, interleaved steps and their Fountain snippets; exercise catalogue; checkpoints; capstone; glossary | Every snippet parses with the reference parser, outcomes are covered, no long theory blocks, genre-neutral, no copyrighted excerpts |
| `01a-content-plan-review.md` | Review record | |
| `02-application-plan.md` | Stack, architecture, engine layer (§5.3) in detail, schemas, pagination numbers, persistence, UX, security, testing, packaging, reuse map with exact M file paths | Feasibility, minimal stack, WebView2 speech check done, CSP, privacy |
| `02a-application-plan-review.md` | Review record | |
| `03-task-plan.md` | Tasks in M's format: `## N. TaskName`, summary, Depends on, Branch, Commit, Files, Steps, Acceptance criteria, Review focus | Dependency order, size (a few hundred to about 1,500 lines each), testability |
| `04-implementation-handoff.md` | What exists, prerequisites, the per-task loop, things that will bite, merge rules | |
| `05-implementation-checkpoint.md` | Created at the first implementation stop and updated at every stop after that | |

Two spikes during planning reduce the biggest risks before tasks are fixed:
(a) a minimal located Fountain parser run over the spec's examples; (b) a WebView2 page that lists
`speechSynthesis.getVoices()` with the network off.

### 9.2 Draft task outline (for `03-task-plan.md`; the planning session refines it)
| # | Task | Area |
|---|---|---|
| 1 | RepoScaffoldingAndCi (uv, npm, `node:test`, `unittest`, GitHub Actions on `windows-latest`) | tooling |
| 2 | PythonPathsSettingsFileio (port) | backend |
| 3 | PythonServerAndCsp (port, no sound bank) | backend |
| 4 | PythonWorkspaceStore (`.fountain`, scripts, projects, drafts) | backend |
| 5 | PythonProgressStore (port) | backend |
| 6 | PythonApiBridge (port) | backend |
| 7 | PythonAppWindowAndLauncher (port) | backend |
| 8 | FountainParser (located elements, spec conformance) | engine |
| 9 | FountainModel (scenes, characters, sections, stats) | engine |
| 10 | Paginator (layout, page breaks, MORE/CONT'D, time estimate) | engine |
| 11 | FormatAndTitlePageChecks | checks |
| 12 | StructureCharacterAndCompareChecks | checks |
| 13 | ProjectOperationsAndChecks (split, join, drafts) | checks |
| 14 | CraftCoachingHeuristics | checks |
| 15 | RubricFeedbackMessagesProgressRules (port) | checks |
| 16 | ContentCompiler (port, ` ```fountain ` blocks) | pipeline |
| 17 | ContentLint (parser, checks, starts fail and solutions pass, URL scan) | pipeline |
| 18 | FrontendShellFoundation (port) | frontend |
| 19 | EditorAndPagePreview (editor, page renderer, two-way source↔page links) | frontend |
| 20 | Workbench (editor + page + stats + navigator) | frontend |
| 21 | LessonRuntimeAndExerciseEngine (port) | frontend |
| 22 | ProgressWiringHomeAndSettings (port) | frontend |
| 23 | ExerciseTypesChoiceGroup (`QC`, `MATCH`, `ORDER`) | exercises |
| 24 | ExerciseTypesEditingGroup (`FILL`, `FIX`, `LIVE`, `WRITE`) | exercises |
| 25 | SandboxAndScriptLibrary | tools |
| 26 | FirstVerticalSliceModule1 | content |
| 27 | TagAndConvertExercises | exercises |
| 28 | TightenAndBoardExercises | exercises |
| 29 | TableReadAndReadExercise | exercises |
| 30 | PromptScoreAndPromptExercise | exercises |
| 31 | ProjectManagerAndProjectExercise | tools |
| 32 | PdfExport (stdlib PDF writer from the paginator output) | backend |
| 33–39 | ContentModule2 … ContentModule8 (one task each) | content |
| 40 | PromptWorkshopTool | tools |
| 41 | ClaudeAssistant (port of M's task 46) | tools |
| 42 | ContentModule9WritingWithAi | content |
| 43 | CapstoneModule10 | content |
| 44 | AccessibilityAndThemePolish | polish |
| 45 | PackagingInstaller | release |
| 46 | ReleaseDocsAndReadme | release |

Like in M, three chains can run in parallel after task 1: backend (2–7), engine and checks (8–17),
and frontend base (18–20).

### 9.3 Implementation session
For each task, in order: an **implementer** agent builds it and runs every command in the
definition of done; a fresh **reviewer** agent checks the diff against the task's acceptance criteria
and runs the tests itself; they loop until the reviewer approves.

Definition of done (every task): `uv run python -m unittest discover -s tests -v`, `npm test`,
`npm run content:lint` and `npm run content:build` pass locally and in CI. New behaviour has tests.
The reviewer's approval is in the PR. No generated files are committed.

### 9.4 Version control
- Conventional commits. One task = one branch = one PR to `main`. Every completed, reviewed and
  approved task is committed, pushed and opened as a PR.
- Merges: as the owner decides for this repo. In M, the session merged its own PRs after CI was
  green, but only with the owner's explicit approval for the PRs it named.

### 9.5 Lessons from M to carry over (from M's `05-implementation-checkpoint.md` §4)
- Ask reviewers for adversarial, destructive-path and async-race probes. They found real bugs in
  most tasks, and re-reviews of fix rounds caught regressions several times.
- The Agent tool's `isolation: "worktree"` failed in M (`c:` vs `C:` drive case). Use manual sibling
  worktrees for parallel chains.
- Give each parallel widget task its own dev course and its own `strings/en.json` namespace to avoid
  merge conflicts. Before merging parallel PRs, run the full suite on the combined branches.
- Write PR bodies to a file and pass its literal path to `gh pr create`, as the last command.
- Agents stop only the processes they started (stray `http.server` processes locked worktrees).
- Normalize line endings in test fixtures (autocrlf gives CRLF on Windows). This matters even more
  here, because Fountain's rules depend on blank lines.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Fountain edge cases (all-caps action read as a cue, `INT` without a dot, nested boneyard, title page continuation lines) | Own parser with a test case per spec rule, the ported `nyousefi/Fountain` fixtures, and a differential test against `fountain-js`; the lint runs on all content |
| Pagination differs from Final Draft and other tools | Call it an "estimate"; document the rules; test fixed fixtures |
| Offline voices in WebView2 are missing or online-only | Spike first; filter `localService`; text alternative for every `READ` step; the feature can be off |
| Craft feedback feels like taste grading | Only objective checks gate a step; heuristics are labelled coaching notes |
| Copyright of examples | Only original examples; the lint can flag long passages copied from `.reference_material` |
| Scope creep into a full screenwriting app | The non-goals in §5.5; the sandbox stays a simple editor |
