# Learning Content Plan: Screenwriting Basics with Fountain

Status: v1 draft (2026-12-18), for review (01a-content-plan-review.md). Scope: content only (what is taught, in what order, with which hands-on steps). App and tech decisions belong to the application plan (02).

Sources used: `PLAN.md` (authoritative for goal, outcomes O1 to O7 and owner decisions); the Fountain 1.1 syntax on fountain.io (the authority for every rule below, read through the offline copies `Fountain.pdf` and `fountain-reference.pdf` and checked against each other); Candace Rose, *FADE IN: A Guide to Screenwriting Basics* (CC BY-NC-SA 4.0) for craft topics and their order (premise, structure, scene cards, outlines, conflict, climax, openings, characters, dialogue, formatting, rewriting), paraphrased and cited, never copied; G. V. Eckler's AD210 handout for the idea of plot points, pinches and sequences (ideas only). Module 9 has no craft source (owner decision, 2026-12-18): it is written from the course's own practice with the app's checks. Every example is original. The sample scripts on fountain.io, the film excerpts in the sources and the sources' own exercises are NOT used.

Design rules carried from the goal and from M (`music-abc`):
- Every lesson alternates "1 idea, then 1 action". In the lesson files each **K** (key point) is delivered immediately before the step that uses it, never as one text block up front; no lesson has more than 3 consecutive non-interactive points.
- Craft idea and its Fountain spelling are taught together ("a character cue" and `MARA` appear in one breath).
- Genre-neutral: examples are small original scenes; a `{{genre}}` thread (the learner picks a genre at the start; later WRITE and PROMPT briefs reuse it, default `drama`).
- Short: 5 to 10 minutes per lesson, 2 to 5 steps; 10 modules, 43 lessons, 8 checkpoints and a capstone, about 6.5 hours (about 4 hours of lessons, 1.5 hours of checkpoints, 1 hour of capstone).
- Format checks are specific and located ("line 4 looks like a character cue but has no blank line above it"). Craft heuristics are **coaching notes, never gates**, unless a step states a measurable constraint for that step only (TIGHTEN, CONVERT).

---

## 1. Learning objectives mapped to expected outcomes

| Goal outcome | Learner can... (measurable) | Lessons and checkpoints |
|---|---|---|
| O1 Explain screen-storytelling basics | Say why a screenplay shows only what can be seen and heard; write a scene goal and its obstacle; spot on-the-nose dialogue and rewrite it with subtext; state a character's want, need and flaw; write a logline; place key beats on a three-act board | m1-l1, m3-l1, m3-l2, m4-l1 to m4-l3, m5-l1 to m5-l4, m6-l1, m6-l2, m7-l1, m7-l2, cp3, cp4, cp5, cp7 |
| O2 Read and write every Fountain element | Recognise and write all 20 elements and forms in the coverage table below | see Fountain coverage table; m1 to m8, cp2 to cp8 |
| O3 Write and edit scripts that render to standard format | Write scenes whose elements are read by the parser as intended; fix seeded format errors; read the page preview and page estimate | m1-l3, all of m2, cp2, cp3, cp4, cp5, cp6, m10 |
| O4 Scenes with several characters | Dual dialogue, intercut, phone calls (V.O. versus intercut), a montage, an ensemble scene with three speakers and consistent cue names | m4-l4, m4-l5, m5-l4, m6-l2 to m6-l4, cp6, m10 |
| O5 Plan before drafting | Write a logline, build a beat board, turn it into a sections-and-synopses outline, draft under it, park text with notes and boneyard | m7-l1 to m7-l4, cp7, m10-l1 |
| O6 Manage a script project | Title page, page breaks, scene numbers, save and compare drafts, split and join files, export to PDF | m8-l1 to m8-l5, cp8, m10-l2 |
| O7 AI prompts for Fountain, then check and repair | Write a prompt against the nine-item checklist (coaching only), run the output through the app's checks, repair it by hand or by follow-up, mark AI-assisted parts honestly | m9-l1 to m9-l5, cp9, m10-l2 |

### Fountain 1.1 coverage (O2)

Checked against fountain.io "Fountain Syntax" and the Quick Reference. "Taught" is where the rule is first used in a step; "Revisited" is where a later step or checkpoint uses it again.

| # | Element or rule (spec section) | Taught | Revisited |
|---|---|---|---|
| 1 | Title page, keys `Title Credit Author(s) Source Draft date Contact`, inline and indented values, extra keys ignored | m8-l1 | cp8, m10 |
| 2 | Scene heading: `INT EXT EST INT./EXT INT/EXT I/E` plus `.` or space, case-insensitive, blank line before and after | m2-l2 | all |
| 3 | Forced scene heading `.` (single period plus alphanumeric; `...` is not a heading) | m2-l2 | m5-l4, m6-l3 |
| 4 | Scene number `#1#`, `#1A#`, `#I-1-A#` | m8-l2 | cp8 |
| 5 | Action, every line break kept, blank lines kept | m2-l3 | m3-l3 |
| 6 | Forced action `!` | m2-l6 (caps trap), m3-l5 | cp2 |
| 7 | Indentation and tabs kept in Action (tab = 4 spaces); not kept in centered text | m3-l5 | |
| 8 | Character cue (uppercase, blank before, none after, at least one letter) | m2-l4 | m6-l2 |
| 9 | Forced character `@` | m2-l4 | |
| 10 | Character extensions `(V.O.) (O.S.) (CONT'D)` and free text such as `(on the radio)` | m4-l4 | m6-l3 |
| 11 | Dialogue, manual line breaks, two-space "empty" line inside dialogue | m2-l4, m4-l3 | cp4 |
| 12 | Parenthetical | m2-l5 | m4-l1 |
| 13 | Dual dialogue `^` after the second cue | m4-l5 | m6-l4 |
| 14 | Lyrics `~` (always forced) | m4-l5 | |
| 15 | Transition (uppercase, blank before and after, ends in `TO:`); forced `>` | m2-l5 | m5-l3, m6-l3 |
| 16 | Centered text `>text<` (spaces allowed inside) | m3-l5 | m8-l2 |
| 17 | Emphasis `*` `**` `***` `_`, nesting, spaces matter, `\*` escape, not across line breaks | m3-l4 | m8-l1 |
| 18 | Section `#` to `###`, synopsis `=` | m7-l3 | cp7, m10 |
| 19 | Note `[[ ]]` inline or on its own line (blank line inside needs two spaces) | m7-l4 | m9-l5, m10 |
| 20 | Boneyard `/* */` (may span blank lines) and page break `===` | m7-l4, m8-l2 | m9-l5, m10 |

Not converted by Fountain (taught as one key point in m2-l1): quotes, dashes and ellipses stay as typed. Error handling ("when in doubt Fountain returns Action", no look-ahead past a blank line except in the boneyard) is taught in m2-l6.

---

## 2. Module overview

| # | Module | Lessons | Craft focus | Fountain focus | Time |
|---|---|---|---|---|---|
| 1 | Orientation and your first scene | 1.1 to 1.3 | a screenplay is a blueprint, one page is about one minute | file anatomy, heading, action, dialogue, live page | 15 min |
| 2 | The screenplay page | 2.1 to 2.6 | why the format exists | headings, action, cues, dialogue, parentheticals, transitions, blank-line rules, forced `. @ >` | 45 min |
| 3 | Writing action | 3.1 to 3.5 | see and hear only, present tense, introducing characters, white space | emphasis, centered, forced action, indentation | 40 min |
| 4 | Dialogue | 4.1 to 4.5 | voice, subtext, exposition, cutting | extensions, two-space line, dual dialogue, lyrics | 40 min |
| 5 | Building a scene | 5.1 to 5.4 | goal, conflict, turn, enter late and leave early, linking scenes | montage, flashback, series of shots by convention | 35 min |
| 6 | Characters and ensembles | 6.1 to 6.4 | want, need, flaw, arc, voice | cue consistency, phone calls, intercut, dual dialogue in practice | 35 min |
| 7 | Structure and outlining | 7.1 to 7.4 | logline, three acts, key beats | sections, synopses, notes, boneyard | 40 min |
| 8 | Managing a script project | 8.1 to 8.5 | drafts and revisions | title page, page break, scene numbers, split and join, PDF | 35 min |
| 9 | Writing with AI | 9.1 to 9.5 | what AI gets wrong on the page | prompt anatomy, validate, repair, iterate, attribution notes | 40 min |
| 10 | Capstone | 10.1 to 10.2 | integration | a short film of 3 to 8 pages | 60 min |

Checkpoint (hands-on, 5 to 10 min) at the end of modules 2 to 9. Module 1 ends with an early win (a rendered first scene) and module 10 with the capstone.

---

## 3. Lessons

Notation. **Obj** objectives. **K1, K2...** key points, each followed at once by the step that uses it. **s1, s2...** steps (id `<lesson id>-s<k>`), tagged with an exercise type from section 4. Snippets are Fountain 1.1 and are labelled:
- **Start**: what the learner sees. In `FIX` steps the start is deliberately defective: the parser reads it, but not as intended (the defect list says what it reads instead). The lint declares these with `expect: [codes]`.
- **Solution**: what a spec-conformant parser reads as intended. Always passes the step's check; the check accepts any equivalent answer, not only this one.
- A snippet marked *(fragment)* is part of a scene; the lint skips the "scene heading first" and "caps on first appearance" rules for it. Every other snippet follows those rules.
- Step text is a brief; authors finalize the wording. `{{genre}}` is the personalization token.
- Line numbers in this document are for explanation only. In the lesson files a defect or goal is located with `{text, nth}` (the nth element containing that text) and `lockedLines` where a template fixes the position, as in `02-application-plan.md` section 4.5; a `FIX` start declares `expect:` with exactly the codes its step names (section 4).
- A line holding only two spaces appears in m4-l3 and cp4; authors must keep the two real spaces (the lint rejects trimmed files; editors that strip trailing whitespace are configured per `.editorconfig`).

### Module 1: Orientation and your first scene

**1.1 What a screenplay is** (`m1-l1`) · O1
Obj: know that a screenplay is a blueprint that shows only what the camera sees and the microphone hears; one page is about one minute; pick a genre.

K1: A screenplay is a blueprint for a film, read by many people (actors, director, crew). It holds what we can see and hear, nothing else.
**s1 READ** hear (or read) the bakery scene, then pick what the camera can show. Pass: exactly the two visible options.
Alt (text alternative): the same script shown as a read-along with speaker labels and the action lines in a "Narrator" colour; all options are answerable from the text alone.
```fountain
INT. BAKERY - PRE-DAWN

Ovens glow. ILSE (40s) slides out a tray, burns her thumb, says nothing.

BOY (10) watches from the doorway.

BOY
Is it ready?

ILSE
Almost.
```
Options: the ovens glow (yes); Ilse burns her thumb (yes); Ilse is tired of this job (no, not shown); the boy is hungry (no, not shown).

K2: One page is about one minute of screen time. A 90-page script runs about 90 minutes.
**s2 QC** "A 12-page short film runs about...?" (12 minutes). Pass: option id.

K3: This course uses small scenes in any genre.
**s3 QC** (preference, never graded) pick a genre from a list (drama, comedy, thriller, science fiction, romance, family, ...) and an optional first name for your main character; stored as `{{genre}}` and `{{hero}}`.

**1.2 Anatomy of a Fountain file** (`m1-l2`) · O2
Obj: know that Fountain is plain text and the page on the right is built from it; know that the shape of a line decides its element.

K1: Plain text on the left, a formatted screenplay page on the right. The golden rule of Fountain: make it look like a screenplay.
**s1 MATCH** pair each raw line of the sample with its element label (heading, action, character, dialogue). Pass: answer key.
```fountain
EXT. HARBOR - DAWN

Fog. A ferry waits at the dock.

KIRA (30s) checks her watch.

KIRA
Late again.
```
K2: Blank lines separate elements. Fountain guesses the element from the line's shape, so there are no menus and no tags.
**s2 TAG** (5 items) tap each line of the sample above in the editor and label it. Pass: equals the parser's element types (lines 1, 3, 5, 7 and 8).
**s3 LIVE** change `DAWN` to `NIGHT` and watch the heading change on the page. Check: heading text contains `NIGHT`.

**1.3 Your first scene** (`m1-l3`) · O3
Obj: write one scene heading, action lines and an exchange of dialogue; read the page count.

K1: A scene is a heading, some action, and dialogue when people speak.
**s1 WRITE** write a scene from the template; the page shows an estimate. Rubric: one valid heading; at least one Action paragraph; at least two cues, each followed by dialogue; zero format errors.
Start:
```fountain
[[Your genre: {{genre}}. Write a heading, two lines of action and a short exchange.]]

INT. 
```
Solution (one of many):
```fountain
INT. LAUNDROMAT - NIGHT

Machines hum. MARA (30s) sits on a dryer, shoes off. A timer BUZZES. She doesn't move.

DEV (50s) mops around her feet.

DEV
Closing in ten.

MARA
Then I have ten.
```
K2: The page counter is an estimate (about one minute per page).
**s2 QC** "A scene that fills 1/3 of a page runs about...?" (20 seconds).
**s3 LIVE** make your scene an exterior at night. Check: heading starts with `EXT` and contains `NIGHT`. The scene is saved to "My Scripts" (used again in module 8).

### Module 2: The screenplay page

**2.1 Why the page looks the way it does** (`m2-l1`) · O3
Obj: know why the format is fixed; see element positions on the page.

K1: Fixed font (Courier), fixed margins and fixed element positions make a page about a minute and let the crew read any script the same way.
**s1 MATCH** pair each element with who uses it first: scene heading (scheduling: where and when), character cue (casting), action (props, effects, stunts), transition (the editor). Pass: answer key.
K2: Fountain keeps your punctuation as typed. It does not turn dashes, quotes or dots into other symbols, like a typewriter.
**s2 LIVE** type `...and then` and `--` in an action line; the page shows them unchanged. Check: both appear in the rendered text.
K3: You type flat text. The page adds margins, indents and spacing.
**s3 LIVE** add six lines of action to a one-line scene and watch the page fraction grow. Check: the page estimate increased.

**2.2 Scene headings** (`m2-l2`) · O2 O3
Obj: write headings; force a heading; know that a heading needs blank lines around it.

K1: A heading is `INT.` or `EXT.`, a place, a dash and a time: `INT. GARAGE - DAY`. Also accepted: `EST`, `INT./EXT`, `INT/EXT`, `I/E`, followed by a dot or a space, in any case. New place or new time means a new scene.
**s1 FILL** complete the heading for "outside, on a roof, at dusk". Start: `___. ROOFTOP - ___`. Accepted: `EXT` and `DUSK`.
K2: A heading needs a blank line before and after it.
**s2 FIX** the heading has no blank line below, so line 1 is not read as a heading: it stays Action (`HEAD_NO_BLANK_AFTER`, line 1).
Start (defective):
```fountain
INT. GARAGE - DAY
A workbench, a single bulb. NOEL (50s) sands a wooden frame.
```
Solution:
```fountain
INT. GARAGE - DAY

A workbench, a single bulb. NOEL (50s) sands a wooden frame.
```
K3: It must begin with `INT`, `EXT` or one of the others; "INTERIOR" is not one of them.
**s3 FIX** line 1 reads as Action (`HEAD_NOT_RECOGNIZED`).
Start (defective):
```fountain
INTERIOR. GARAGE - DAY

Dust on everything.
```
Solution: `INT. GARAGE - DAY` as line 1.
K4: Any line can be forced to be a heading with one leading period: `.UNDER THE BRIDGE`. The period is not shown. `...` and `. ` (period, space) do not force.
**s4 LIVE** make the sub-location line a heading. Check: line 5 is a scene heading.
Start:
```fountain
EXT. RIVERBANK - NIGHT

Mud and reeds.

UNDER THE BRIDGE

Rain drips from the girders.
```
Solution: line 5 is `.UNDER THE BRIDGE`.
**s5 QC** which line is a heading: `.ROOFTOP` (yes), `...ROOFTOP`, `. ROOFTOP`, `..ROOFTOP` (no).

**2.3 Action** (`m2-l3`) · O2
Obj: know that Action is the default element and that line breaks are kept.

K1: Action is any text that is not another element. When in doubt, Fountain keeps your text as Action.
**s1 TAG** (4 items) label the lines of the museum scene. Pass: parser's types.
```fountain
INT. MUSEUM - NIGHT

A GUARD (50s) walks the empty hall. His flashlight finds a painting.

GUARD
Still there.
```
K2: Every line break you type is kept. A blank line starts a new paragraph. (The Fountain spec passes extra blank lines through as blank space; this app's page uses one standard gap, so spacing is not a tool for the learner here.)
**s2 LIVE** turn one long line into three one-line beats (use Enter). Check: three Action lines. Coaching: short lines are easier to read.
**s3 QC** "How do you start a new paragraph of Action?": leave a blank line.

**2.4 Character cues and dialogue** (`m2-l4`) · O2 O3
Obj: write a cue and its dialogue; force a cue.

K1: A character cue is a line in CAPITALS with a blank line above it and no blank line below it. The lines right below it are that character's dialogue. A cue needs at least one letter (`R2D2` works, `23` does not).
**s1 FIX** two defects: `MARA` has no blank line above (reads as Action, `CUE_NO_BLANK_BEFORE`, line 4); `DEV` has a blank line below (reads as Action, `CUE_BLANK_AFTER`, line 7).
Start (defective):
```fountain
INT. BUS STOP - NIGHT

Rain. MARA checks the empty timetable. DEV (20s) waits beside her.
MARA
Twelve minutes. It always says twelve.

DEV

Twelve? It said ten last week.
```
Solution:
```fountain
INT. BUS STOP - NIGHT

Rain. MARA checks the empty timetable. DEV (20s) waits beside her.

MARA
Twelve minutes. It always says twelve.

DEV
Twelve? It said ten last week.
```
K2: To use lowercase letters in a name, force the cue with `@`: `@McKAY`.
**s2 FILL** Start:
```fountain
INT. LAB - DAY

MCKAY (40s) labels a tray.

@___
Samples are in the fridge.
```
Accepted: `McKAY` (the name written with its lowercase letters, matched exactly; the lint compares cue names with their introductions ignoring case).
**s3 QC** which are cues: `MARA` (yes), `Mara` (no), `23` (no), `R2D2` (yes).
**s4 WRITE** write two lines of dialogue each for two speakers on a shared bus stop. Rubric: two cues alternate; no blank lines inside a block; zero format errors.

**2.5 Parentheticals and transitions** (`m2-l5`) · O2
Obj: write a parenthetical; write a transition; force one.

K1: A parenthetical is a line in `( )` directly below a cue (or between dialogue lines). Coaching: use it sparingly; if it holds the whole meaning, the line is probably weak.
**s1 FIX** the parenthetical is missing its closing bracket, so it reads as Dialogue (`PAREN_UNCLOSED`, line 2).
Start (defective, fragment):
```fountain
MARA
(checking the timetable
Twelve minutes.
```
Solution (fragment): line 2 is `(checking the timetable)`.
K2: A transition is an UPPERCASE line that ends in `TO:`, with a blank line before and after: `CUT TO:`. Coaching: scene headings already cut; use a transition on purpose.
**s2 LIVE** add `CUT TO:` between the two scenes. Check: a transition element between the two headings.
Start:
```fountain
INT. BUS STOP - NIGHT

MARA boards the bus. The doors close.

INT. APARTMENT - NIGHT

MARA drops her keys in a bowl.
```
Solution: the start with `CUT TO:` and a blank line on each side inserted between the two scenes.
K3: Only lines ending in `TO:` are transitions on their own. Any other transition needs `>` in front: `> FADE OUT.`
**s3 FIX** `FADE OUT.` reads as Action (`TRANS_NOT_FORCED`, line 3).
Start (defective, fragment):
```fountain
MARA watches the bus pull away.

FADE OUT.
```
Solution (fragment): line 3 is `> FADE OUT.`
**s4 QC** which are transitions by themselves: `CUT TO:` (yes), `DISSOLVE TO:` (yes), `FADE OUT.` (no), `SMASH CUT:` (no, it does not end in `TO:`), `cut to:` (no, not uppercase), `FADE IN:` (no, it does not end in `TO:`; force it with `>`).

**2.6 The blank-line rules** (`m2-l6`) · O2 O3
Obj: read a script the way the parser does; handle the all-caps trap; know the error rule.

K1: The rules in one table. Heading: blank above and below. Cue: blank above, none below. Dialogue: right under the cue, ends at a blank line. Transition: blank above and below. Everything else is Action.
**s1 TAG** (8 items) label the harbour lines. Pass: parser's types.
```fountain
EXT. PIER - DUSK

Waves slap the posts. RUTH (60s) coils a rope.

RUTH
(calling out)
Last boat's gone.

CUT TO:

INT. BOAT HOUSE - NIGHT

A lamp burns.
```
K2: An all-caps line of Action with a blank line above and text below is read as a cue. Force it with `!`.
**s2 FIX** `BANG.` reads as a cue and the next line as its dialogue (`CAPS_ACTION_AS_CUE`, line 5).
Start (defective):
```fountain
INT. ARCHIVE - NIGHT

Rows of shelves.

BANG.
A door slams open.
```
Solution: line 5 is `!BANG.`
K3: Fountain never looks past a blank line for a closing mark (except in a boneyard), so a typo can only damage one paragraph.
**s3 QC** "You forget the closing `)` of a parenthetical. What is affected?": only that block.

**Checkpoint 2** (`m2-cp`) · O2 O3: `FIX` a page with six seeded defects. Weighted checks, one per defect: heading shape (`HEAD_NOT_RECOGNIZED`, line 1), cue with no blank above (`CUE_NO_BLANK_BEFORE`), parenthetical not closed (`PAREN_UNCLOSED`), cue with blank below (`CUE_BLANK_AFTER`), all-caps action (`CAPS_ACTION_AS_CUE`), unforced `FADE OUT.` (`TRANS_NOT_FORCED`).
Start (defective):
```fountain
INTERIOR. CORNER SHOP - DAY

Shelves of tinned fruit. TEO (40s) restocks.
TEO
(counting under his breath
Forty-one, forty-two.

PIA (20s) enters, shaking off rain.

PIA

Is the kettle on?

BANG.
A tin hits the floor. Teo freezes.

FADE OUT.
```
Solution:
```fountain
INT. CORNER SHOP - DAY

Shelves of tinned fruit. TEO (40s) restocks.

TEO
(counting under his breath)
Forty-one, forty-two.

PIA (20s) enters, shaking off rain.

PIA
Is the kettle on?

!BANG.
A tin hits the floor. Teo freezes.

> FADE OUT.
```
Pass: 70% of weighted checks (equal weights, so 5 of 6); feedback lists fixed and remaining defects with line numbers and links back to the lessons (m2-l2, m2-l4, m2-l5, m2-l6).

### Module 3: Writing action

**3.1 Write what we can see and hear** (`m3-l1`) · O1 O3
Obj: write in present tense; keep to what can be seen and heard; avoid camera directions.

K1: Write in the present tense and only what the camera and the microphone can catch. "She remembers" and "he feels sad" cannot be filmed. "We see" and camera moves (`PAN TO`, `CLOSE ON`) add nothing: just describe what happens and leave the shots to the director.
**s1 QC** pick the unfilmable line: "KAI checks the lock twice" / "KAI remembers his father's lock" / "The lock clicks".
K2: Show the feeling with something we can see.
**s2 TIGHTEN** rewrite so no line contains a banned phrase and the key fact stays. Gate in this step only: banned `we see`, `remembers`, `feels`, `thinks`, `realizes` (whole words); required tokens `sand` and `frame`.
Start:
```fountain
INT. WORKSHOP - DAY

We see NOEL (50s) sanding a frame. He remembers his father and feels sad.
```
Solution (one of many):
```fountain
INT. WORKSHOP - DAY

NOEL (50s) sands a frame. He stops. His thumb finds carved initials: R.N.
```
**s3 QC** which line is in the present tense: "MARA walked in" / "MARA walks in" / "MARA will walk in".
**s4 QC** which line is a camera direction the writer can leave out: "CLOSE ON the lock." / "The lock clicks." / "KAI checks the lock."

**3.2 Introducing a character** (`m3-l2`) · O1 O3
Obj: introduce a character in capitals with an age and one vivid, visible detail.

K1: On first appearance write the NAME in CAPITALS, an age (in brackets or like `40s`) and one detail we can see. After that, use normal case in action.
**s1 FIX** the first mention is not capitalised (`CUE_NOT_INTRODUCED` once `MARTA` speaks).
Start (defective):
```fountain
INT. NEWSROOM - NIGHT

Marta, early 40s, a tired reporter, types fast.

MARTA
Who has the file?
```
Solution:
```fountain
INT. NEWSROOM - NIGHT

MARTA (40s), ink on her cuff, types fast.

MARTA
Who has the file?
```
K2: "Kind-hearted" can't be photographed. "She hums out of tune" can.
**s2 QC** pick the filmable detail from four.
**s3 WRITE** introduce two characters in a {{genre}} scene. Rubric: both in capitals on first mention; each has an age; each introduction is 2 lines or fewer (coaching only); zero format errors.

**3.3 Short paragraphs and white space** (`m3-l3`) · O1 O2
Obj: break up long Action; know that Fountain keeps line breaks.

K1: Action paragraphs of 1 to 4 lines read fast. One new image or beat is a new paragraph. White space is part of the page.
**s1 TIGHTEN** cut the block to 45 words or fewer, split into paragraphs, keep `IRIS`, `seat` and `window`. Gate in this step only: word count and tokens.
Start:
```fountain
INT. TRAIN CARRIAGE - DAY

The carriage is crowded and loud, with people everywhere carrying bags, coats, umbrellas and parcels, and a child is crying near the doors while a man in a grey suit reads a newspaper and keeps turning the pages noisily, and IRIS (20s) pushes through the crowd trying to find a seat, but every seat is taken, so she stands by the window and watches the countryside slide past.
```
Solution:
```fountain
INT. TRAIN CARRIAGE - DAY

Crowded. A child cries by the doors.

IRIS (20s) pushes through bags and umbrellas. Every seat is taken. She stands at the window. Fields slide past.
```
K2: Fountain takes every line break as intent, so you control the rhythm.
**s2 LIVE** split one paragraph into a three-line "reveal" (three Action lines). Check: at least 3 Action lines in the paragraph block. Coaching: a one-line paragraph is a strong beat.

**3.4 Emphasis** (`m3-l4`) · O2
Obj: write italics, bold, underline and combinations; escape and avoid accidental emphasis.

K1: `*italics*`, `**bold**`, `***bold italics***`, `_underline_`. Underline is separate from italics (screenplays use both). They combine: `_an *italic* word inside underline_`.
**s1 MATCH** pair markup with its effect.
K2: Emphasis marks must touch the text and stay on one line.
**s2 LIVE** italicise `locked`. Check: italic span on `locked`.
Start:
```fountain
TEO reads the sign. It says OPEN, but the door is locked.
```
Solution: `TEO reads the sign. It says OPEN, but the door is *locked*.`
K3: Spaces matter. `*70 and then 88*` turns the middle italic by accident. Escape with a backslash.
**s3 FIX** make the asterisks literal (`EMPH_ACCIDENTAL`, line 1).
Start (defective, fragment):
```fountain
DEV dials *70 and then 88*, and hangs up.
```
Solution (fragment): `DEV dials \*70 and then 88\*, and hangs up.`
**s4 FIX** emphasis does not cross a line break (`EMPH_UNCLOSED`, lines 1 and 2).
Start (defective, fragment):
```fountain
MARA whispers, *please
don't go.*
```
Solution (fragment): `MARA whispers, *please don't go.*` on one line.

**3.5 Forced action, centered text and indentation** (`m3-l5`) · O2
Obj: force Action; centre a line; keep indentation.

K1: `!` forces a line to be Action. Useful when Action would be read as another element.
**s1 FIX** `EST. 1962...` is read as a heading (`ACTION_AS_HEADING`, line 3).
Start (defective):
```fountain
EXT. DINER - DAY

EST. 1962 is painted on the awning in flaking gold.

A bell jingles as the door opens.
```
Solution: line 3 is `!EST. 1962 is painted on the awning in flaking gold.`
K2: `>THE END<` is centred text (spaces inside are allowed: `> THE END <`).
**s2 FILL** Start:
```fountain
MARA closes the door behind her.

>___<
```
Accepted: `THE END` (any case; spaces around allowed).
K3: In Action, leading spaces and tabs are kept (a tab counts as four spaces), so you can indent by hand. Centred text ignores them.
**s3 LIVE** indent the note text so it looks like a card (at least 3 spaces on lines 3 and 4). Check: lines still Action, indent kept.
Start:
```fountain
TEO unfolds the note. Inside, in pencil:

Meet me at the pier.
Nine o'clock.
```
Solution:
```fountain
TEO unfolds the note. Inside, in pencil:

     Meet me at the pier.
     Nine o'clock.
```

**Checkpoint 3** (`m3-cp`) · O1 O3: (a) `CONVERT` prose to Fountain; (b) `TIGHTEN` a flabby paragraph.
(a) Prose given: "On a rainy evening Dara walked into the pharmacy, which was closing. She felt nervous because she had a letter to deliver. The pharmacist, Mr. Okoye, asked her if she needed anything. She said no, put the letter on the counter and left without a word." Rubric: one valid heading; `DARA` and `OKOYE` introduced in capitals; at least one dialogue block; words `felt`, `nervous`, `was closing` absent (gate for this step); tokens `letter`, `counter`, `rain` kept; zero format errors.
Solution:
```fountain
INT. PHARMACY - EVENING

Rain on the windows. OKOYE (60s) flips the sign to CLOSING.

DARA (20s) slips in, dripping. Her hand tightens on a sealed letter.

OKOYE
Can I help you?

DARA
No.

She sets the letter on the counter. Leaves. The bell rings behind her.
```
(b) Start:
```fountain
INT. WAREHOUSE - NIGHT

We see a large dark warehouse. Suddenly, we see KAI (30s) begin to walk slowly toward a door at the far end of the building. We hear a dripping sound. Kai starts to look nervous as he reaches for the handle.
```
Gate: banned `we see`, `we hear`, `suddenly`, `begins to`, `starts to`, `nervous`; tokens `KAI`, `door`, `handle`, `drip`; 35 words or fewer.
Solution:
```fountain
INT. WAREHOUSE - NIGHT

Dark and huge. Water drips somewhere.

KAI (30s) crosses to the far door. His hand hovers over the handle.
```
Pass: 70% of weighted checks.

### Module 4: Dialogue

**4.1 Voice** (`m4-l1`) · O1 O3
Obj: give two characters different ways of speaking.

K1: A voice is length of sentences, favourite words and what a person avoids. Cover the cues: you should still know who is talking.
**s1 READ** hear (or read) the repair shop exchange; answer "Which character is more anxious?" (BEN). Alt: read-along with speaker labels.
```fountain
INT. REPAIR SHOP - DAY

ORLA (50s) taps a wristwatch on the counter. BEN (20s) hovers.

ORLA
Done by four. Don't ask me twice.

BEN
Oh! Sure, sure, absolutely. Whenever is good. Whenever you can. No rush at all, really.

ORLA
Four.
```
K2: Short and clipped versus long and hedging is the easiest contrast.
**s2 WRITE** write four lines for two speakers who clearly differ. Rubric (gate): two cues, at least two lines each, zero format errors. Coaching note (not a gate): average words per line for each speaker, shown side by side.

**4.2 Subtext** (`m4-l2`) · O1
Obj: tell on-the-nose lines from subtext; carry feeling in action or objects.

K1: People rarely say what they feel. On the nose means a line states the feeling or the plot point outright.
**s1 READ** two versions of one kitchen scene; pick the one with subtext (the second). Alt: both scripts as read-alongs.
```fountain
INT. KITCHEN - NIGHT

ANA (40s) stands at the table, arms folded. LEO (40s) enters.

ANA
I'm angry that you forgot our anniversary.

LEO
I'm sorry. I feel guilty.
```
```fountain
INT. KITCHEN - NIGHT

ANA (40s) sets one plate on the table. Not two. LEO (40s) enters.

LEO
Smells good.

ANA
Eat.
```
K2: Put the feeling in what the person does, in an object, or in what they refuse to say.
**s2 TIGHTEN** rewrite the exchange. Gate in this step only: four dialogue lines or fewer; token `tomorrow` kept; banned `afraid`, `sad`, `guilty`, `I feel`, `I am leaving`.
Start:
```fountain
INT. HALLWAY - DAY

NINA (30s) blocks the door. SAM (30s) holds a bag.

NINA
I am afraid you will leave without me, and that makes me sad.

SAM
I am leaving tomorrow and I do not want to talk about it because I feel guilty.
```
Solution:
```fountain
INT. HALLWAY - DAY

NINA (30s) blocks the door. SAM (30s) holds a bag.

NINA
Your bag's by the door.

SAM
It's only a bag.

NINA
Tomorrow, then.
```

**4.3 Exposition, cutting, and pauses** (`m4-l3`) · O1 O2
Obj: cut dialogue; avoid "as you know" lines; keep one speech together across a pause.

K1: Don't make characters tell each other what both know. Cut the first and last line of a speech; start late.
**s1 QC** pick the "as you know" line from four.
**s2 TIGHTEN** cut the speech to 15 words or fewer, keep `six`; banned `as you know`, `well`, `thanks for coming`.
Start:
```fountain
INT. PIER OFFICE - DAY

PORTER (60s) shuffles tickets.

PORTER
Well, hello there, thanks for coming in. As you know, I've worked this pier for thirty years, and, well, I wanted to say, first of all, that the ferry leaves at six, not seven, so you'll want to be ready, okay?
```
Solution:
```fountain
INT. PIER OFFICE - DAY

PORTER (60s) shuffles tickets.

PORTER
Ferry leaves at six. Not seven.
```
K2: A blank line ends a dialogue block. To keep one speech together across a pause, put two spaces on the "blank" line. (A parenthetical such as `(beat)` is the usual alternative.)
**s3 FIX** "so be early." is read as Action (`DIALOGUE_SPLIT`, line 8).
Start (defective):
```fountain
INT. PIER OFFICE - DAY

PORTER (60s) shuffles tickets.

PORTER
Ferry's at six,

so be early.
```
Solution (line 7 holds two spaces):
```fountain
INT. PIER OFFICE - DAY

PORTER (60s) shuffles tickets.

PORTER
Ferry's at six,
  
so be early.
```

**4.4 Extensions: V.O., O.S., CONT'D** (`m4-l4`) · O2 O4
Obj: add extensions; know when each is used.

K1: An extension goes in brackets after the name on the cue line: `MARA (V.O.)`. `V.O.` is a voice that is not in the scene (narration, a recording). `O.S.` is a character in the scene who is out of sight. Free text such as `(on the radio)` is also allowed.
**s1 MATCH** extension to meaning: V.O., O.S., CONT'D, `(on the radio)`.
**s2 FILL** the voice comes from the stairwell, out of sight. Start:
```fountain
INT. LIGHTHOUSE - NIGHT

ROSA (40s) winds the lamp. OTTO (60s), out of sight on the stairs, calls up:

OTTO (___)
Is the lamp lit?
```
Accepted: `O.S.`, `O.S`, `o.s.`.
**s3 LIVE** make it narration. Check: extension `V.O.` on the cue.
Start:
```fountain
EXT. HARBOR - DAWN

Boats rock at their moorings. MARA (30s) stands at the rail.

MARA
I never learned to like the sea.
```
Solution: cue is `MARA (V.O.)`.
K2: `(CONT'D)` marks the same speaker continuing after action. Typing it is optional: the page also shows it by itself in that case (typed text is shown as typed, never doubled).
**s4 LIVE** add it on Rosa's second cue. Check: extension `CONT'D`.
Start:
```fountain
INT. LIGHTHOUSE - NIGHT

ROSA (40s) tests the rail.

ROSA
Hold the rail.

She grips the lamp housing.

ROSA
Now pull.
```
Solution: last cue is `ROSA (CONT'D)`.
K3: When one speech runs over the bottom of a page, the page adds `(MORE)` under its last row and repeats the cue with `(CONT'D)` at the top of the next page. You type nothing.
Example (read-only, `onePage: false`, fixture `examples/split-speech.fountain`, not reproduced here): a scene with about 45 rows of action followed by one OTTO speech of about 12 lines, so the speech crosses the page. Lint: the page model of the fixture must contain a `(MORE)` row and a `(CONT'D)` row.
**s5 QC** "Who adds `(MORE)` at the bottom of a page?": the page, automatically (not the writer).

**4.5 Dual dialogue and lyrics** (`m4-l5`) · O2 O4
Obj: write simultaneous dialogue; write lyrics.

K1: Add `^` after the second cue to make two blocks speak at once. The caret must be last on the line; spaces before it are ignored. Only pairs, and only when the overlap matters.
**s1 LIVE** make Ana and Leo speak together. Check: Leo's block is dual; the page shows two columns.
Start:
```fountain
INT. KITCHEN - NIGHT

ANA (40s) grips the sink. LEO (40s) stands in the door.

ANA
Don't.

LEO
Don't.
```
Solution: `LEO ^` on line 8.
**s2 FIX** the caret is on the first speaker, so nothing is paired (`DUAL_NO_PREV`, line 1).
Start (defective, fragment):
```fountain
ANA ^
Don't.

LEO
Don't.
```
Solution (fragment): caret moves to `LEO ^`.
K2: Lyrics start with `~`, one per line; they are always forced.
**s3 FILL** Start:
```fountain
INT. BAR - NIGHT

ELI (50s) sings, off-key, to the empty room:

___Round the corner, round the bend,
___Round the corner, never end.
```
Accepted: `~` on both.

**Checkpoint 4** (`m4-cp`) · O1 O2 O3 O4: (a) `TIGHTEN`, (b) `FIX` two defects, (c) `LIVE` dual dialogue.
(a) Gate: four dialogue lines or fewer; tokens `rent` and `car`; banned `upset`, `angry`, `feel`, `forgive`, `terrible`; at least one Action beat.
Start:
```fountain
INT. GARAGE - NIGHT

MAYA (30s) stares at the empty space. THEO (30s) stands behind her.

MAYA
I'm really upset because you sold Dad's car without asking me.

THEO
I know, and I feel terrible, but we needed the money for the rent.

MAYA
I'm still angry, and I don't know if I can forgive you.
```
Solution:
```fountain
INT. GARAGE - NIGHT

MAYA (30s) runs a hand over the empty oil stain on the concrete. THEO (30s) stands behind her.

MAYA
Rent's paid, then.

THEO
It was only a car.

MAYA
Dad's car.
```
(b) Two defects: `SPACE_LINE_RUNON` (a two-space line makes SAM's cue part of Ruth's speech, lines 7 and 8) and `DIALOGUE_SPLIT` (line 14).
Start (defective):
```fountain
INT. BOAT HOUSE - NIGHT

RUTH (60s) holds a lantern. SAM (30s) shivers.

RUTH
Last boat's gone.
  
SAM
Then we walk.

RUTH
Ferry road. Stay close,

and mind the step.
```
Solution (line 13 holds two spaces, line 7 is empty):
```fountain
INT. BOAT HOUSE - NIGHT

RUTH (60s) holds a lantern. SAM (30s) shivers.

RUTH
Last boat's gone.

SAM
Then we walk.

RUTH
Ferry road. Stay close,
  
and mind the step.
```
(c) `LIVE`: in the fixed script of (b), make Sam's first line overlap Ruth's first line using `^`. Check: one dual pair. Pass: 70% of weighted checks.

### Module 5: Building a scene

**5.1 Goal and conflict** (`m5-l1`) · O1
Obj: state a scene's goal and obstacle in one sentence.

K1: A scene works when someone wants something and something is in the way. Say it in one sentence: "X wants Y, but Z."
**s1 QC** pick the sentence that states a scene goal ("DANA needs the cellar key before noon, but TEO won't sell it" over "Dana and Teo talk about the cellar").
**s2 LIVE** add an obstacle to a flat scene (a person, an object or a rule). Check: scene changed; at least one new element. Coaching: look for a second speaker or a locked/blocked object.
Start:
```fountain
INT. OFFICE - DAY

DANA (30s) walks to the desk. She takes the key from the drawer.

DANA
Got it.
```
Solution (one of many):
```fountain
INT. OFFICE - DAY

DANA (30s) walks to the desk and opens the drawer. Empty. TEO (50s) leans in the doorway, key swinging from one finger.

DANA
Give me that.

TEO
Ask nicely.
```

**5.2 The turn, and enter late, leave early** (`m5-l2`) · O1
Obj: find where a scene changes direction; cut greetings and goodbyes.

K1: A scene turns: what the character wants or knows is different at the end. Enter late, leave early.
**s1 ORDER** put the beats in order: DANA asks for the key / TEO refuses / DANA asks for a price / TEO names his price / DANA accepts.
K2: Cut hellos and goodbyes unless they are the point.
**s2 TIGHTEN** remove greetings and farewells. Gate in this step only: banned whole words `hi`, `bye`, `goodbye`, `thanks`, and `how are you`; tokens `key`, `price`, `dinner`; six dialogue lines or fewer.
Start:
```fountain
INT. SHOP - DAY

DANA (30s) browses. TEO (50s) dusts a shelf.

DANA
Hi, how are you?

TEO
Fine, thanks. And you?

DANA
Good. I need the key to the cellar.

TEO
Not for sale.

DANA
Name a price.

TEO
Dinner. Tonight.

DANA
Deal. Well, bye.

TEO
Goodbye.
```
Solution:
```fountain
INT. SHOP - DAY

DANA (30s) browses. TEO (50s) dusts a shelf.

DANA
I need the key to the cellar.

TEO
Not for sale.

DANA
Name a price.

TEO
Dinner. Tonight.
```
**s3 READ** hear the solution and pick the line where the scene turns (TEO's "Dinner. Tonight."). Alt: read-along with speaker labels.

**5.3 Linking scenes without CUT TO:** (`m5-l3`) · O1 O2
Obj: let the next heading do the cut; link scenes by image or sound.

K1: A new scene heading is already a cut. Add `CUT TO:` only when you mean something by it. Links that work: a matching image, a sound that carries over, a line that is answered in the next scene.
**s1 FIX** remove the two needless transitions without losing a scene (unneeded `CUT TO:` is a coaching note; the gate is "three scenes kept and no `CUT TO:`").
Start (defective):
```fountain
INT. CLASSROOM - DAY

LENA (16) pockets the note.

CUT TO:

INT. HALLWAY - DAY

LENA walks fast, head down.

CUT TO:

EXT. SCHOOL YARD - DAY

LENA stops at the gate.
```
Solution: the start without the two `CUT TO:` lines and their blank lines.
**s2 WRITE** two scenes linked by a matching image: end scene one on a closing image and open scene two on its echo. Rubric (gate): two headings, each with Action, no transitions; coaching: a repeated noun across the two lines.

**5.4 Montage, flashback and series of shots** (`m5-l4`) · O2 O4
Obj: write a montage and a flashback by convention.

K1: Fountain has no montage element. By convention, use a forced heading and short dashed lines, then a forced heading to return.
**s1 LIVE** turn three tiny scenes into one montage. Check: a forced heading that starts `.MONTAGE`; at least three Action lines starting with `-`; no `INT.`/`EXT.` headings left inside it.
Start:
```fountain
INT. GYM - DAWN

MARA (30s) laces worn shoes.

EXT. STREET - DAWN

She runs past shuttered shops.

EXT. STREET - MORNING

She stops, hands on knees. Keeps going.
```
Solution:
```fountain
.MONTAGE - MARA TRAINS

- MARA (30s) laces worn shoes at dawn.
- She runs past shuttered shops.
- She stops, hands on knees. Keeps going.

.END MONTAGE
```
K2: A flashback is marked in the heading: `INT. FARMHOUSE - DAY - FLASHBACK`. Use the same pattern to return (`... - PRESENT`).
**s2 FILL** Start:
```fountain
INT. FARMHOUSE - DAY - ___

A younger HANA (20s) shells peas at a long table.
```
Accepted: `FLASHBACK`.
**s3 QC** "A 'series of shots' is written as...": a forced heading plus lines, as in the montage.

**Checkpoint 5** (`m5-cp`) · O1 O3: (a) `ORDER`, (b) `WRITE`.
(a) Put eight beat cards of a short scene (a different scene from the brief in (b), with its own eight cards) in order. The cards follow this pattern: goal stated, obstacle, first attempt fails, escalation, turn, decision, result, final image.
(b) Brief: "In a {{genre}} story, ARI needs a signature from JUN before noon. JUN refuses. Something has changed by the end." Rubric (gate): valid heading; two speaking characters introduced in capitals; at least four dialogue lines; ends on an Action line; no transitions; page estimate between 0.3 and 1.5 (the solution below is about 0.35 page). Coaching: first line is not a greeting; a visible change in the last paragraph.
Solution (one of many):
```fountain
INT. REGISTRY OFFICE - DAY

A clock reads 11:52. ARI (30s) holds out a form. JUN (50s) doesn't take it.

ARI
It's one signature.

JUN
It's the wrong form.

ARI
Then give me the right one.

JUN
Closed at noon.

ARI slides a coffee across the counter. JUN looks at it for a long moment, then pulls a stamp from the drawer.
```
Pass: 70% of weighted checks.

### Module 6: Characters and ensembles

**6.1 Want, need, flaw, arc** (`m6-l1`) · O1 O4
Obj: describe a character with want, need and flaw; show a change.

K1: The **want** is the goal the character chases. The **need** is what they must learn. The **flaw** is what stands in the way. An arc is the change, shown by choices.
**s1 MATCH** pair statements to labels for NELL: "win the regatta" (want), "accept help" (need), "pride" (flaw), "at the end she asks a rival to crew" (arc).
**s2 WRITE** write a note about your own character in a Fountain note. Rubric: a `[[ ]]` note containing `Want:`, `Need:` and `Flaw:`, each filled in; zero format errors. Coaching: the flaw should make the want harder.
Start:
```fountain
[[{{hero}} ({{genre}}). Want: ___. Need: ___. Flaw: ___.]]
```
Solution (one of many):
```fountain
[[NELL (30s). Want: win the regatta. Need: accept help. Flaw: pride.]]
```
**s3 QC** which action shows the flaw: "NELL waves off a stranger's offer to hold the rope" over "NELL is proud".

**6.2 Voice and consistent cue names** (`m6-l2`) · O3 O4
Obj: keep one cue name per character; use the character report.

K1: One name per character in every cue, every time. If both `SAM` and `SAMMY` speak, readers and tools see two people. The app's character report lists every cue with its line count.
**s1 FIX** `SAM` and `SAMMY` both speak (`CUE_INCONSISTENT`, line 5, the first cue that differs from the introduction `SAM`). Accept either name, if used consistently and matching the first introduction.
Start (defective):
```fountain
INT. KITCHEN - DAY

SAM (30s) stirs a pot. His sister JO (30s) leans in the doorway.

SAMMY
Too much salt.

JO
It's your recipe.

SAM
Fine.
```
Solution: the start with line 5 changed to `SAM`. (This corrected script is also the `READ` sample in s3.)
K2: When a stranger gets a name, switch the cue and keep it.
**s2 QC** "THE DRIVER is later named PAT. What do the cues use after the reveal?": `PAT` from then on (one name, introduced in action).
**s3 READ** a three-line table read; "Whose voice did you hear in line 2?" using the character report. Alt: read-along. The sample is the corrected script of s1 (`SAM`, `JO`, `SAM`).

**6.3 Phone calls and INTERCUT** (`m6-l3`) · O2 O4
Obj: write a call with `(V.O.)` or with an intercut.

K1: A call can stay in one place and use `(V.O.)` for the voice we cannot see, or show both ends with an intercut.
**s1 LIVE** convert the one-sided call to an intercut. Check: a forced transition `> INTERCUT WITH:`, a forced heading for the second place after it, and cues for both speakers after that heading.
Start:
```fountain
INT. MARA'S APARTMENT - NIGHT

MARA (30s) paces, phone to her ear, talking to DEV (35). A packed bag sits by the door.

MARA
Where are you?

DEV (V.O.)
Two minutes away.

MARA
You said that ten minutes ago.
```
Solution:
```fountain
INT. MARA'S APARTMENT - NIGHT

MARA (30s) paces, phone to her ear. A packed bag sits by the door.

> INTERCUT WITH:

.DEV'S CAR

DEV (35) idles at a red light. Wipers sweep.

MARA
Where are you?

DEV
Two minutes away.

MARA
You said that ten minutes ago.
```
K2: `> INTERCUT WITH:` is a forced transition (it does not end in `TO:`). Return with a forced heading such as `.BACK IN THE APARTMENT`.
**s2 QC** when to use `(V.O.)` and when to intercut: the other end's place matters to the story, so intercut.
**s3 READ** hear the intercut and say which place each line is in. Alt: read-along with a location tag per line.

**6.4 Ensembles and dual dialogue in practice** (`m6-l4`) · O2 O4
Obj: keep three speakers clear; use dual dialogue for real overlap.

K1: In a group scene give each person a different want or voice, and use short blocks. Dual dialogue is for two people speaking at once, not for three.
**s1 LIVE** make Aki and Bo overlap while Cy stays separate. Check: one dual pair; three distinct cues.
Start:
```fountain
INT. LOBBY - DAY

AKI (30s), BO (30s) and CY (50s) stand in a tight triangle.

AKI
We're leaving.

BO
We're staying.

CY
Somebody tell me what's happening.
```
Solution: line 8 is `BO ^`.
**s2 QC** "Three people shout at once. What is the best way to write it?": two as dual dialogue and the third as a separate line (Fountain has no syntax for more than two).

**Checkpoint 6** (`m6-cp`) · O1 O3 O4: `WRITE` an ensemble scene with three speaking characters and one intercut. Rubric (gate): three cues, each introduced in capitals; consistent cues (no `CUE_INCONSISTENT`); `INTERCUT WITH:` with two locations; at least six dialogue lines; zero format errors. Coaching: each character wants something different.
Solution (one of many):
```fountain
INT. NEWSROOM - NIGHT

IRIS (30s) hunches over a keyboard. PAUL (50s), the editor, hovers. Her phone buzzes.

PAUL
Is that the source?

IRIS
Give me a minute.

> INTERCUT WITH:

.PARKING GARAGE

LEO (40s) stands by a pillar, phone in hand, watching the exit.

LEO
They're moving the files at midnight.

IRIS
Who is "they"?

LEO
Just be there.

.BACK IN THE NEWSROOM

PAUL leans in. IRIS covers the phone.

PAUL
Well?

IRIS
We're going.
```
Pass: 70% of weighted checks.

### Module 7: Structure and outlining

**7.1 Logline and premise** (`m7-l1`) · O1 O5
Obj: write a one-sentence logline.

K1: A logline names who, what they want, what stands in the way and what is at stake, in one sentence. A short film can hold one clear idea.
**s1 ORDER** put four fragments into a logline: "When the last ferry is cancelled," / "a stranded courier" / "must deliver a sealed letter before midnight" / "or lose her job."
**s2 WRITE** write your logline in a note. Rubric (gate): a note starting `Logline:`; one sentence; 40 words or fewer. Coaching: has a hero, a goal and an obstacle.
Solution (one of many):
```fountain
[[Logline: When the last ferry is cancelled, a stranded courier must deliver a sealed letter before midnight or lose her job.]]
```

**7.2 Three acts and key beats** (`m7-l2`) · O1 O5
Obj: place key beats in three acts.

K1: Act one sets up the world and ends with the **inciting incident**. Act two raises the stakes, with a **midpoint** shift and a **crisis** at its end. Act three holds the **climax** and a short resolution. A short film uses the same shape in less time (roughly 25%, 50%, 25%).
**s1 BOARD** drag seven cards onto acts. Constraints: inciting incident in act one; midpoint in the middle of act two; crisis at the end of act two; climax in act three.
Cards: ADA collects a sealed letter (act 1); the last ferry is cancelled (act 1, inciting incident); she borrows a leaky rowboat (act 2); at the island the address is empty, the recipient has left (act 2, midpoint); the boat sinks and the letter is soaked (act 2, crisis); she finds him and recites the letter from memory (act 3, climax); dawn, she walks home with a lighter bag (act 3, resolution).
**s2 QC** pick the inciting incident of the board's story from three.

**7.3 Sections and synopses** (`m7-l3`) · O2 O5
Obj: outline inside the script with sections and synopses.

K1: `#` makes a section, `##` a section inside it, `###` one deeper. `= text` is a one-line synopsis. Neither shows on the page; they feed the outline view.
**s1 FILL** Start:
```fountain
___ ACT ONE

= ADA collects the letter; the last ferry is cancelled.

___ Sequence: The pier

= ADA argues with the ferry clerk.
```
Accepted: `#` and `##`.
K2: A synopsis is one line.
**s2 FIX** the synopsis wraps, so its second line is read as Action (`SYNOPSIS_MULTILINE`, line 2).
Start (defective, fragment):
```fountain
= ADA argues with the ferry clerk and
fails to get a ticket.
```
Solution (fragment): one line: `= ADA argues with the ferry clerk and fails to get a ticket.`
**s3 LIVE** add one scene heading under `## Sequence: The pier` (draft under the outline). Check: heading placed after that section line and before the next section.

**7.4 Notes and boneyard** (`m7-l4`) · O2 O5
Obj: leave notes; park text in the boneyard.

K1: `[[ note ]]` is for you. It can sit inside a line or alone, but cannot hold a blank line unless that line contains two spaces.
**s1 FILL** close the note. Start (fragment):
```fountain
INT. PIER - NIGHT

ADA stares at the water.[[Add rain here?
```
Accepted: `]]` at the end of line 3.
K2: `/* */` hides everything between, even across blank lines. Use it to park scenes.
**s2 LIVE** hide the ticket office scene without deleting it. Check: the page shows two scenes; the file still holds the text.
Start:
```fountain
INT. PIER - NIGHT

ADA stares at the water.

INT. TICKET OFFICE - NIGHT

The CLERK counts coins.

INT. DOCK - DAWN

A boat bumps the pilings.
```
Solution:
```fountain
INT. PIER - NIGHT

ADA stares at the water.

/*
INT. TICKET OFFICE - NIGHT

The CLERK counts coins.
*/

INT. DOCK - DAWN

A boat bumps the pilings.
```
**s3 MATCH** pair note, boneyard, synopsis, section with where it shows up (nowhere on the page; outline view; hidden text).

**Checkpoint 7** (`m7-cp`) · O1 O5: (a) `BOARD`: a beat board for a short film (the learner's own cards or the supplied story). (b) `CONVERT` the board to a Fountain outline. Rubric (gate): a `Logline:` note; three `#` sections; each with at least one `=` synopsis; at least six synopses; zero format errors.
Solution:
```fountain
[[Logline: When the last ferry is cancelled, a stranded courier must deliver a sealed letter before midnight or lose her job.]]

# ACT ONE

= ADA collects a sealed letter at the depot.

= The last ferry is cancelled.

# ACT TWO

= ADA borrows a leaky rowboat.

= At the island, the address is empty: the recipient has left.

= The boat sinks; the letter is soaked.

# ACT THREE

= ADA reaches the recipient and recites the letter from memory.

= Dawn. She walks home with a lighter bag.
```
Pass: 70% of weighted checks.

### Module 8: Managing a script project

**8.1 The title page** (`m8-l1`) · O2 O6
Obj: write a valid title page.

K1: The title page is the first thing in the file: `Key: value` lines, then a blank line. Keys: `Title`, `Credit`, `Author` (or `Authors`), `Source`, `Draft date`, `Contact`. A value can be inline or indented (3 or more spaces, or a tab) on the next lines. Extra keys are kept as metadata.
**s1 FIX** two defects: `Draft date` has no colon (`TITLE_KEY_NO_COLON`, line 5); the `Contact` lines are not indented (`TITLE_VALUE_NOT_INDENTED`, lines 7 and 8).
Start (defective):
```fountain
Title:
    _THE LAST FERRY_
Credit: Written by
Author: Pat Quill
Draft date 2026-03-04
Contact:
Quill Films
12 Dock Road

INT. FERRY OFFICE - NIGHT

A lone lamp burns.
```
Solution:
```fountain
Title:
    _THE LAST FERRY_
Credit: Written by
Author: Pat Quill
Draft date: 2026-03-04
Contact:
    Quill Films
    12 Dock Road

INT. FERRY OFFICE - NIGHT

A lone lamp burns.
```
K2: Anything at the very top that looks like `Word: text` is read as a title page, even a note to yourself. Put notes in `[[ ]]`.
**s2 FIX** a first-line reminder became a title page (`TITLE_PAGE_SUSPECT`, line 1).
Start (defective):
```fountain
Note: check the ferry timetable

INT. FERRY OFFICE - NIGHT

A lone lamp burns.
```
Solution: line 1 is `[[check the ferry timetable]]`.
**s3 WRITE** write the title page of your own script. Rubric: `Title`, `Credit`, `Author`, `Draft date` present; first in the file; a blank line follows.

**8.2 Page breaks and scene numbers** (`m8-l2`) · O2 O6
Obj: force a page break; number scenes.

K1: `===` alone on a line (three or more equals signs, blank lines around) forces a new page. Use it for act breaks or a quote page.
**s1 LIVE** insert a page break between the two parts. Check: a page-break element between the two centred lines; the page count rises.
Start:
```fountain
>**END OF PART ONE**<

>**PART TWO**<

INT. BUS - DAY

Rain streaks the glass.
```
Solution:
```fountain
>**END OF PART ONE**<

===

>**PART TWO**<

INT. BUS - DAY

Rain streaks the glass.
```
K2: A scene number goes at the end of a heading, between `#`: `INT. DEPOT - DAY #1#`. Letters, digits, dashes and periods are allowed (`#1A#`, `#I-1-A#`). Number at the end; numbers must be unique.
**s2 LIVE** number the three scenes 1 to 3. Check: three headings with `#1#`, `#2#`, `#3#`.
Start:
```fountain
INT. DEPOT - DAY

ADA signs for a letter.

EXT. PIER - DUSK

A notice board: FERRY CANCELLED.

INT. TICKET OFFICE - NIGHT

The CLERK shrugs.
```
Solution: `#1#`, `#2#`, `#3#` added at the end of the three headings.
**s3 FILL** a new scene is inserted between 2 and 3; number it so the order is kept. Start: `INT. HARBOR OFFICE - NIGHT #___#`. Accepted: `2A`.
**s4 FIX** two scenes share `#2#` (`SCENE_NUM_DUPLICATE`, line 9, the second `#2#`). Solution: renumber one (the check accepts any unique number).
Start (defective, fragment):
```fountain
INT. DEPOT - DAY #1#

ADA signs for a letter.

EXT. PIER - DUSK #2#

A notice board: FERRY CANCELLED.

INT. TICKET OFFICE - NIGHT #2#

The CLERK shrugs.
```

**8.3 Drafts and revisions** (`m8-l3`) · O6
Obj: save a new draft; compare two drafts.

K1: Save a draft as its own file and update `Draft date`. Compare drafts by element, not by line.
**s1 PROJECT** save your first-scene script as draft 2 (app action). Check: two files exist; draft 2 has a changed `Draft date`.
**s2 QC** read the compare summary for these two drafts and pick the right description: one Action line changed, one dialogue block added (ADA's line).
Draft 1:
```fountain
INT. DEPOT - DAY

ADA signs for a letter. The CLERK (50s) watches.

CLERK
Sealed. Don't open it.
```
Draft 2:
```fountain
INT. DEPOT - DAY

ADA signs for a letter, then checks the seal twice. The CLERK (50s) watches.

CLERK
Sealed. Don't open it.

ADA
Wouldn't dream of it.
```
Compare ignores blank-line and spacing differences.

**8.4 Splitting and joining files** (`m8-l4`) · O6
Obj: split a script into sequence files; join them back.

K1: Split at sections: the title page stays in the first file; each file keeps whole scenes. Join in order; nothing is lost.
**s1 PROJECT** split the sample into three files, one per act. Check: three files; every scene kept; title page only in file 1.
Start (the sample):
```fountain
Title: Split Me
Author: Pat Quill

# ACT ONE

INT. DEPOT - DAY

ADA signs for a letter.

# ACT TWO

EXT. BAY - NIGHT

ADA rows into the dark.

# ACT THREE

EXT. DOCK - DAWN

ADA hands over a damp letter.
```
**s2 PROJECT** join the three files back. Check: the joined file compares equal to the sample (same element sequence; scene count 3).

**8.5 Export and other tools** (`m8-l5`) · O6
Obj: export a PDF; know that other tools read Fountain.

K1: Export writes a PDF in standard Courier with the page numbers the app estimates. Page breaks may differ slightly in other tools.
**s1 PROJECT** export your script. Check: PDF exists; its body page count (title page not counted) equals the page estimate's page count.
**s2 QC** the PDF layout is fixed Courier because: it is the screenplay standard (not the editor font).
K2: The same `.fountain` file opens in other screenwriting tools that read Fountain (check each tool's current import support).
**s3 QC** you move a script to another tool. What do you keep?: the `.fountain` file.

**Checkpoint 8** (`m8-cp`) · O6: `PROJECT` clean up a messy project: two partial files (`ferry-a.fountain`, `ferry-b.fountain`) with a duplicate scene, duplicate scene numbers, no title page, a missed blank line before a cue and unneeded transitions. Deliver one file. Checks: one file; a title page with `Title`, `Author`, `Draft date`; every unique scene kept once; sections for three acts; scene numbers unique from 1; zero format errors; export succeeds.
Start (excerpt of the messy file):
```fountain
INT. DEPOT - DAY #1#

ADA signs for a letter. The CLERK (50s) watches.

CLERK
Sealed. Don't open it.

EXT. PIER - DUSK #1#

A notice board: FERRY CANCELLED.
ADA
Of course.
```
Solution (excerpt of the clean file):
```fountain
Title: The Last Ferry
Author: Pat Quill
Draft date: 2026-03-04

# ACT ONE

INT. DEPOT - DAY #1#

ADA signs for a letter. The CLERK (50s) watches.

CLERK
Sealed. Don't open it.

EXT. PIER - DUSK #2#

A notice board: FERRY CANCELLED.

ADA
Of course.
```
Pass: 70% of weighted checks.

### Module 9: Writing with AI

(Written from the course's own practice; see Authoring note A3. Prompts are sent to Claude from the app by an explicit **Send to Claude** click with the learner's own key; every prompt step works without a key through paste mode and provided samples.)

**9.1 What AI does well and badly on the page** (`m9-l1`) · O7
Obj: set expectations; recognise common defects.

K1: AI is useful for variations, loglines and unsticking a blank page. It often writes on-the-nose dialogue, familiar clichés, loses continuity, and breaks the format: Markdown fences, chat-style names, headings without `INT.`/`EXT.`, prose summaries.
**s1 FIX** identify the defect in each sample (select the defect label). Three samples, shown as text (the first and second below, the third a prose summary "In this scene, Mara argues with Dev about the key...").
````text
Sure! Here is your scene:

```fountain
INT. CAFE - DAY

MARA
Where is he?
```

Let me know if you want changes!
````
```text
**MARA:** I can't believe he's late.
**DEV:** Traffic, sorry!
```
K2: Format defects can be checked by the app. Craft defects (clichés, flat dialogue) are for you.
**s2 MATCH** sort six defects into "the app can check" and "only you can judge".
**s3 QC** "The app reports zero format errors. Is the scene good?" (not necessarily).

**9.2 Prompt anatomy** (`m9-l2`) · O7
Obj: write a prompt with the nine checklist items.

K1: The first five checklist items describe the story: (1) genre and tone, (2) setting, (3) characters and what each wants, (4) scene goal and conflict, (5) length in pages. A good prompt is specific and verifiable.
**s1 MATCH** pair weak phrases with the item they miss ("make it good" with tone; "some people in a place" with characters and setting).
K2: The last four say how to write and how to answer: (6) craft constraints (visual action, subtext, no camera directions), (7) format: "Fountain only, no code fences, no commentary", (8) Fountain reminders (caps cues, blank lines, heading shape), (9) context (what came before).
Reference prompt:
```text
Write one scene of a short film in Fountain 1.1. Genre: {{genre}}. Setting: a night-shift laundromat. Characters: MARA (30s), who wants to return a borrowed key and leave, and DEV (50s), the owner, who wants her to stay. Goal and conflict: Mara must return the key; Dev refuses to take it. Length: about 1.5 pages. Craft: visual action in the present tense, subtext, no camera directions, no "we see", at most three parentheticals. Format: output only Fountain text, no code fences, no commentary. Start with a scene heading, put cue names in capitals, and leave a blank line between elements. Context: this is the opening scene.
```
**s2 PROMPT** write a prompt for a scene in your genre. Check: a coaching score per item with hints; never a gate, here or in cp9 (owner, 2026-12-18).
**s3 ORDER** put the prompt parts in the most useful order (format rules last, context first).

**9.3 Validate and repair** (`m9-l3`) · O7
Obj: paste output; run the checks; repair.

K1: Process: paste, strip fences, parse, read the located problems, repair. Fix by hand for one or two lines; re-prompt when the structure is wrong.
**s1 PROMPT** (paste mode) paste a provided AI sample (or your own from any chat). The app strips code fences and reports problems with line numbers.
**s2 FIX** repair the sample until the check passes (defects, and the exact `expect:` list: `HEAD_NOT_RECOGNIZED` line 1, `CUE_NO_BLANK_BEFORE` line 4, `CHAT_STYLE_CUE` line 6, `PAREN_AS_ACTION` line 7; plus a coaching note on the unfilmable "thinking about").
Start (defective):
```fountain
INTERIOR CAFE - DAY

MARA (30s) stirs a cold coffee, clearly annoyed and thinking about how late Dev is.
MARA
I can't believe he's late.
**DEV:** Traffic, sorry!
(MARA rolls her eyes.)
```
Solution:
```fountain
INT. CAFE - DAY

MARA (30s) stirs a cold coffee. She checks the door. Again.

MARA
I can't believe he's late.

DEV (30s) hurries in, soaked.

DEV
Traffic. Sorry!

MARA rolls her eyes.
```
**s3 PROMPT** write a repair prompt. Checklist (coaching): quotes the problem line; asks to keep the rest unchanged; asks for Fountain only.

**9.4 Iterating with follow-ups** (`m9-l4`) · O7
Obj: improve a scene with targeted follow-ups.

K1: Change one thing per follow-up. Paste the current text, name the target ("Mara's second line", "the last paragraph"), keep the rest, and ask for the full scene back. Compare before and after.
**s1 PROMPT** write three follow-ups for three tasks given (shorten the third line; make the ending a visual; remove the on-the-nose line). Checklist (coaching): names the target; keeps the rest; asks for the full scene.
**s2 LIVE** apply a provided AI reply and read the compare summary. Check: you accept or reject the change.
Before:
```fountain
INT. CAFE - DAY

MARA (30s) checks her watch.

MARA
I'm angry that you're late.
```
After the follow-up "make it subtext":
```fountain
INT. CAFE - DAY

MARA (30s) checks her watch. Taps the face. Checks it again.

MARA
Nice of you to come.
```
**s3 QC** which follow-up is better: "make it better" or "cut Mara's line to five words and keep the rest".

**9.5 Ownership, honesty and the assistant** (`m9-l5`) · O7
Obj: mark AI-assisted parts; use the Claude assistant in the app.

K1: Mark what the AI wrote. Keep the prompt in a note `[[PROMPT: ...]]` (or a boneyard) and add a note `[[CHANGED: ...]]` with what you changed. The notes do not print.
**s1 FILL** Start (fragment):
```fountain
INT. CAFE - DAY

[[AI-ASSISTED: drafted from the prompt below; I changed ___.]]
```
Accepted: any non-empty text.
**s2 PROMPT** send a prompt to Claude with the **Send to Claude** button. The answer lands in the output box and gets the same checks as a pasted answer. (Without a key, use the provided sample.)
**s3 QC** "The AI wrote a line that sounds like a famous film. What do you do?": rewrite it in your own words.

**Checkpoint 9** (`m9-cp`) · O7: `PROMPT`, check, repair. Write a prompt for a two-character scene in your genre (the nine checklist items are coaching notes and never gate the checkpoint, owner 2026-12-18); validate a provided or pasted output; repair until zero format errors, two speaking characters and a valid heading. Pass: 70% of weighted checks.

### Module 10: Capstone

**10.1 Plan your short film** (`m10-l1`) · O5
Obj: choose a story and plan it.
**s1 WRITE** write a title page, a logline note and an outline of sections with synopses for a short film of 3 to 8 pages. Check: `Title`, `Credit`, `Author`, `Draft date`; a `Logline:` note; three `#` sections each with at least one `=`.
Start:
```fountain
Title: Untitled Short
Credit: Written by
Author: Your Name
Draft date: 2026-12-18

[[Logline: One sentence: who, wants what, against what, at what stake.]]

# ACT ONE

= What happens in this act.
```
**s2 PROMPT** (optional) write the prompt to bootstrap one scene. Criterion 6 (an AI-assisted scene) stays required, so this step can be done here or in 10.2. Without a key, write the prompt, run it in any chat tool and paste the answer (paste mode).

**10.2 Build, polish and ship** (`m10-l2`) · O3 O6 O7
Obj: finish the film; pass the checks; export.
**s1 WRITE** build the script under the outline. The capstone validator runs on demand.
**s2 PROJECT** run the self-review, save a final draft and export a PDF.
Criteria in section 5.

---

## 4. Exercise-type catalogue

Common contract for all exercises (field names as in `02-application-plan.md` section 4.5, which is authoritative): `id`, `prompt`, optional `fountain` start text, optional `hints[]` (progressive, max 3), the checks (`defects[].check` for `FIX`, `goal.checks` for `LIVE`, `rubric[].check` for `WRITE`, `CONVERT` and `PROJECT`), `feedback` (on pass, on fail by code), `attempts` (unlimited; show the solution after 3 fails or on request), `points` (optional, only in checkpoints). Feedback is specific and located ("line 4 looks like a character cue but has no blank line above it") and never only "wrong".

Shared validator toolbox (all built on the app's Fountain parser, which emits typed elements with line and column):
- `parse`: elements and problems `{level, line, message, code}`.
- `model`: scenes (heading, INT/EXT, location, time, number), characters (cues, first appearance, line count), sections tree, stats (pages, minutes).
- `format`: the codes below (the closed list of 02 section 5.4: if a code or check name is missing there, the content plan adds it to that list, never invents it in a lesson). `titlepage`, `structure` (counts, required constructs), `characters`, `project` (every scene kept after split or join), `compare` (normalised element sequence), `craft` (coaching only), `rubric` (booleans with `weight`, `label`, `failMessage`).

| Type | Definition (inputs) | Auto-check | Feedback |
|---|---|---|---|
| `QC` | 1 question, 2 to 5 options, single or multi-select, or "preference" mode (no wrong answers) | option ids | instant, per-option explanation |
| `MATCH` | drag pairs (element and syntax, extension and meaning) | answer key | wrong pair shakes with a hint |
| `ORDER` | reorder cards (scene beats, prompt parts, title-page keys, logline fragments) | exact order or listed constraints | shows the first wrong position |
| `FILL` | snippet with inline blanks | per blank: exact, regex or accepted set (case matters for forced names such as `McKAY`) | per-blank green or red; hint reveals the first character |
| `FIX` | script with 1 to 6 seeded defects, optional defect list | `defects[].check`: one named check per defect (`element.type {at: {text, nth}, is}`, `parse.codes absent`, ...) plus no new problems against the start | lists fixed and remaining defects with line numbers |
| `LIVE` | editor plus page; a task ("make this an exterior at night") | required change detected (element type, text, count); else "I tried it" plus a detected edit | shows diff against the start and what changed on the page |
| `WRITE` | blank or template editor, a brief | `rubric` of objective checks; never taste | per criterion pass or fail with a message; stretch criteria are bonus |
| `TAG` | raw script; label each line by element type | compared with the parser's types | wrong lines highlighted with the right type |
| `READ` | table read (offline local voices) or the read-along text, then a question | like `QC`; the read-along text alternative is always shown and always sufficient | highlights the relevant lines |
| `CONVERT` | a prose paragraph or chat-style transcript to Fountain | rubric: element types, key facts kept (tokens), banned prose words | per criterion messages |
| `TIGHTEN` | rewrite to measurable limits (words, dialogue lines, banned phrases, required tokens) | counts and token lists (banned phrases match whole words; required tokens match as word prefixes, so `sand` matches `sands`); the limits are a gate only inside the step that states them | shows the counts and the failing phrase |
| `BOARD` | drag beat cards onto acts | constraints (inciting incident in act 1, midpoint in the middle of act 2, ...) | names the card that breaks a constraint |
| `PROMPT` | text area for the prompt; optional paste area or **Send to Claude** | prompt: nine checklist detectors (coaching only, never a gate; a `prompt` step passes on submission and its output checks gate); output: `parse` plus format checks after stripping code fences | per-item hint; output report in plain language; repair by hand leads to `FIX` |
| `PROJECT` | file-level editor plus project list (save draft, compare, split, join, rename, export) | title page, sections, scene count preserved, drafts exist, export exists | per-file pass or fail table and file messages |

Format check codes (stable ids, used in `expect:` lists and in feedback; this is the vocabulary of `02-application-plan.md` section 5.4, where each code also has its detecting layer: parser, format, model or cleanup). "Format errors" in a rubric means problems of level error or warning; `info` problems and the lookalike heuristics (`HEAD_NOT_RECOGNIZED`, `CUE_LOWERCASE`, `ACTION_AS_HEADING`, `CAPS_ACTION_AS_CUE`, `DIALOGUE_SPLIT`, `TRANS_NOT_FORCED`, `PAREN_AS_ACTION`) are hints that gate only inside a step whose defect names them. Because lookalikes are heuristics, every `FIX` defect is also checked by what the element becomes (`element.type`), never by the code alone. The sound-word list behind `CAPS_ACTION_AS_CUE` must contain `BANG`.

| Code | Meaning (example message) |
|---|---|
| `HEAD_NO_BLANK_AFTER` | Heading with no blank line below, so it reads as a cue: "line 1 looks like a scene heading but line 2 follows it directly" |
| `HEAD_NOT_RECOGNIZED` | Looks like a heading but does not start with INT, EXT, EST, INT./EXT, INT/EXT or I/E (for example `INTERIOR.`) |
| `ACTION_AS_HEADING` | Prose starting with `EST.` or `INT.` is read as a heading |
| `CUE_NO_BLANK_BEFORE` | Uppercase line directly under text is not a cue |
| `CUE_BLANK_AFTER` | Cue followed by a blank line reads as Action |
| `CUE_LOWERCASE` | Name with lowercase letters needs `@` |
| `CAPS_ACTION_AS_CUE` | All-caps Action read as a cue with dialogue below it; force with `!` |
| `SPACE_LINE_RUNON` | A two-space line joins the next cue into the previous speech |
| `DIALOGUE_SPLIT` | A blank line ended the speech; the rest is Action |
| `PAREN_UNCLOSED`, `PAREN_AS_ACTION` | Parenthetical not closed, or not under a cue |
| `TRANS_NOT_FORCED` | Transition-like line that does not end in `TO:` and has no `>` |
| `EMPH_UNCLOSED`, `EMPH_ACCIDENTAL` | Emphasis broken by a line break, or triggered by mistake |
| `DUAL_NO_PREV` | `^` with no previous dialogue block to pair with |
| `NOTE_UNCLOSED`, `BONEYARD_UNCLOSED` | Note or boneyard not closed |
| `SYNOPSIS_MULTILINE` | Synopsis broke over two lines |
| `TITLE_KEY_NO_COLON`, `TITLE_VALUE_NOT_INDENTED` | Title page key without a colon; continuation not indented |
| `TITLE_PAGE_SUSPECT` | A first block such as `Note: x` was read as a title page (unknown key, no `Title`, or prose value) |
| `SCENE_NUM_DUPLICATE` | Scene number reused |
| `CUE_INCONSISTENT` | Two cue names that look like one person (`SAM` and `SAMMY`), unless they differ only by a final number or both are introduced in capitals |
| `CUE_NOT_INTRODUCED` | Speaker's first mention in action is not in capitals |
| `CHAT_STYLE_CUE` | `**NAME:** text` or `NAME: text` instead of a cue |

Craft heuristics (coaching only, never gates; any `craft.*` rubric item carries `coaching: true`): paragraph length over 4 rendered lines, `we see`, camera words (`CLOSE ON`, `PAN`), unfilmable verbs (`remembers`, `realizes`, `feels`), parenthetical overuse, a dialogue block over 8 lines, unneeded `CUT TO:`.

Behaviour rules: every step exposes Run (or Check), Reset, Hint, Show solution (after attempts). After 3 failed checks the learner can skip; the lesson is marked "completed with help" (it only affects the review queue). Audio (table read) always has the text alternative; `READ` steps pass or fail on the text alone.

---

## 5. Progression and assessment

Per-lesson completion: all required steps passed (or skipped after 3 attempts, flagged "needs review"). Optional steps are "stretch". Lessons unlock in order inside a module; a module opens when the earlier module's lessons are done.

Prerequisite map: 1 to 2 to 3 to 4 to 5 to 6 to 7 to 8; module 9 needs modules 1 to 3 and benefits from 4 and 8; module 10 needs 1 to 9. Module 8 can be taken after module 3 by experienced writers. Module 9 repair steps use the `FIX` skills of modules 2 and 4.

Module checkpoints: see each module. Pass threshold 70% of weighted checks; a failure shows the related lesson link and a retry. No timers, no penalty. Checkpoints exist for modules 2 to 9 (m2-cp to m9-cp).

There is no placement test in v1 (as in M). Experienced writers use the "Module 8 after module 3" rule above and can skip lessons after 3 attempts.

### Capstone criteria (10.2, about 60 minutes)

Deliverable: one `.fountain` file, a short film of 3 to 8 pages (the page estimate), passing all required checks:
1. Title page with `Title`, `Credit`, `Author`, `Draft date`.
2. A logline (a `[[Logline: ...]]` note or a `=` synopsis at the top), and an outline as `#` sections (at least three) each with at least one `=` synopsis.
3. At least 5 scenes with valid headings; at least 2 distinct locations; at least one INT and one EXT scene, or at least one DAY and one NIGHT scene.
4. At least 2 speaking characters, each introduced in capitals in action before their first cue; consistent cues.
5. At least one special construct: intercut, montage, dual dialogue or V.O.
6. One AI-assisted scene: the prompt kept in a `[[PROMPT: ...]]` note or a boneyard block, plus a `[[CHANGED: ...]]` note saying what you changed. The scene itself passes the checks.
7. Zero format errors; page estimate from 3 to 8.
8. Self-review checklist ticked (honour system) and one reflection question answered ("what would you cut if you had one page less?").
Stretch: a second draft saved next to the first, scene numbers, a PDF export, a lyric or a title-page `Contact`.

### Final summary
A "can do" list mapped to O1 to O7 (section 1) with the evidence (which exercise proved each).

---

## 6. Content-authoring format

Content-side requirements only:
- One Markdown file per lesson in a folder per module (`content/m02-page/03-action.md`), YAML front matter: `id`, `title`, `module`, `order`, `kind`, `prereqs[]`, `estimatedMinutes`, `objectives[]`, `outcomes[]` (O1 to O7), `glossary[]`.
- The body alternates short "key point" blocks with fenced `exercise` blocks. Snippets live in ` ```fountain ` blocks and in the exercise's `fountain:` and `solution:` fields. A block with `expect: [codes]` is declared defective; a block marked `fragment: true` skips the "heading first" and "caps on first appearance" rules.
- Exercise `type:` is one of `qc match order fill fix live write tag read convert tighten board prompt project`; checks are named from the closed vocabulary of 02 section 5.4 (`defects[].check`, `goal.checks`, `rubric[].check`; no code in content) and locate things with `{text, nth}`, not line numbers. `READ` blocks must carry `alt:` (the read-along text) or the lint fails.
- Shared data: `glossary.yml`, `cheatsheets/m01.md` to `m09.md`, `prompt-checklist.yml`, `ai-output-samples/*.txt` (sample answers with seeded defects: Markdown fences and chatter, chat-style names, missing blank lines, headings without `INT.`/`EXT.`, prose summaries), `projects/messy/*.fountain` (module 8), `stories/the-last-ferry.fountain` (BOARD cards and the module 7 and 8 samples).
- Authoring lint: every ` ```fountain ` block parses with the same parser as the app; each solution has zero format errors and passes its check; each start fails its check (and its `expect:` codes match the parser's problems); ids are unique and stable; each glossary term used is defined; every lesson has at least 1 step per 3 key points; no snippet shares a run of 12 or more words with `.reference_material`.
- Personalization: tokens `{{genre}}` and `{{hero}}` only in prompts and templates, with neutral defaults (`drama`, `Alex`).

---

## 7. Out of scope

- Film school: acting, directing, cinematography, editing, sound design; script analysis of produced films; industry business (agents, contests, selling scripts, copyright registration, unions).
- Long-form: feature and series structure beyond a short note in m7-l2; adaptation; TV formats (act breaks appear only as `===` in m8-l2).
- Production tools: revision colours, breakdowns, locked pages and `(MORE)` control beyond what the page does by itself; `.fdx`.
- Writing Fountain software: parsers, converters, plug-ins.
- AI services other than Claude: prompt steps send to Claude through the app's **Send to Claude** button (the learner's own key); without a key a step can still be passed with paste mode or skipped. The prompts taught work in any chat tool.
- Specific genres or cultures as the focus.

---

## 8. Glossary (terms introduced; module in brackets)

- Screenplay, blueprint, page-per-minute rule [1]; Fountain, element, plain text [1].
- Scene, scene heading, INT/EXT, location, time of day, forced heading [2]; action, cue, dialogue, parenthetical, transition, forced element [2]; blank-line rule [2].
- Present tense, filmable, camera direction, white space [3]; emphasis, italics, bold, underline, escape, centred text, indentation [3].
- Voice, subtext, on the nose, exposition, beat, pause [4]; extension, V.O., O.S., CONT'D, dual dialogue, lyric [4].
- Scene goal, conflict, obstacle, turn, enter late and leave early, montage, flashback, series of shots [5].
- Want, need, flaw, arc, ensemble, character report, intercut [6].
- Logline, premise, three acts, inciting incident, midpoint, crisis, climax, resolution, beat board [7]; section, synopsis, note, boneyard [7].
- Title page, key, page break, scene number, draft, revision, compare, split, join, export, PDF [8].
- Prompt, constraint, output format, code fence, follow-up prompt, iteration, attribution note [9].

---

## 9. Authoring notes and decisions

- A1 (parser contract used by this plan). Every snippet was written to the Fountain 1.1 text: a heading needs a blank line below it; a cue is uppercase with a blank line above and none below; a transition ends in `TO:`; `FADE OUT.` and `INTERCUT WITH:` need `>`; a single leading `.` forces a heading only before an alphanumeric; `===` is a page break; emphasis does not cross a line break. Where other parsers are looser (some read `FADE OUT.` as a transition), the spec wins and the app's parser follows it. An uppercase line followed by a blank line or the end of the file is Action.
- A2 (two-space lines). The Fountain "blank" line inside dialogue needs two spaces. It appears in m4-l3 and cp4. The lint fails files where trailing whitespace was stripped, and the learner editor shows these lines with a visible marker.
- A3 (module 9). No craft source covers AI-assisted writing (owner decision), so module 9 teaches only what the app can check: format defects, prompt-checklist items, located repair and honest attribution. Claims about AI behaviour are limited to defects that the course's own AI-output samples show.
- A4 (original examples). All scenes, names and the story "The Last Ferry" are written for this course. The names `Pat Quill` and `Quill Films` on title pages are fictional.
- A5 (READ). Table read uses local offline voices where available; every READ step has the read-along text and is answerable from text only. The feature is in v1; the application plan's spike (b) confirms voices.
- A7 (locators and lines). Line numbers in this document explain a defect. Lesson files use `{text, nth}` locators (or `lockedLines`), so a learner who adds a line above a defect does not change what is checked.
- A8 (codes). The code list is the one in 02 section 5.4. Where the spike parser names a code differently, 02 renames the spike, not this plan. Two-space dialogue lines are marked in the editor, and the fixture `examples/split-speech.fountain` (m4-l4) carries the only deliberate page split in the course.
- A6 (sources). FADE IN is paraphrased and cited, never copied. The AD210 handout supplies ideas only (plot points, pinches, sequences) in m7-l2.

Open points for the owner or the reviewer
- m8-l5 says other tools read Fountain without naming them, because import support changes by version; check before naming any tool.
- The nine prompt-checklist detectors need tuning against real learners. They are coaching only everywhere, cp9 included (owner, 2026-12-18), so a detector that is too strict only shows a wrong hint; it never blocks a learner.

---

## 10. Changes from PLAN.md §3

- 43 lessons, 8 checkpoints and the capstone; scene numbers `#1#` moved from M5 to M8 (O6); `INTERCUT` stays only in M6.
- Transitions: §3 implies `FADE OUT.` is automatic; per the spec only lines ending in `TO:` are, so `> FADE OUT.` and `> INTERCUT WITH:` are taught as forced transitions (m2-l5, m6-l3).
- Pitfalls turned into steps: `EST. 1962...` read as a heading (m3-l5), all-caps Action read as a cue (m2-l6), accidental italics (m3-l4), a two-space line that runs a cue into dialogue (m4-cp).
- `(CONT'D)`: §3 lists it with extensions; it is optional to type, the page adds it after action and when a speech crosses a page, and m4-l4 shows the page split with a fixture (m4-l4 K3).
- Capstone item 3 ("both INT and EXT or DAY and NIGHT") is read as "one INT and one EXT scene, or one DAY and one NIGHT scene"; item 2 requires at least three sections with synopses; the self-review question is fixed.
- §3 M8 says Fade In and Final Draft importers read Fountain. Import support varies by version, so m8-l5 teaches the file and no named tool.
- Seed §6 error code `CUE_NO_BLANK` is renamed `CUE_NO_BLANK_BEFORE`, to pair with `CUE_BLANK_AFTER`.
- The optional placement test is dropped (02 section 14.4, as in M); `TITLE_PAGE_SUSPECT` and a `Note:`-at-the-top FIX step (m8-l1 s2) are added.
- O7 in PLAN.md says "Claude or Gemini": the course teaches prompts that work in any chat tool, and the app sends to Claude only (owner decision 6).
