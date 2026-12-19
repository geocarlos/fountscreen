# Review: Learning Content Plan (01)

Reviewer verdict: **approved after edits**. All seven outcomes are covered by steps, all 20 Fountain 1.1 elements and forms are taught and practised, checkpoints exist for modules 2 to 9, and the plan is genre-neutral and original. The defects found were in the snippets' stated line numbers, three checks that contradicted their own solutions, a defective start that did not read as described, and the code vocabulary. All were fixed in the plan file. Nothing committed.

## What was checked

- **Snippets.** Every ` ```fountain ` block (99 before edits, 96 after) was extracted by script and run through the spike parser (`spikes/fountain-parser/parser.mjs`); extra probes covered the prose-only solutions (forced heading, `!`, montage, intercut, lyrics, scene numbers, emphasis, title page). Where parser and document disagreed, the Fountain 1.1 text on fountain.io decided. The two-space lines (m4-l3 solution, cp4 start and solution) are present as exactly two spaces (verified with grep) and parse as intended.
- **Spec.** Each rule claim was checked against the fetched syntax page (heading list and scene numbers, forced elements, transition rule, centered text, emphasis and its `*69` example, title page keys and indentation, notes and two-space lines, boneyard, sections, error handling, changelog).
- **Codes.** Against the closed list and field names in `02-application-plan.md` sections 4.5, 5.1, 5.4 and 14.4.
- **Coverage.** O1 to O7 against steps; the 20-row element table against lessons; checkpoint presence; capstone criteria for objectivity; READ steps for text alternatives; lesson and time arithmetic (43 lessons, about 6.4 h).
- **Copying.** Word-run overlap between the plan and the four `.reference_material` PDFs plus the fountain.io text (6-word and 4-word runs, `python -I`).
- **Length.** 1,846 lines at the start; 865 of them are fenced snippets (99 blocks, against 15 in M's plan), which is what the content lint needs (start and solution per FIX, LIVE and TIGHTEN step).

## Snippet-parse results

| Result | Count |
|---|---|
| Blocks parsed | 99 |
| Solutions and read-only examples with zero error or warning problems | all (no info problems either, except lone-caps starts) |
| Defective starts that the spike parser flags with a warning or error | 8 (heading without blank, caps cue without blank above, dual without partner, two-space gap, unclosed note, messy file, cp2, AI sample) |
| Defective starts the parser reads without a problem, so the step is graded by what the element becomes (`element.type`, `emphasis.span`, ...) and, where 02 names a lookalike code, by that code | 13 (unclosed parenthetical, unforced `FADE OUT.`, caps action as cue, accidental italics, split speech, synopsis wrap, title page keys, duplicate scene numbers, inconsistent cue, uncapitalised intro, `EST.` line, `INTERIOR.`, chat-style cues) |
| Blocks where the stated reading or line number was wrong | 9, all fixed (see findings 1, 2, 4, 5, 6, 9) |

## Findings

| # | Severity | Finding | Fix applied |
|---|---|---|---|
| 1 | High | cp5 `WRITE` gates the page estimate at 0.5 to 1.5, but the plan's own solution (4 dialogue lines, about 19 rows) is about 0.35 page and would fail its own check | Range changed to 0.3 to 1.5, solution noted as about 0.35 |
| 2 | High | m6-l3 s1 check demanded "both speakers speak under their own heading", but the solution has MARA's lines after `.DEV'S CAR` with no heading of her own | Check rewritten: `> INTERCUT WITH:`, a forced heading for the second place, cues for both speakers after it; DEV given an age in the intercut so the introduction matches rule 4 |
| 3 | High | m9-l3 s2 start has no blank lines at all, so the spike parser reads the whole text as one cue `INTERIOR CAFE - DAY` with everything as its dialogue. `CUE_NO_BLANK_BEFORE` and `PAREN_AS_ACTION` could not fire as the step says | Start given one blank line after line 1; defects now listed with exact lines (`HEAD_NOT_RECOGNIZED` 1, `CUE_NO_BLANK_BEFORE` 4, `CHAT_STYLE_CUE` 6, `PAREN_AS_ACTION` 7); verified with the parser |
| 4 | Medium | Wrong located lines: m4-l3 s3 ("line 6", is 8); cp4(b) (line 4 and line 10, are 7/8 and 14; solution note "line 10 holds two spaces, line 6 is empty", is 13 and 7); m6-l2 s1 (line 9, is 5); m8-l2 s4 (line 5, is the second `#2#` on line 9) | Corrected; A7 states that lesson files use `{text, nth}` locators, not line numbers |
| 5 | Medium | m2-l2 s2 said a heading with text directly below "reads as a character cue". The spec is ambiguous here (it is an all-caps line with no blank after, which is also the cue rule); 02 and the spike choose Action plus `HEAD_NO_BLANK_AFTER` | Step now says "line 1 is not read as a heading: it stays Action". Spec ambiguity recorded for the app-plan reviewer below |
| 6 | Medium | `DIALOGUE_SPLIT` in 02 fires only on a remainder that starts lower-case or with continuing punctuation; the content's "Be early." and "Mind the step." start upper-case and would not be detected | Remainders are now "so be early." and "and mind the step."; start and solution updated. The defect is still checked by `element.type` |
| 7 | Medium | `CAPS_ACTION_AS_CUE` in 02 works from a sound-word list; the content used `SILENCE.` which is not a sound word | m2-l6 s2 and cp2 use `BANG.`; section 4 states that the list must contain `BANG` |
| 8 | Medium | cp2 "at least 4 of 6 (70%)": 4/6 is 67% | "70% of weighted checks (equal weights, so 5 of 6)" |
| 9 | Medium | m5-l4 s1 check "one forced heading containing MONTAGE" is ambiguous: `.MONTAGE ...` and `.END MONTAGE` both contain it | "a forced heading that starts `.MONTAGE`" |
| 10 | Medium | m4-l4: K2 claimed the page adds `(MORE)` and `(CONT'D)` on page splits, but no step or example ever crossed a page (02 14.4 item 6) | Option (a) chosen: K3 plus a read-only fixture example (`examples/split-speech.fountain`, `onePage:false`, about 45 rows of action then a 12-line OTTO speech) with a lint rule that its page model contains `(MORE)` and `(CONT'D)`, plus s5 QC. K2 now says typing `(CONT'D)` is optional and never doubled (02 rule 7) |
| 11 | Medium | No step covered the real title-page hazard (`Note: x` as the first line becomes a title page); `TITLE_PAGE_SUSPECT` was missing from the code list | m8-l1 K2 and a new `FIX` step (s2, `expect: TITLE_PAGE_SUSPECT`); code added to the table |
| 12 | Medium | Code vocabulary vs 02 5.4 | Plan's codes kept (02 adopted them); added `TITLE_PAGE_SUSPECT`; section 4 now defines "format errors" as error and warning levels, labels the lookalike codes as hints that gate only in a step that names them, requires every FIX defect to also be checked by `element.type`, and names the field forms `defects[].check`, `goal.checks`, `rubric[].check` and `{text, nth}` locators; `craft.*` rubric items carry `coaching: true` |
| 13 | Medium | m2-l3 K2/s3 claimed any number of blank lines is kept on the page. True in the spec, but 02 5.3 uses one fixed blank row before an action | The step no longer gates on it: K2 notes the spec and the app's normalised gap, s3 asks how to start a new paragraph. App-plan reviewer: decide whether to honour extra blank lines |
| 14 | Medium | Two examples mirror fountain.io's own examples: `*69 and then 23*` and the `END OF ACT ONE` / `ACT TWO` centred pair (both found by the overlap scan; the plan says no fountain.io samples) | `*70 and then 88*`; `END OF PART ONE` / `PART TWO` |
| 15 | Medium | Optional placement test | Dropped (02 14.4 item 1, as in M); sentence replaced, open point updated |
| 16 | Low | m7-l2 s1 "eight cards" but seven are listed | "seven cards" |
| 17 | Low | TAG item counts wrong: m1-l2 s2 ("3 items", is 5), m2-l3 s1 ("5 items", is 4) | Fixed |
| 18 | Low | "3 to 5 steps per lesson" but several lessons have 2 | "2 to 5" |
| 19 | Low | m1-l3 s2 "your scene is about 1/3 of a page" (the template solution is about 1/5) | Reworded to a general question about a 1/3-page scene |
| 20 | Low | m3-l1: objective "avoid camera directions" had no step; K1 called "we see" unfilmable (it is redundant, not unfilmable) | K1 reworded; s4 `QC` on a camera direction |
| 21 | Low | m9-l2 K1 was a nine-item list in one block | Split into K1 (items 1 to 5), s1 `MATCH`, K2 (items 6 to 9 plus reference prompt), s2 `PROMPT`, s3 `ORDER`; s2 notes that cp9 gates on the score |
| 22 | Low | m10-l1 s2 wording on the optional AI step contradicted "criterion 6 is required" | Clarified (can be done in 10.1 or 10.2; without a key use paste mode with any chat tool) |
| 23 | Low | TIGHTEN token matching unspecified (`sand` must match `sands`, `drip` must match `drips`, `rent` must match `Rent's`) | Catalogue: banned phrases whole word, required tokens as word prefixes |
| 24 | Low | m6-l4 s2 "Fountain 1.1 pairs only" is not a spec statement; cp5(a) listed beat labels, not cards; cp4(c) did not say which script; m2-l5 s4 lacked `FADE IN:` | Reworded or clarified; `FADE IN:` added as "no" |
| 25 | Low | m8-l5: PDF page count vs estimate ambiguous (title page) | Body page count (02 14.4 item 4) |
| 26 | Low | Length | Judged justified (the lint needs start and solution per defect step). Cut four prose-redundant solutions (m2-l5 s2, m5-l3 s1, m6-l2 s1, m8-l2 s2: now one sentence each) and the repeated items in section 10; 1,846 to about 1,815 lines. Further cuts would remove snippets the lint relies on |

Verified without change: every element in the 20-row coverage table is taught and has at least one step; lesson count 43 and time total about 6.4 h agree with the module table; READ steps (m1-l1, m4-l1, m4-l2, m5-l2, m6-l2, m6-l3) each state a text alternative and each question is answerable from the text; capstone criteria 1 to 7 are objective checks, 8 is honour system by design; M9 makes claims only about the course's own samples; no 6-word run overlaps FADE IN or AD210 beyond the book title; claims about other tools are limited to "other tools read Fountain, check each tool's import support".

## Reconciled code list (with 02 section 5.4)

Codes used in the plan, all in 02 5.4: `HEAD_NO_BLANK_AFTER`, `HEAD_NOT_RECOGNIZED`, `ACTION_AS_HEADING`, `CUE_NO_BLANK_BEFORE`, `CUE_BLANK_AFTER`, `CUE_LOWERCASE`, `CAPS_ACTION_AS_CUE`, `SPACE_LINE_RUNON`, `DIALOGUE_SPLIT`, `PAREN_UNCLOSED`, `PAREN_AS_ACTION`, `TRANS_NOT_FORCED`, `EMPH_UNCLOSED`, `EMPH_ACCIDENTAL`, `DUAL_NO_PREV`, `NOTE_UNCLOSED`, `BONEYARD_UNCLOSED`, `SYNOPSIS_MULTILINE`, `TITLE_KEY_NO_COLON`, `TITLE_VALUE_NOT_INDENTED`, `TITLE_PAGE_SUSPECT` (added), `SCENE_NUM_DUPLICATE`, `CUE_INCONSISTENT`, `CUE_NOT_INTRODUCED`, `CHAT_STYLE_CUE`. Mapping to the spike parser, for the task 8 author: `HEADING_NEEDS_BLANK_AFTER` to `HEAD_NO_BLANK_AFTER`; `CUE_NO_BLANK` to `CUE_NO_BLANK_BEFORE`; `CAPS_LINE_ALONE` to `CUE_BLANK_AFTER` (short letters-only line), `HEAD_NOT_RECOGNIZED` (heading shape), `TRANS_NOT_FORCED` (transition word); `DUAL_NO_PARTNER` to `DUAL_NO_PREV`; `DIALOGUE_GAP_LOOKS_LIKE_CUE` to `SPACE_LINE_RUNON`; `CUE_NO_DIALOGUE`, `TITLE_UNKNOWN_KEY` stay parser-internal info codes (not used in content).

## For the application-plan reviewer (disagreements with 02, not edited there)

1. **Heading with text directly below (5.1).** 02 and the spike read it as Action. The spec's literal rules also admit "character cue" (the line is all caps with no blank after). Keep the choice but record the spec ambiguity in the test comment; the content says only "not read as a heading".
2. **Blank lines (5.3).** The spec says extra blank lines in Action are passed through; 02 uses one blank row before an action. The content no longer relies on it. State the deviation in the in-app page help.
3. **`CAPS_ACTION_AS_CUE` detection by sound-word list** is fragile. The content grades by `element.type` too and uses `BANG`; add `BANG` to `craft-words.yml`. Consider also `SILENCE`, `SMASH`.
4. **Lookalike codes in `expect:`** (`HEAD_NOT_RECOGNIZED`, `TRANS_NOT_FORCED`, `PAREN_AS_ACTION`, `CHAT_STYLE_CUE`): lint compares `expect` exactly, so each FIX start must emit exactly the codes its step names. Task 17 should run this against the plan's starts (cp2 and m9-l3 s2 carry six and four codes).
5. **m4-l4 fixture.** `examples/split-speech.fountain` is new content data (section 4.2 layout does not list `examples/`); the lint needs a rule that its page model contains `(MORE)` and `(CONT'D)`.
6. **READ evidence anchors** (4.6) are not yet written for the six READ steps; the author of tasks 33 to 39 supplies them from the read-along text.
7. **Scene-number duplicate line** is reported on the second occurrence (m8-l2 s4, line 9); check that the model does the same.

## Left for the owner

Decided by the owner on 2026-12-18:

- cp9 does not gate on the "7 of 9" detectors. The nine checklist items are coaching notes, in cp9 as everywhere else; the checkpoint passes on the returned Fountain and its repair (zero format errors, two speaking characters, a valid heading, 70% of weighted checks).
- Capstone criterion 6 (one AI-assisted scene) stays required for every learner. Paste mode (any chat app, output pasted in) makes it possible without an API key.
- m8-l5 names no other screenwriting tool until someone checks which tools really import Fountain.

## Ready to commit

Yes for the plan, after the owner's go-ahead. Nothing was committed. `docs/plan/02-application-plan.md` was not edited.
