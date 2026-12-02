# LearnHarness Mastery

A community plugin for [LearnHarness](https://github.com/amosblomqvist/learnharness) that estimates how well you know each concept in your knowledge graph, on a 1–5 scale, from your actual answers.

- **Every topic, one engine.** Every saved graph node in any subject gets tracked, with no per-subject setup.
- **Evidence, not coverage.** Reading, graph coverage, study time and tutor praise never count. Only your saved answers do.
- **Every node gets a rubric.** Right after LearnHarness adds nodes, the plugin drafts their rubrics with your **cheap model**, in batches. The tutor can refine a drafted rubric before it's first used.
- **Your data stays yours.** Everything is kept in the plugin's own `data/` folder. LearnHarness's graph and chats are never modified.

> Tested with **LearnHarness 0.7.0** only.

## Install

1. Download `learnharness-mastery-<version>.zip` from [Releases](../../releases) and unzip it.
2. In LearnHarness, open **Settings → Community plugins** and copy the path shown under **Plugins directory**. On macOS this is usually `~/Library/Application Support/LearnHarness/data/plugins/`.
3. Move the `learnharness-mastery` folder there, so that the result is `<plugins-directory>/learnharness-mastery/dist/manifest.json`.
4. Refresh, enable **LearnHarness Mastery**, and choose **Open Mastery** in the sidebar.

No build step or API key is needed. Like all LearnHarness plugins, this runs as trusted local code. Rubric drafting uses the cheap model you chose in LearnHarness's settings, as background work. On a ChatGPT subscription it counts toward your plan, and it needs background use to be allowed.

**Upgrading:** replace only `dist/`, keep the sibling `data/` folder, and restart LearnHarness.

## The Mastery tab

- Topics appear as a **closed list of folders**, styled like LearnHarness's own tables. Each folder row shows the average level of its assessed nodes (hover to see how many are assessed), its node count, and the date it was last studied.
- Expand a folder to see its nodes. Each one shows a level and a last-studied date. **"—" means unassessed**, which is not the same as Novice.
- Click a node to open a side panel showing:
  - the estimate and the reasoning behind it
  - the rubric and the status of each item
  - prerequisites (clickable)
  - recent evidence, linked to the session it came from
  - a collapsed **Override calibration** form
- There's also search, a due-for-review filter, and two export buttons: **Export MD** (a Markdown summary) and **Export JSON** (the snapshot).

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

### Levels

All levels are **automatic tutor estimates**. They aren't calibrated probabilities or certifications.

| Level | Requirement, for every rubric item |
| --- | --- |
| — | No eligible evidence for the current rubric |
| 1 Novice | Attempts without demonstrated success |
| 2 Developing | Some success, incomplete evidence, or review due |
| 3 Competent | ≥2 independent successes on different tasks and days |
| 4 Proficient | ≥3 independent successes (≥4 if only via advanced work) over ≥7 days, the latest under 45 days old |
| 5 Mastery | ≥4 independent successes on different tasks and days (≥5 if only via advanced work), spread over ≥21 days, in ≥2 kinds of check, including one after a gap of ≥7 days, the latest under 45 days old, with no unrepaired misses |

- Evidence counts within a 120-day window.
- Hints, revealed answers and self-reports never count.
- Misses must be repaired, not averaged away.
- Outside help can't be detected.
- **Prerequisites:** credit never cascades through the graph. It only comes from an answer that visibly shows the earlier skill (see *Credit from advanced work*).
- **Review due:** after 45 days without a success, a node is marked review due and held at level 2 until fresh work reassesses it. That means it needs reassessing, not that you forgot it.

## Your data

Everything is stored in the plugin's `data/` folder:

| File | Contents |
| --- | --- |
| `graph-mastery-state.json` | Rubrics, prerequisites, and roughly the last 6–7 months of checks |
| `archive/evidence-YYYY.jsonl` | Older checks, kept permanently. About once a month, checks older than 180 days move here. Levels and dates don't change, because scoring uses only the last 120 days. |
| `mastery-snapshot.json` | A summary (levels, dates, rubric skill names, evidence IDs) with no answers or transcripts. It's rewritten only when something changes, so it's easy for external tools to watch. |

- **Crash safety:** archive writes are flushed to disk before the live file is atomically replaced. A half-written final line is repaired, and complete lines are never removed.
- **Links:** archive files that are symlinks or hard links are refused. Archiving pauses, with a notice in the tab, and saves keep working. Hard-link backup tools such as `cp -al` or rsnapshot can trigger this, so back up `data/` with a normal copy.
- **Deleted sessions:** deleting a LearnHarness session removes its recent checks from scoring, because they can no longer be verified against your answer. Archived checks are kept.

## Development

Requires Node 20+ and Python 3.

```sh
npm install        # test-only dependencies (linkedom, puppeteer-core)
npm test           # unit and DOM tests
npm run verify     # same, and saves the output to VERIFICATION.txt
npm run package    # builds build/learnharness-mastery-<version>.zip
```

The plugin itself has no runtime dependencies: `dist/` is shipped as-is. Optional tests against a disposable LearnHarness checkout are described in [test/host/README.md](test/host/README.md).

## Limitations

- A real tutor model was tested with this plugin in one short lesson on one model. Other models may call the tools less reliably. Please [open an issue](../../issues) with your LearnHarness version, plugin version and tutor model if levels aren't being recorded.
- Catch-up assessment of nodes added after a session's last turn has been tested with an offline fake model only.
- One session can show at most level 2, because higher levels need successes on different days.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE) © 2026 ssyeu
