// Host regression test for the new-node assessment gap (LearnHarness 0.7.0).
// Copied into a DISPOSABLE LearnHarness 0.7.0 checkout's tests/ and run with its tsx:
//   LH_MASTERY_DIST=<plugin>/dist NODE_ENV=test node_modules/.bin/tsx --test tests/zz-mastery-new-node.test.ts
// Uses the app's real plugin runtime, chat store and graph store in a temporary LH_DATA_DIR,
// and an offline faux model for the tutor turn. Anonymized fixture; no network, no live data.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, test } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";

const dist = process.env.LH_MASTERY_DIST;
if (!dist || !fs.existsSync(path.join(dist, "manifest.json"))) throw new Error("Set LH_MASTERY_DIST to the plugin's dist/ folder");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-mastery-newnode-"));
const data = path.join(root, "data");
process.env.LH_DATA_DIR = data;
process.env.LH_AUTH_FILE = path.join(root, "auth.json");
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("Unexpected network in mastery host test"); };
after(() => { globalThis.fetch = originalFetch; fs.rmSync(root, { recursive: true, force: true }); });

const PLUGIN = "learnharness-mastery";
fs.mkdirSync(path.join(data, "plugins", PLUGIN), { recursive: true });
fs.cpSync(dist, path.join(data, "plugins", PLUGIN, "dist"), { recursive: true });

const { getPluginHost } = await import("../src/server/plugins.ts");
const { createTeacherAgent } = await import("../src/agent/teacher-agent.ts");
const { stores } = await import("../src/server/stores.ts");
const { chatStore, graphStore } = stores;

const QUESTION = "A quantity starts at 500 and increases by 8% of its current amount each period. Write a formula for the amount after n whole periods.";
const FACETS = ["Writes B(1+r)^n for repeated percentage growth", "Explains why the per-period multiplier is 1+r"];

/** Anonymized transcript: teaching turn (node provenance), native Explain check, learner answer, last tutor turn. */
function seedSession(title: string, tag: string) {
	const chat = chatStore.createChat(title);
	const t0 = Date.now() - 120_000;
	const callId = `call_${tag}`;
	const ids = { teach: `msg_${tag}_teach`, ask: `msg_${tag}_ask`, answer: `msg_${tag}_answer`, close: `msg_${tag}_close` };
	const assistant = (id: string, content: unknown[], timestamp: number) => ({ id, role: "assistant", content, api: "faux", provider: "faux", model: "faux", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp });
	chatStore.saveMessages(chat.id, [
		{ id: `msg_${tag}_user`, role: "user", content: "teach me percentage growth", timestamp: t0 },
		assistant(ids.teach, [{ type: "text", text: "Each period multiplies the amount by 1 + r." }], t0 + 1000),
		{ ...assistant(ids.ask, [{ type: "toolCall", id: callId, name: "explain", arguments: { type: "check", nodeId: "plan-slug", question: QUESTION, correctAnswer: "500(1.08)^n" } }], t0 + 2000), stopReason: "toolUse" },
		{ id: ids.answer, role: "toolResult", toolCallId: callId, toolName: "explain", isError: false, content: [{ type: "text", text: "{\"kind\":\"explain\",\"text\":\"x = 500(1.08)^n\"}" }],
			details: { kind: "explain", tool: "explain", questionText: QUESTION, options: [], dontKnow: false, answers: [], answeredAt: new Date(t0 + 3000).toISOString(), text: "x = 500(1.08)^n" }, timestamp: t0 + 3000 },
		assistant(ids.close, [{ type: "text", text: "Good. Next, logarithms." }], t0 + 4000), // last tutor turn
	] as never);
	return { chat, ids };
}
function commitNode(id: string, chatId: string, provenanceMessageId: string) {
	// What extraction does after the turn settles: append the node with provenance.
	graphStore.appendNode({ id, name: "Compound percentage growth", statement: "Repeated percentage growth at rate r multiplies the amount by 1+r each period, giving B(1+r)^n after n periods.", aliases: [], createdAt: new Date().toISOString(), provenance: [{ chatId, messageId: provenanceMessageId }] });
}
const statePath = () => path.join(data, "plugins", PLUGIN, "data", "graph-mastery-state.json");
const readState = () => fs.existsSync(statePath()) ? JSON.parse(fs.readFileSync(statePath(), "utf8")) : { config: {}, events: [] };
const results = (agent: { state: { messages: unknown[] } }) => agent.state.messages.filter((m: any) => m.role === "toolResult") as any[];
const evidence = (nodeId: string, sourceMessageId: string, facet: string) => ({ nodeId, sourceMessageId, facet, correct: true, mode: "recall", independent: true, hints: false, revealed: false, selfReport: false, observed: "500(1.08)^n" });

test("new node committed after the last tutor turn is assessed on the next turn from the saved answer", { timeout: 30000 }, async () => {
	const host = await getPluginHost();
	await host.setEnabled(PLUGIN, true);
	assert.equal(host.list().find(p => p.id === PLUGIN)?.status, "active", JSON.stringify(host.list()));

	const { chat, ids } = seedSession("Fixture growth", "g");
	// Loadouts BEFORE the node exists: mastery tools + instructions for every agent kind, but nothing pending.
	for (const agent of ["teacher", "practice", "prober"] as const) {
		const c = host.agentContributions({ chatId: chat.id, agent }, []);
		const names = c.tools.map(t => t.name);
		for (const name of ["mastery_query_nodes", "mastery_list_sources", "mastery_calibrate_node", "mastery_record_evidence"]) assert(names.includes(name), `${agent} loadout has ${name}: ${names}`);
		assert(!names.includes("mastery_pending_assessments"), `${agent}: nothing pending before commit`);
		assert(c.instructions.some(t => /mastery_pending_assessments/.test(t)), `${agent} gets mastery instructions`);
	}

	commitNode("n_fixture_growth", chat.id, ids.teach);
	// Extraction alone records no evidence and leaves the node unassessed, with the limitation surfaced.
	const report = await host.call(PLUGIN, "graph-report") as any;
	const node = report.nodes.find((n: any) => n.id === "n_fixture_growth");
	assert.equal(node.level, null); assert.equal(node.eventCount, 0);
	assert.match(node.evidenceSummary, /added after the last tutor turn/);
	assert.equal(readState().events.length, 0, "extraction records no evidence");
	assert.equal(readState().config.n_fixture_growth, undefined, "extraction sets no rubric");

	// Next same-session turn: the learner continues; the teacher loadout now offers the pending tool.
	chatStore.saveMessages(chat.id, [...chatStore.getChat(chat.id)!.messages, { id: "msg_g_next", role: "user", content: "ok, continue", timestamp: Date.now() }] as never);
	const faux = createFauxCore({});
	faux.setResponses([
		fauxAssistantMessage([fauxToolCall("mastery_pending_assessments", {}, { id: "p1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("mastery_calibrate_node", { nodeId: "n_fixture_growth", facets: FACETS }, { id: "c1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("mastery_record_evidence", evidence("n_fixture_growth", ids.answer, FACETS[0]), { id: "r1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("mastery_record_evidence", evidence("n_fixture_growth", ids.answer, FACETS[0]), { id: "r2" })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Your formula 500(1.08)^n was right. Quick check: why is the multiplier 1.08?"),
	]);
	const agent = createTeacherAgent(undefined, { chatId: chat.id, engine: { model: faux.getModel(), streamFn: faux.streamSimple }, pluginContributions: host.agentContributions });
	assert(agent.state.tools.some(t => t.name === "mastery_pending_assessments"), "pending tool offered on the next turn");
	await agent.prompt("ok, continue");
	const [pending, calibrated, first, retry] = results(agent);
	assert.equal(pending.isError, false);
	const offered = pending.details.nodes;
	assert.equal(offered.length, 1); assert.equal(offered[0].nodeId, "n_fixture_growth");
	assert.equal(offered[0].needsCalibration, true); assert.equal(offered[0].userLocked, false);
	assert.deepEqual(offered[0].candidates.map((c: any) => c.sourceMessageId), [ids.answer], "only the saved answer that followed the teaching");
	assert.match(offered[0].candidates[0].answer, /500\(1\.08\)\^n/); assert.match(offered[0].candidates[0].question, /8%/);
	assert.equal(calibrated.isError, false, JSON.stringify(calibrated.content));
	assert.equal(first.isError, false, JSON.stringify(first.content)); assert.equal(first.details.deduplicated, false);
	assert.equal(retry.isError, false); assert.equal(retry.details.deduplicated, true, "retry does not duplicate");
	const state = readState();
	assert.deepEqual(state.config.n_fixture_growth.facets, FACETS, "rubric appears");
	assert.equal(state.events.length, 1, "exactly one evidence record");
	assert.equal(state.events[0].facet, FACETS[0], "only the facet the answer shows is credited");
	assert.equal(state.events[0].source.messageId, ids.answer);
	const after = (await host.call(PLUGIN, "graph-report") as any).nodes.find((n: any) => n.id === "n_fixture_growth");
	assert.equal(after.eventCount, 1); assert(after.events.every((e: any) => e.sourceValid), "evidence verified against the saved answer");

	// After that turn is saved, the node is no longer announced.
	chatStore.saveMessages(chat.id, [...chatStore.getChat(chat.id)!.messages, ...agent.state.messages.filter((m: any) => m.role === "assistant").slice(-1).map((m: any) => ({ ...m, id: "msg_g_after", timestamp: Date.now() }))] as never);
	assert(!host.agentContributions({ chatId: chat.id, agent: "teacher" }, []).tools.some(t => t.name === "mastery_pending_assessments"));
});

test("a user-set rubric stays locked on the catch-up turn; assessment uses it as written", { timeout: 30000 }, async () => {
	const host = await getPluginHost();
	const { chat, ids } = seedSession("Fixture growth locked", "l");
	commitNode("n_fixture_locked", chat.id, ids.teach);
	const userFacets = ["Writes the growth formula", "States the growth factor"];
	await host.call(PLUGIN, "graph-configure", { nodeId: "n_fixture_locked", facets: userFacets });
	assert.equal(readState().events.filter((e: any) => e.nodeId === "n_fixture_locked").length, 0);
	const faux = createFauxCore({});
	faux.setResponses([
		fauxAssistantMessage([fauxToolCall("mastery_pending_assessments", {}, { id: "p1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("mastery_calibrate_node", { nodeId: "n_fixture_locked", facets: FACETS, reason: "prefer mine" }, { id: "c1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("mastery_record_evidence", evidence("n_fixture_locked", ids.answer, userFacets[0]), { id: "r1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Done."),
	]);
	const agent = createTeacherAgent(undefined, { chatId: chat.id, engine: { model: faux.getModel(), streamFn: faux.streamSimple }, pluginContributions: host.agentContributions });
	await agent.prompt("continue");
	const [pending, calibrate, record] = results(agent);
	const offered = pending.details.nodes.find((n: any) => n.nodeId === "n_fixture_locked");
	assert.equal(offered.userLocked, true); assert.deepEqual(offered.facets, userFacets);
	assert.equal(calibrate.isError, true, "tutor cannot replace a user rubric");
	assert.equal(record.isError, false, JSON.stringify(record.content));
	const state = readState();
	assert.deepEqual(state.config.n_fixture_locked.facets, userFacets, "user rubric unchanged");
	assert.equal(state.config.n_fixture_locked.calibrationSource, "user");
	assert.equal(state.events.filter((e: any) => e.nodeId === "n_fixture_locked").length, 1);
});
