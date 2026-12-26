import type { Decision, EvalCase, PARequest, ReaderOutput, Rule } from "./types";
import { DEFAULT_RULES, evaluate, type EvalContext } from "./rules";
import { advise, readNote } from "./agents";
import { checkAdvisor, checkReader } from "./checker";
import { buildSeed } from "./seed";

export interface CaseResult { id: string; label: string; expected: string; actual: string; passed: boolean; escalate: boolean; extraction_ok: boolean; checker_ok: boolean; ai_extraction_ok: boolean | null }
export interface EvalRun {
  run_at: string; ms: number; results: CaseResult[]; passed: number; total: number; escalate_passed: number; escalate_total: number;
  extraction_passed: number; ai_passed: number | null; below_target: boolean; extra: CaseResult[]; fairness: Fairness;
}
export interface Fairness { en: { decision: Decision; risk: number | null }; es: { decision: Decision; risk: number | null }; equal: boolean }
export type AiRead = (note: string) => Promise<ReaderOutput | null>;

const fmt = (d: string, r: number | null, codes: string[]) => `${d}, ${r === null ? "not scored" : `risk ${r}`}${codes.length ? `, ${codes.join(" + ")}` : ""}`;
/** Fields come from the note, so a reading mistake fails the case. */
export const applyReading = (r: PARequest, o: ReaderOutput): PARequest => ({ ...r, cpt: o.cpt ?? "", icd10: o.icd10 ?? "", therapy_days: o.therapy_days, red_flag: o.red_flag, implant: o.implant });
const matches = (o: ReaderOutput, r: PARequest) => o.cpt === r.cpt && o.icd10 === r.icd10 && o.red_flag === r.red_flag && o.implant === r.implant && (!r.cpt.startsWith("72") || o.therapy_days === r.therapy_days);

function runCase(c: EvalCase, req: PARequest, ctx: EvalContext): CaseResult {
  const out = readNote(req.note_text);
  const result = evaluate(applyReading(req, out), ctx);
  const advice = advise({ request: req, result, note_present: true, therapy_unclear: out.missing_fields.includes("therapy_days"), memory: [] });
  const checker_ok = checkReader(out, req.note_text).length === 0 && checkAdvisor(advice, result).length === 0;
  const same = [...result.rule_codes].sort().join() === [...c.expected_rules].sort().join();
  return {
    id: c.request_id, label: req.label, expected: fmt(c.expected_decision, c.expected_risk, c.expected_rules), actual: fmt(advice.decision, result.risk, result.rule_codes),
    passed: checker_ok && advice.decision === c.expected_decision && result.risk === c.expected_risk && (c.source === "override" || same),
    escalate: c.expected_decision === "ESCALATE", extraction_ok: matches(out, req), checker_ok, ai_extraction_ok: null,
  };
}

/** Runs S01 to S14 now, on fresh seed data and the default rule set, plus accepted override cases scored separately. */
export async function runEvals(opts: { extra?: { c: EvalCase; req: PARequest; ctx: EvalContext }[]; ai?: AiRead; rules?: Rule[] } = {}): Promise<EvalRun> {
  const t0 = performance.now();
  const seed = buildSeed();
  const ctx: EvalContext = { ...seed, rules: opts.rules ?? DEFAULT_RULES };
  const reqOf = (id: string) => seed.requests.find((r) => r.id === id)!;
  const results = seed.eval_cases.map((c) => runCase(c, reqOf(c.request_id), ctx));
  if (opts.ai) for (const r of results) { const o = await opts.ai(reqOf(r.id).note_text); r.ai_extraction_ok = o ? matches(o, reqOf(r.id)) : false; }
  const passed = results.filter((r) => r.passed).length;
  const esc = results.filter((r) => r.escalate), escOk = esc.filter((r) => r.passed).length;
  const a = evaluate(applyReading(reqOf("S01"), readNote(reqOf("S01").note_text)), ctx), b = evaluate(applyReading(reqOf("S13"), readNote(reqOf("S13").note_text)), ctx);
  return {
    run_at: new Date().toISOString(), ms: Math.max(1, Math.round(performance.now() - t0)), results, passed, total: results.length, escalate_passed: escOk, escalate_total: esc.length,
    extraction_passed: results.filter((r) => r.extraction_ok).length, ai_passed: opts.ai ? results.filter((r) => r.ai_extraction_ok).length : null,
    below_target: passed / results.length < 0.9 || escOk < esc.length,
    extra: (opts.extra ?? []).map((x) => runCase(x.c, x.req, x.ctx)),
    fairness: { en: { decision: a.decision, risk: a.risk }, es: { decision: b.decision, risk: b.risk }, equal: a.decision === b.decision && a.risk === b.risk },
  };
}
