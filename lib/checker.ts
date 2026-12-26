import type { AdvisorOutput, CheckResult, ReaderOutput } from "./types";
import { CPT } from "./rules";
import { IMPLANTS, RED_FLAGS, wordCount, type DraftInput } from "./agents";

/** The Checker is ordinary code. It returns a list of reasons to reject an AI output; an empty list means accepted. */
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const keysOk = (o: Record<string, unknown>, keys: string[]) => keys.every((k) => k in o) && Object.keys(o).every((k) => keys.includes(k));
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === "string");

const FIELDS = ["cpt", "icd10", "therapy_days", "red_flag", "implant"] as const;
export function checkReader(o: unknown, note: string): string[] {
  if (!isObj(o) || !keysOk(o, ["cpt", "icd10", "therapy_days", "red_flag", "implant", "language", "missing_fields", "evidence"])) return ["wrong schema"];
  const e: string[] = [];
  if (o.cpt !== null && !(typeof o.cpt === "string" && o.cpt in CPT)) e.push("unknown CPT value");
  if (o.icd10 !== null && !(typeof o.icd10 === "string" && /^[A-Z]\d{2}(\.\d{1,4})?$/.test(o.icd10))) e.push("invalid ICD-10 value");
  if (o.therapy_days !== null && !(Number.isInteger(o.therapy_days) && (o.therapy_days as number) >= 0 && (o.therapy_days as number) <= 3650)) e.push("invalid therapy days");
  if (o.red_flag !== null && !RED_FLAGS.includes(o.red_flag as string)) e.push("unknown red flag value");
  if (o.implant !== null && !IMPLANTS.includes(o.implant as string)) e.push("unknown implant value");
  if (o.language !== "en" && o.language !== "es") e.push("unknown language");
  if (!strs(o.missing_fields)) e.push("wrong schema: missing_fields");
  if (!Array.isArray(o.evidence) || !o.evidence.every((x) => isObj(x) && typeof x.field === "string" && typeof x.quote === "string")) return [...e, "wrong schema: evidence"];
  const ev = o.evidence as ReaderOutput["evidence"];
  for (const x of ev) if (!x.quote.trim() || !note.includes(x.quote)) e.push(`quote not found in note (${x.field})`);
  for (const f of FIELDS) if (o[f] !== null && !ev.some((x) => x.field === f)) e.push(`no quote for ${f}`);
  return e;
}

export function checkAdvisor(o: unknown, result: CheckResult): string[] {
  if (!isObj(o) || !keysOk(o, ["decision", "reason", "rule_codes", "confidence", "next_step"])) return ["wrong schema"];
  const e: string[] = [];
  if (!["READY", "NEEDS_FIX", "ESCALATE", "NOT_REQUIRED"].includes(o.decision as string)) e.push("unknown decision value");
  else if (o.decision !== result.decision) e.push("decision differs from the rules");
  if (typeof o.reason !== "string" || !o.reason.trim()) e.push("reason missing");
  else if (wordCount(o.reason) > 30) e.push("reason longer than 30 words");
  if (!strs(o.rule_codes)) e.push("wrong schema: rule_codes");
  else {
    if (o.rule_codes.some((c) => !result.retrieved.includes(c))) e.push("rule code was not retrieved");
    if (result.rule_codes.some((c) => !(o.rule_codes as string[]).includes(c))) e.push("a triggered rule is not listed");
  }
  if (typeof o.confidence !== "number" || !(o.confidence >= 0 && o.confidence <= 1)) e.push("confidence outside 0 to 1");
  if (typeof o.next_step !== "string" || !o.next_step.trim()) e.push("next step missing");
  return e;
}

export function checkDraft(text: unknown, input: DraftInput): string[] {
  if (typeof text !== "string" || !text.trim()) return ["wrong schema"];
  const e: string[] = [];
  if (wordCount(text) > 180) e.push("draft longer than 180 words");
  const known = JSON.stringify(input) + " 911";
  const unknown = (text.match(/\d+(?:[.-]\d+)*/g) ?? []).filter((n) => !known.includes(n));
  if (unknown.length) e.push("draft contains a number that is not in the approved fields");
  return e;
}

export const asAdvisor = (o: unknown) => o as AdvisorOutput;
