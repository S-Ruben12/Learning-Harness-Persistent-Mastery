# LearnHarness Mastery (Persistent Edition)

A community plugin for [LearnHarness](https://github.com/amosblomqvist/learnharness) that estimates how well you know each concept in your knowledge graph, on a **0–5 scale** (`0/5` to `★ 5/5`), from your actual answers — **permanently preserved even after you delete old chat sessions**.

- **Every topic, one engine.** Every saved graph node in any subject gets tracked, with no per-subject setup.
- **Total persistence across deleted chats.** Recorded mastery evidence is kept in append/merge mode and remains permanently valid even when you delete LearnHarness chat sessions to keep API context costs low.
- **Visual Mastery Graph & `0/5`–`★ 5/5` badges.** Switch between the folder **List** and an interactive **Graph** view where every node displays an explicit color-coded mastery badge (`0/5` to `★ 5/5`) and prerequisite/chain links, plus a 1-click **Open Mastery** button in LearnHarness's native Graph toolbar.
- **Expert-grade Level 5.** Level 5 represents complete, autonomous, professional-grade mastery across 100% of a node's rubric facets, with unassisted evidence in advanced cognitive modes, spaced retention, and zero recent misses.
- **Evidence, not coverage.** Reading, graph coverage, study time and tutor praise never count. Only your saved answers do.
- **Every node gets a rubric.** Right after LearnHarness adds nodes, the plugin drafts their rubrics with your **cheap model**, in batches. The tutor can refine a drafted rubric before it's first used.
- **Your data stays yours.** Everything is kept in the plugin's own `data/` folder. LearnHarness's graph and chats are never modified.

> Tested with **LearnHarness 0.7.0** (Plugin API v1).

## Install

1. Download `learnharness-mastery-<version>.zip` from [Releases](../../releases) and unzip it (or clone this repo and run `npm run build`).
2. In LearnHarness, open **Settings → Community plugins** and copy the path shown under **Plugins directory**. On macOS this is usually `~/Library/Application Support/LearnHarness/data/plugins/`.
3. Move the `learnharness-mastery` folder there, so that the result is `<plugins-directory>/learnharness-mastery/dist/manifest.json`.
4. Refresh, enable **LearnHarness Mastery**, and choose **Open Mastery** from the sidebar or directly from the native **Graph** action strip.

No runtime dependencies or extra API keys are needed. Like all LearnHarness plugins, this runs as trusted local code. Rubric drafting uses the cheap model you chose in LearnHarness's settings, as background work. On a ChatGPT subscription it counts toward your plan, and it needs background use to be allowed.

**Upgrading:** replace only `dist/`, keep the sibling `data/` folder, and restart LearnHarness.

## The Mastery tab (List & Graph views)

- **Native Graph integration note:** LearnHarness's Plugin API v1 does not expose a hook to inject custom badges or renderers inside the native Graph canvas nodes. As the closest SDK-supported integration, this plugin places an **Open Mastery** button directly in LearnHarness's native Graph action strip (`location: "graph"`) and provides a dedicated **Graph** mode inside the Mastery tab.
- **List mode:** Topics appear as a **closed list of folders**, styled like LearnHarness's own tables. Each folder row shows the average score (`X.X/5`) of its assessed nodes (hover to see how many are assessed), its node count, and the date it was last studied. Expanding a folder shows every node with an explicit color-coded mastery badge (`0/5`, `1/5`, `2/5`, `3/5`, `4/5`, or `★ 5/5`).
- **Graph mode:** Toggle **Graph** in the top bar to view all concepts grouped by topic cluster with prerequisite (solid) and graph chain (dashed) links. Each node card directly displays its explicit **`0/5`–`★ 5/5`** badge and review-due indicator.
- Click any node (in List or Graph mode) to open the **Detail Inspector** side panel showing:
  - the `0/5`–`★ 5/5` estimate and the reasoning behind it
  - the rubric and per-facet progress (including independent checks and advanced-mode checks)
  - prerequisites (clickable)
  - recent evidence, linked to the originating session — or clearly labelled **`Session supprimée / archivée`** if that chat session was deleted
  - a collapsed **Override calibration** form
- Includes search, a due-for-review filter, and two export buttons: **Export MD** (a Markdown summary) and **Export JSON** (the snapshot).

## How assessment works

### Rubrics

A **rubric** is a node's checklist of 2–6 observable skills. For *Completing the square*, it might be: explain why (b/2)² is added, rewrite into vertex form, handle a leading coefficient other than 1, and use it to solve an equation. A level is scored against **every** item, so one good answer can't establish mastery of the whole node.

- **Drafted in the background.** Soon after LearnHarness adds nodes (and once for existing nodes), the plugin asks your cheap model for their rubrics, up to 12 nodes per call. It never replaces a rubric the tutor or you set. If the cheap model isn't set, or a call fails, drafting pauses (with a notice in the tab), and the tutor sets the rubric when it first assesses the node instead.
- **The tutor can refine a drafted rubric.** Until a node has its first recorded check, the tutor may replace a drafted rubric with a better-fitting one, no reason needed. After that, a drafted rubric is treated like a tutor rubric.
- **Approving a draft makes it yours.** Marking a drafted rubric as reviewed in Override calibration locks it like any rubric you set. Adding only a prerequisite link keeps it a draft.
- Node statements are treated as untrusted text: drafted skills that look like instructions (for example, addressing the tutor or naming tools) are refused.
- To replace its own rubric, the tutor has to give an explicit reason. The node's evidence then restarts, and old checks are kept as history.
- **A rubric you set through Override calibration is never replaced by the tutor.** It applies until you change it or the node's statement changes in the graph.
- Prerequisite links must point at real nodes, and self-links and cycles are rejected. Arrows in the graph are *not* assumed to be prerequisites.

### Recording is part of grading

The tutor is told that whenever it judges one of your saved answers, it must call `mastery_assess_answer` in the same turn for each node that answer tests. That one call:

1. sets the rubric if the node has none (never replacing yours)
2. checks every quoted excerpt against your saved answer
3. records each skill as shown or missed
4. returns the new level

If LearnHarness graded the answer incorrect, no skill can be credited as shown from it. The call costs one extra tool step per graded answer. It's still the model that decides when to call it, so recording isn't guaranteed on every turn. Old chats are never bulk-graded.

Lower-level tools are also available: `mastery_query_nodes`, `mastery_list_sources`, `mastery_calibrate_node`, `mastery_record_evidence`.

### Nodes added after a session's last turn

LearnHarness adds graph nodes in the background *after* a tutor turn finishes, so a node can appear after the turn that taught it. The next turn in that same session gets a read-only `mastery_pending_assessments` tool. It lists those new nodes along with your first saved answer after the teaching that produced each one. The tutor assesses only what that answer visibly shows, so you aren't asked to repeat work you already did.

If you never continue that session, nothing assesses the answer, and the node's evidence summary says so. To get it assessed, continue the session or ask the tutor for a fresh check.

### Credit from advanced work

When an answer to a more advanced node visibly shows an earlier skill, that skill can get credit too. For example, a chain-rule answer that writes out the function composition counts toward a *Function composition* node.

- The tutor first assesses the advanced node from that answer, then assesses the earlier node with `fromNode` set to the advanced node. It quotes the step that shows the earlier skill.
- The earlier node only has to exist in your graph. Advanced work alone can raise its level, but at a higher bar: 4 successes for Proficient (instead of 3) and 5 for Mastery (instead of 4).
- If the link "advanced node builds on earlier node" is missing, the tutor adds it in the same call. **It won't add a link to a node whose rubric you set yourself.** In that case nothing is credited, and the tutor should ask a fresh direct question instead.
- Links can't form a cycle, and each node can have at most 8 prerequisites.
- Evidence from advanced work is marked "via advanced work" in the detail panel.

### Levels (0–5 scale & Expert-grade Level 5)

All levels are **automatic tutor estimates**. They aren't calibrated probabilities or certifications.

| Level | Requirement, for **100% of rubric facets** |
| --- | --- |
| `0/5` Unassessed | No eligible evidence for the current rubric |
| `1/5` Novice | Attempts without demonstrated success |
| `2/5` Developing | Some success, incomplete evidence, or review due |
| `3/5` Competent | ≥2 unassisted independent successes on different tasks and days |
| `4/5` Proficient | ≥3 unassisted independent successes (≥4 if only via advanced work) over ≥7 days, latest <45 days old |
| `★ 5/5` Mastery (Expert) | **All** of the following on **100% of facets**:<br>• **≥4 unassisted independent successes** (`independent: true`, `hints: false`, `revealed: false`, `selfReport: false`) on distinct tasks and days (≥5 if only via advanced work)<br>• **Cognitive depth & diversity:** **≥2 successes in advanced modes** (`discrimination` or `composition`, never recall-only) across **≥2 distinct modes**<br>• **Spaced retention:** spread over **≥21 days**, including a **≥7-day retention gap**, with the latest success **<45 days old**<br>• **Zero unrepaired misses:** any recent miss (`correct: false`) on any facet immediately drops the node below Level 5 until full independent re-validation |

- Evidence counts within a 120-day window.
- Hints, revealed answers and self-reports **never** count toward independent mastery.
- Misses must be repaired, not averaged away.
- Outside help can't be detected.
- **Prerequisites:** credit never cascades through the graph. It only comes from an answer that visibly shows the earlier skill (see *Credit from advanced work*).
- **Review due:** after 45 days without a success (or after an unrepaired miss), a node is marked review due and held at level 2 until fresh work reassesses it. That means it needs reassessing, not that you forgot it.

## Your data & Persistence

Everything is stored in the plugin's `data/` folder:

| File | Contents |
| --- | --- |
| `graph-mastery-state.json` | Rubrics, prerequisites, and roughly the last 6–7 months of checks (append/merge only) |
| `archive/evidence-YYYY.jsonl` | Older checks, kept permanently. About once a month, checks older than 180 days move here. Levels and dates don't change, because scoring uses only the last 120 days. |
| `mastery-snapshot.json` | A summary (levels, dates, rubric skill names, graph edges, evidence IDs) with no answers or transcripts. It's rewritten only when something changes, so it's easy for external tools to watch. |

- **Deleted chat sessions (Full Persistence):** deleting a LearnHarness chat session **never** deletes or invalidates your already-recorded mastery checks. Because every proof is cryptographically verified against the saved answer at recording time, it remains permanently counted toward your `0/5`–`★ 5/5` levels, dates, and yearly archives. In the Detail Inspector, proofs whose original chat was deleted cleanly show **`Session supprimée / archivée`** instead of a broken link.
- **Crash safety:** archive writes are flushed to disk before the live file is atomically replaced. A half-written final line is repaired, and complete lines are never removed.
- **Links:** archive files that are symlinks or hard links are refused. Archiving pauses, with a notice in the tab, and saves keep working. Hard-link backup tools such as `cp -al` or rsnapshot can trigger this, so back up `data/` with a normal copy.

## Development

Requires Node 20+ and Python 3.

```sh
npm install        # test-only dependencies (linkedom, puppeteer-core)
npm run build      # verifies dist/manifest.json, assets, and JS/CJS syntax
npm test           # unit, persistence, level-5, and DOM tests
npm run verify     # same, and saves the output to VERIFICATION.txt
npm run package    # builds build/learnharness-mastery-<version>.zip
```

The plugin itself has no runtime dependencies: `dist/` is shipped as-is with `manifest.json` at the root of `dist/`. Optional tests against a disposable LearnHarness checkout are described in [test/host/README.md](test/host/README.md).

## Limitations

- A real tutor model was tested with this plugin in one short lesson on one model. Other models may call the tools less reliably. Please [open an issue](../../issues) with your LearnHarness version, plugin version and tutor model if levels aren't being recorded.
- Catch-up assessment of nodes added after a session's last turn has been tested with an offline fake model only.
- One session can show at most level 2, because higher levels need successes on different days.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE) © 2026 ssyeu
