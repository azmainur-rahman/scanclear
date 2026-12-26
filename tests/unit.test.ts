import { test } from "node:test";
import assert from "node:assert/strict";
import { runEvals } from "../lib/evals";
import { DEFAULT_RULES, PERMISSIONS, canTransition, dueAt, evaluate, suggestPath } from "../lib/rules";
import { PAYERS, buildSeed } from "../lib/seed";
import { advise, draft, draftInput, readNote, wordCount, type DraftKind } from "../lib/agents";
import { checkAdvisor, checkDraft, checkReader } from "../lib/checker";
import { appendEntry, verifyChain } from "../lib/audit";
import { projection } from "../lib/business";
import type { AuditEntry } from "../lib/types";

const seed = buildSeed();
const ctx = { ...seed, rules: DEFAULT_RULES };
const get = (id: string) => seed.requests.find((r) => r.id === id)!;

test("S01 to S14 match expected decision, risk and rules", async () => {
  const run = await runEvals();
  for (const r of run.results) assert.ok(r.passed, `${r.id}: expected ${r.expected}; got ${r.actual}; checker ${r.checker_ok}`);
  for (const r of run.results) assert.ok(r.extraction_ok, `${r.id} extraction`);
  assert.equal(run.passed, 14); assert.ok(run.fairness.equal); assert.equal(run.below_target, false);
});
test("structured seed fields give the same answers as note reading", () => {
  for (const c of seed.eval_cases) { const x = evaluate(get(c.request_id), ctx); assert.equal(x.decision, c.expected_decision, c.id); assert.equal(x.risk, c.expected_risk, c.id); }
});
test("clocks follow the worked example", () => {
  const p = PAYERS[0], g = PAYERS[2];
  assert.equal(dueAt("2026-03-02T10:00:00.000Z", p, "standard"), "2026-03-09T10:00:00.000Z");
  assert.equal(dueAt("2026-03-02T10:00:00.000Z", p, "expedited"), "2026-03-05T10:00:00.000Z");
  assert.equal(dueAt("2026-03-02T10:00:00.000Z", g, "standard"), "2026-03-12T10:00:00.000Z");
});
test("R04 threshold of 14 drops S04 from 45 to 30", () => {
  const rules = DEFAULT_RULES.map((r) => (r.code === "R04" ? { ...r, threshold: 14 } : r));
  assert.equal(evaluate(get("S04"), { ...ctx, rules }).risk, 30);
});
test("seeded clocks: 2 due within 24 hours, 1 overdue, 5 later", () => {
  const left = seed.requests.filter((r) => r.status === "SUBMITTED").map((r) => Date.parse(r.due_at!) - Date.now());
  assert.deepEqual([left.filter((x) => x > 0 && x <= 864e5).length, left.filter((x) => x < 0).length, left.filter((x) => x > 864e5).length], [2, 1, 5]);
});
test("note reader handles negation, plans, conflicts and unclear duration", () => {
  assert.equal(readNote("Low back pain. Will start 6 weeks of physical therapy. Requesting lumbar MRI without contrast.").therapy_days, null);
  assert.equal(readNote("Completed some physical therapy. Requesting lumbar MRI without contrast.").therapy_days, null);
  assert.equal(readNote("Did 6 weeks of physical therapy. Chart says physical therapy for 2 weeks.").therapy_days, null);
  assert.equal(readNote("Patient denies urinary retention. No pacemaker.").red_flag, null);
  assert.equal(readNote("Patient denies urinary retention. No pacemaker.").implant, null);
  assert.equal(readNote("New left leg weakness since Monday.").red_flag, "new neurological deficit");
  assert.equal(readNote("Requesting lumbar MRI.").cpt, null);
});
test("eGFR, missing fields, cap and combined rules", () => {
  assert.deepEqual(evaluate({ ...get("S06"), egfr: 25 }, ctx).rule_codes, ["R09", "R06"]);
  const none = evaluate({ ...get("S01"), cpt: "" }, ctx);
  assert.equal(none.decision, "NEEDS_FIX"); assert.deepEqual(none.missing_fields, ["cpt"]); assert.ok(!none.rule_codes.includes("R12"));
  const worst = evaluate({ ...get("S08"), icd10: "C71.9", therapy_days: 0, member_id: "DEMO-1001", payer_id: "gulf", note_date: new Date(Date.now() - 90 * 864e5).toISOString() }, { ...ctx, documents: [] });
  assert.equal(worst.risk, 95); assert.equal(worst.band, "High");
});
test("checker rejects bad AI output", () => {
  const note = get("S04").note_text, good = readNote(note), res = evaluate(get("S04"), ctx);
  const adv = advise({ request: get("S04"), result: res, note_present: true, therapy_unclear: false, memory: [] });
  assert.deepEqual(adv, { decision: "NEEDS_FIX", reason: "Only 21 of 42 therapy days are documented and the therapy record is missing.", rule_codes: ["R04", "R05"], confidence: 0.93, next_step: adv.next_step });
  assert.deepEqual(checkReader(good, note), []);
  assert.ok(checkReader({ ...good, evidence: [...good.evidence, { field: "cpt", quote: "invented words" }] }, note).length);
  assert.ok(checkReader({ ...good, cpt: "99999" }, note).length);
  assert.ok(checkReader({ cpt: "72148" }, note).length);
  assert.ok(checkAdvisor({ ...adv, decision: "READY" }, res).length);
  assert.ok(checkAdvisor({ ...adv, rule_codes: ["R04", "R05", "R99"] }, res).length);
  assert.ok(checkAdvisor({ ...adv, reason: "word ".repeat(31) }, res).length);
  assert.ok(checkAdvisor({ ...adv, confidence: 3 }, res).length);
});
test("every draft kind passes the checker and stays under 180 words", () => {
  for (const kind of ["letter", "payer_message", "patient_en", "patient_es", "resubmit", "p2p", "appeal", "overdue"] as DraftKind[])
    for (const id of ["S01", "S07", "S13", "X01"]) {
      const i = draftInput(kind, get(id), PAYERS[0], ["Clinical note"], { denial_reason: "Therapy record not received.", deadline: null, hours: 168 });
      const t = draft(i); assert.deepEqual(checkDraft(t, i), [], `${kind} ${id}: ${t}`); assert.ok(wordCount(t) <= 180);
    }
  const i = draftInput("letter", get("S01"), PAYERS[0], []);
  assert.ok(checkDraft("Patient had 99 days of therapy", i).length);
});
test("states, denial paths and permissions", () => {
  assert.ok(canTransition("DRAFT", "READY")); assert.ok(!canTransition("NEEDS_FIX", "SUBMITTED")); assert.ok(!canTransition("DRAFT", "SUBMITTED")); assert.ok(canTransition("DENIED", "APPEALED"));
  assert.deepEqual(seed.denials.map((d) => suggestPath(d.reason).path), ["resubmit", "p2p", "appeal"]);
  assert.ok(!(PERMISSIONS.review.roles as string[]).includes("admin"));
});
test("audit chain detects a change", () => {
  const log: AuditEntry[] = [];
  for (let i = 0; i < 5; i++) appendEntry(log, { actor_role: "system", action: "x", entity: "e", entity_id: String(i) });
  assert.equal(verifyChain(log), null);
  assert.equal(verifyChain(log.map((e, i) => (i === 2 ? { ...e, after: "changed" } : e))), 3);
});
test("projection totals are calculated", () => {
  const p = projection();
  assert.deepEqual(p.map((y) => Number((y.revenue / 1e6).toFixed(2))), [0.13, 1.57, 10.4, 39.6, 100]);
  assert.equal(Number((p[4].cost / 1e6).toFixed(2)), 25.9); assert.equal(Number((p[4].margin * 100).toFixed(1)), 74.1);
});
