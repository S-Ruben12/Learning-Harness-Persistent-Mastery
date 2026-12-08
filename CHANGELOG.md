# Changelog

## 0.6.0: persistent mastery, visual 0–5 graph view, and expert-grade level 5

- **Total persistence across deleted chats (append/merge):** deleting a LearnHarness chat session no longer invalidates or purges previously recorded mastery evidence. Scores, dates, and yearly archives survive session deletion permanently. Clicking or viewing evidence from a deleted session cleanly displays **"Session supprimée / archivée"** instead of failing.
- **Explicit `0/5`–`★ 5/5` badges & interactive Graph view:** added a **List / Graph** view switcher in the Mastery tab displaying every node with color-coded `0/5`, `1/5`, `2/5`, `3/5`, `4/5`, and `★ 5/5` mastery badges, prerequisite/chain edges, and an interactive node inspector. Also placed the **Open Mastery** action directly in LearnHarness's native Graph toolbar (`location: "graph"`).
- **Expert-grade Level 5 calibration:** Level 5 now strictly requires 100% of a node's rubric facets to have ≥4 unassisted independent successes (`independent: true`, `hints: false`, `revealed: false`, `selfReport: false`) on distinct tasks and days (≥5 if only via advanced work), including **≥2 in advanced cognitive modes** (`discrimination`/`composition`, never recall-only) across ≥2 distinct modes, over ≥21 days with a ≥7-day retention gap, recent (<45 days), and zero unrepaired misses (any recent `correct: false` immediately drops the node below Level 5 until independent re-validation).
- **Build check:** added `npm run build` (`scripts/build.mjs`) to verify `dist/manifest.json`, required assets, and JS/CJS syntax before loading into LearnHarness.

## 0.5.0: every node gets a rubric

- After LearnHarness adds nodes (and once for existing nodes), the plugin drafts their rubrics in the background with the user's cheap model slot, up to 12 nodes per call. Existing tutor and user rubrics are never replaced, and a draft that races a tutor or user rubric is dropped.
- Drafted rubrics are labelled "Drafted automatically". The tutor may replace one without a reason until the node's first check (`mastery_query_nodes` shows `autoRubric`).
- No cheap model, or a failed call, pauses drafting with a notice; bad model output writes nothing, and a node is retried at most three times.
- Approving a drafted rubric in Override calibration makes it yours (the tutor can no longer replace it); adding only a prerequisite link keeps it a draft.
- Safety limits from an independent review: nodes that failed before are retried one at a time, so a node that always errors can't block the rest; drafted skills that look like instructions to the tutor are refused; drafting stops once the data file reaches half its size limit, leaving room for evidence; a `__proto__` node ID can no longer slip past the prerequisite cycle check.
- Known limits: failure counts reset when LearnHarness restarts (so a node gets up to 3 more tries); the first upgrade drafts every existing node once (about one call per 12 nodes).
- Downgrading to 0.4.x after drafting isn't supported: older versions don't recognise the "auto" rubric source.

## 0.4.0: credit from advanced work

- `mastery_assess_answer` takes an optional `fromNode`. When an answer to an advanced node visibly shows an earlier skill, the tutor credits the earlier node through the checked prerequisite path, at the stricter 4/5-success bar.
- If the link is missing, the tutor adds it in the same call, but never to a node whose rubric the user set. Cycles, self-links and links to nodes not assessed from the same answer are refused before anything is written.
- The tutor instructions now say to use `fromNode` and never to record advanced work as direct evidence for a prerequisite.

## 0.3.5

- Renamed the export buttons to **Export MD** and **Export JSON**. They previously referred to a personal wiki-sync setup.
- Removed the remaining references to that setup from the code and the manifest description. Behaviour is unchanged.

## 0.3.4

- The plugin rewrites `mastery-snapshot.json` only when a level, date or rubric changes, so ordinary tutor turns don't touch it.

## 0.3.3: recording is part of grading

- **Problem:** the tools were offered, but the instructions called tracking "optional", recording took three steps, and the node inventory was about 47k characters. Real tutors graded answers without recording anything.
- **Fix:** a new one-step `mastery_assess_answer` sets a missing rubric (never over a user rubric), checks quotes, and records each skill as shown or missed. The instructions now treat recording as part of grading.
- `mastery_query_nodes` now returns compact, keyword-ranked rows.
- An answer that LearnHarness graded incorrect can't credit a skill as shown. The call is refused up front, so nothing is half-written.

## 0.3.2: nodes added after a session's last turn

- The next turn in a session gets a read-only `mastery_pending_assessments` tool listing nodes committed after the previous tutor turn that have no evidence yet, each with the learner's saved answer.
- An explicit "I don't know" can be recorded as a miss.
- Tool-call IDs no longer make one task count as two. Earlier checks stay valid.

## 0.3.1: speed and long-term data

- Each session is read once per refresh instead of once per check. In a benchmark with 2,000 checks, a refresh went from 2,000 reads in 168 ms to 25 reads in 14 ms.
- Checks older than 180 days move to append-only yearly archive files. This removes the old 10,000-check ceiling.
- Crash-safe archive writes, byte-safe repair of a torn final line, and refusal of symlinked or hard-linked archive files.

## 0.3.0

- Removed the algebra starter checks. One general engine now covers every subject.
- The tutor calibrates rubrics and prerequisites during normal sessions.
- Level 5 is automatic, behind stricter evidence thresholds. Every level is labelled as an estimate.
- Redesigned the Mastery tab to match LearnHarness's tables.
