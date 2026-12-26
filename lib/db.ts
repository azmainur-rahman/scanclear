import type { AuditEntry, Coverage, DecisionRow, Denial, Doc, Engine, EvalCase, PARequest, Payer, ReaderOutput, Role, Rule } from "./types";
import type { EvalRun } from "./evals";
import { DEFAULT_RULES, evaluate } from "./rules";
import { PAYERS, buildSeed } from "./seed";
import { advise } from "./agents";
import { appendEntry } from "./audit";

export interface Packet { letter: string; payer_message: string; patient_en: string; patient_es: string; engine: Engine }
export interface Meta {
  v: 1; seeded_at: string; role: Role; role_chosen: boolean; tour: { open: boolean; step: number }; open_id: string;
  packets: Record<string, Packet>; readings: Record<string, { output: ReaderOutput; engine: Engine; note: string }>; eval_run: EvalRun | null; ai_calls: number; next_id: number;
}
export interface DB extends Meta {
  requests: PARequest[]; payers: Payer[]; coverage: Coverage[]; documents: Doc[]; rules: Rule[]; decisions: DecisionRow[]; denials: Denial[]; audit_log: AuditEntry[]; eval_cases: EvalCase[];
}
const TABLES = ["requests", "payers", "coverage", "documents", "rules", "decisions", "denials", "audit_log", "eval_cases"] as const;

export function createDB(now = Date.now()): DB {
  const seed = buildSeed(now);
  const db: DB = {
    v: 1, seeded_at: new Date(now).toISOString(), role: "coordinator", role_chosen: false, tour: { open: true, step: 0 }, open_id: "S04", packets: {}, readings: {}, eval_run: null, ai_calls: 0, next_id: 1,
    payers: structuredClone(PAYERS), rules: structuredClone(DEFAULT_RULES), decisions: [], audit_log: [], ...seed,
  };
  const time = db.seeded_at;
  appendEntry(db.audit_log, { actor_role: "system", action: "demo copy created", entity: "demo", entity_id: "visitor", after: `${db.requests.length} synthetic requests`, time });
  for (const d of db.denials) appendEntry(db.audit_log, { actor_role: "system", action: "denial recorded (R11)", entity: "denial", entity_id: d.id, after: d.reason, time });
  // Escalations are produced by the same engine as every other check, so the review queue is not empty on arrival.
  for (const r of db.requests.filter((x) => x.status === "DRAFT")) {
    const result = evaluate(r, { ...db, now });
    if (result.decision !== "ESCALATE") continue;
    const out = advise({ request: r, result, note_present: true, therapy_unclear: false, memory: [] });
    db.decisions.push({ id: `V-${r.id}`, created_at: time, request_id: r.id, agent: "Advisor", engine: "rules", output_json: out, rule_codes: result.rule_codes, risk: result.risk, confidence: out.confidence, human_action: null, human_reason: null });
    r.status = "ESCALATED";
    appendEntry(db.audit_log, { actor_role: "system", action: `status changed (${result.rule_codes.join(", ")})`, entity: "request", entity_id: r.id, before: "DRAFT", after: "ESCALATED", time });
  }
  return db;
}

/** Seed dates move forward with the clock so results stay correct on a later visit. Visitor submissions keep their real times. */
export function rollDates(db: DB, now = Date.now()): DB {
  const shift = now - Date.parse(db.seeded_at);
  if (shift < 6 * 3_600_000) return db;
  const mv = <T extends string | null>(s: T): T => (s ? (new Date(Date.parse(s) + shift).toISOString() as T) : s);
  for (const r of db.requests) {
    r.note_date = mv(r.note_date); r.service_date = mv(r.service_date); r.created_at = mv(r.created_at);
    if (!r.user_submitted) { r.received_at = mv(r.received_at); r.due_at = mv(r.due_at); }
  }
  for (const c of db.coverage) { c.start_date = mv(c.start_date); c.end_date = mv(c.end_date); }
  for (const d of db.documents) d.date = mv(d.date);
  for (const d of db.denials) d.letter_deadline = mv(d.letter_deadline);
  db.seeded_at = new Date(now).toISOString();
  return db;
}

export function toPayload(db: DB) {
  const { requests, payers, coverage, documents, rules, decisions, denials, audit_log, eval_cases, ...meta } = db;
  return { meta, requests, payers, coverage, documents, rules, decisions, denials, audit_log, eval_cases };
}
const rank = (id: string) => "SRQX".indexOf(id[0]);
export function fromPayload(p: unknown): DB | null {
  const x = p as ReturnType<typeof toPayload> | null;
  if (!x || x.meta?.v !== 1 || !TABLES.every((t) => Array.isArray(x[t]))) return null;
  const db = { ...x.meta, ...Object.fromEntries(TABLES.map((t) => [t, x[t]])) } as DB;
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, "en", { numeric: true });
  db.requests.sort((a, b) => rank(a.id) - rank(b.id) || byId(a, b));
  db.audit_log.sort((a, b) => a.seq - b.seq);
  db.decisions.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  for (const t of [db.rules, db.denials, db.eval_cases, db.payers]) (t as { id: string }[]).sort(byId);
  return db;
}
export const isDB = (x: unknown): x is DB => Boolean(x && (x as DB).v === 1 && TABLES.every((t) => Array.isArray((x as DB)[t])));
