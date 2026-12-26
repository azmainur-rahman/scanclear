import type { CheckResult, Coverage, Decision, DenialPath, Doc, DocType, PARequest, Payer, Region, Role, Rule, Status, Triggered, Urgency } from "./types";

/** The single rules module. Every page, agent check and test goes through evaluate(). */
export const POLICY_LABEL = "Synthetic payer policy for demonstration, not clinical guidance or any real payer's criteria";
const SYN = "Synthetic demo policy";
const T0 = "2026-01-01T00:00:00.000Z";
const r = (code: string, title: string, condition: string, outcome: string, risk_points: number, o: Partial<Rule> = {}): Rule => ({
  id: code, created_at: T0, code, title, condition, outcome, risk_points, threshold: null, unit: null, version: 1, source: SYN,
  active: true, regions: "all", safety: false, ...o,
});
const BOTH: Region[] = ["lumbar", "brain"];

export const DEFAULT_RULES: Rule[] = [
  r("R01", "Coverage inactive", "Coverage is not active on the date of service", "NEEDS_FIX", 35),
  r("R02", "Red flag present", "Cauda equina signs, new neurological deficit, first seizure or suspected new tumor", "ESCALATE", 0, { regions: BOTH, safety: true }),
  r("R03", "Emergency department service", "Service is delivered in the emergency department", "NOT_REQUIRED", 0, { safety: true }),
  r("R04", "Conservative therapy too short", "Lumbar MRI without a red flag has fewer therapy days than the threshold", "NEEDS_FIX", 15, { threshold: 42, unit: "days", regions: ["lumbar"] }),
  r("R05", "Required document missing", "Lumbar: note and therapy record. Brain: note and neurological exam. Known tumor: also prior imaging. Points per missing item, maximum 50", "NEEDS_FIX", 25, { regions: BOTH }),
  r("R06", "Clinical note too old", "Clinical note is older than the threshold", "NEEDS_FIX", 10, { threshold: 60, unit: "days" }),
  r("R07", "Possible duplicate request", "Same member and CPT already requested inside the window", "NEEDS_FIX", 10, { threshold: 30, unit: "days" }),
  r("R08", "Diagnosis does not fit body region", "ICD-10 code does not match the body region of the CPT code", "NEEDS_FIX", 25, { regions: BOTH }),
  r("R09", "MRI safety review", "Pacemaker or other implant, or eGFR under the threshold with a contrast scan", "ESCALATE", 0, { threshold: 30, unit: "eGFR", regions: BOTH, safety: true }),
  r("R10", "Payer decision clock", "Standard 7 calendar days, expedited 72 hours from receipt. Warn at 24 hours left; escalate if overdue. Commercial plans use their configured clock", "CLOCK", 0, { source: "CMS-0057-F", safety: true }),
  r("R11", "Denial record", "Record the payer's specific reason and the appeal deadline printed in its letter. Never invent a deadline", "RECORD", 0),
  r("R12", "No matching rule", "No rule covers the requested service", "ESCALATE", 0, { safety: true }),
];

export const CPT: Record<string, { name: string; region: string; contrast: boolean }> = {
  "72148": { name: "MRI lumbar spine without contrast", region: "lumbar", contrast: false },
  "72158": { name: "MRI lumbar spine without and with contrast", region: "lumbar", contrast: true },
  "70551": { name: "MRI brain without contrast", region: "brain", contrast: false },
  "70552": { name: "MRI brain with contrast", region: "brain", contrast: true },
  "70553": { name: "MRI brain without and with contrast", region: "brain", contrast: true },
  "73721": { name: "MRI lower extremity joint without contrast", region: "knee", contrast: false },
};
export const ICD: Record<string, string> = {
  "M54.16": "Radiculopathy, lumbar region", "M54.50": "Low back pain, unspecified", "G83.4": "Cauda equina syndrome",
  "R56.9": "Unspecified convulsions", "G43.909": "Migraine, unspecified, not intractable", "C71.9": "Malignant neoplasm of brain, unspecified",
  "R51.9": "Headache, unspecified", "M25.561": "Pain in right knee", "M25.562": "Pain in left knee",
};
const FIT: Record<Region, RegExp> = { lumbar: /^(M4[3-8]|M5[14]|G83\.4|S3[2-4])/, brain: /^(R51|R56|G4[0-5]|G35|C71|C79\.3|D3[23]|D43|I6|R42|H53)/ };
const KNOWN_TUMOR = /^(C71|C79\.3)/;
export const DOC_LABEL: Record<DocType, string> = {
  clinical_note: "Clinical note", therapy_record: "Therapy record", neuro_exam: "Neurological exam", prior_imaging: "Prior imaging report",
};
export const DAY = 86_400_000;
export const FIELD_LABEL: Record<string, string> = {
  cpt: "CPT code", icd10: "ICD-10 diagnosis", therapy_days: "Therapy days", member_id: "Member ID", service_date: "Date of service",
  note_text: "Clinical note text", red_flag: "Red flag", implant: "Implant",
};

export const regionOf = (cpt: string): string | null => CPT[cpt]?.region ?? null;

/** Retrieval: rules for the body region and setting, plus the rules that apply to every request. */
export function retrieveRules(req: Pick<PARequest, "cpt" | "setting">, rules: Rule[]): Rule[] {
  const region = regionOf(req.cpt);
  return rules.filter((x) => x.active && x.code !== "R11" &&
    (x.regions === "all" || (req.setting !== "emergency" && region !== null && (x.regions as string[]).includes(region))));
}

export function requiredDocs(req: PARequest): DocType[] {
  const region = regionOf(req.cpt);
  if (region === "lumbar") return ["clinical_note", "therapy_record"];
  if (region === "brain") return KNOWN_TUMOR.test(req.icd10) ? ["clinical_note", "neuro_exam", "prior_imaging"] : ["clinical_note", "neuro_exam"];
  return ["clinical_note"];
}

export const bandOf = (risk: number): "Low" | "Medium" | "High" => (risk >= 60 ? "High" : risk >= 30 ? "Medium" : "Low");
export const BASE_RISK = 5;
export const scoreOf = (points: number) => Math.min(95, BASE_RISK + points);

export interface EvalContext { coverage: Coverage[]; documents: Doc[]; requests: PARequest[]; rules: Rule[]; now?: number }

export function evaluate(req: PARequest, ctx: EvalContext): CheckResult {
  const now = ctx.now ?? Date.now();
  const got = retrieveRules(req, ctx.rules);
  const rule = (code: string) => got.find((x) => x.code === code);
  const out: Triggered[] = [];
  const add = (code: string, t: Partial<Triggered> & Pick<Triggered, "detail" | "short" | "fix">) => {
    const x = rule(code);
    if (!x) return;
    out.push({ key: t.doc ? `${code}:${t.doc}` : code, code, title: x.title, outcome: x.outcome, points: x.risk_points, doc: null, evidence_fields: [], link_request: null, ...t });
  };
  const region = regionOf(req.cpt);
  const emergency = req.setting === "emergency";
  const redFlag = Boolean(req.red_flag) && Boolean(rule("R02"));

  const missing: string[] = [];
  if (!req.member_id.trim()) missing.push("member_id");
  if (!req.cpt.trim()) missing.push("cpt");
  if (!req.icd10.trim()) missing.push("icd10");
  if (!req.service_date) missing.push("service_date");
  if (!req.note_text.trim()) missing.push("note_text");

  const cov = ctx.coverage.filter((c) => c.member_id === req.member_id && c.payer_id === req.payer_id);
  const service = Date.parse(req.service_date);
  const covActive = cov.some((c) => Date.parse(c.start_date) <= service && service <= Date.parse(c.end_date));
  const coverage = {
    active: covActive,
    text: covActive ? "Coverage active on the date of service"
      : cov.length ? `Coverage inactive: ended ${cov[0].end_date.slice(0, 10)}, before the date of service ${req.service_date.slice(0, 10)}`
      : "Coverage inactive: no coverage record found for this member and payer",
  };

  if (emergency) add("R03", { detail: "Do not delay emergency care for paperwork.", short: "this is an emergency department service", fix: "No prior authorization is needed. Proceed with care." });
  if (redFlag) add("R02", { detail: `Red flag in the note: ${req.red_flag}. Therapy requirements are waived.`, short: `${req.red_flag} need clinician review for an expedited request`, fix: "Clinician confirms the expedited request.", evidence_fields: ["red_flag"] });
  if (region && region !== "knee") {
    const egfrLimit = rule("R09")?.threshold ?? 30;
    if (req.implant) add("R09", { detail: `Implant recorded: ${req.implant}. An MRI safety review is needed.`, short: `${req.implant} needs an MRI safety review`, fix: "Clinician completes the MRI safety review.", evidence_fields: ["implant"] });
    else if (req.egfr !== null && req.egfr < egfrLimit && CPT[req.cpt]?.contrast) add("R09", { detail: `eGFR ${req.egfr} is under ${egfrLimit} and the scan uses contrast.`, short: `eGFR ${req.egfr} needs a contrast safety review`, fix: "Clinician completes the contrast safety review." });
  }
  if (!emergency && req.cpt.trim() && !got.some((x) => x.regions !== "all")) {
    add("R12", { detail: `No matching rule: no rule covers CPT ${req.cpt}.`, short: "no matching rule covers this service", fix: "Clinician decides how to proceed with this service.", evidence_fields: ["cpt"] });
  }
  if (!emergency && req.member_id.trim() && !covActive) add("R01", { detail: `${coverage.text}.`, short: "coverage is inactive on the date of service", fix: "Verify coverage with the payer or collect the patient's new insurance." });
  const min = rule("R04")?.threshold ?? 42;
  if (region === "lumbar" && !redFlag && !emergency) {
    if (req.therapy_days === null) add("R04", { detail: `Therapy duration is missing or unclear; at least ${min} days are needed.`, short: "the therapy duration is missing or unclear", fix: "Ask the clinician for the exact number of therapy days.", evidence_fields: ["therapy_days"] });
    else if (req.therapy_days < min) add("R04", { detail: `${req.therapy_days} of ${min} therapy days documented.`, short: `only ${req.therapy_days} of ${min} therapy days are documented`, fix: `Complete and document ${min - req.therapy_days} more days of conservative therapy, or record a clinical reason.`, evidence_fields: ["therapy_days"] });
  }
  const docs = ctx.documents.filter((d) => d.request_id === req.id);
  const checklist = requiredDocs(req).map((type) => {
    const d = docs.find((x) => x.type === type);
    return { type, label: DOC_LABEL[type], present: Boolean(d?.present), waived: type === "therapy_record" && redFlag, date: d?.present ? d.date : null };
  });
  if (!emergency) {
    let docPoints = 0;
    const per = rule("R05")?.risk_points ?? 25;
    for (const c of checklist) {
      if (c.present || c.waived) continue;
      const points = Math.min(per, 50 - docPoints);
      docPoints += points;
      add("R05", { points, doc: c.type, detail: `${c.label} is missing.`, short: `the ${c.label.toLowerCase()} is missing`, fix: `Attach the ${c.label.toLowerCase()}.`, evidence_fields: c.type === "therapy_record" ? ["therapy_days"] : [] });
    }
    const maxAge = rule("R06")?.threshold ?? 60;
    const age = Math.floor((now - Date.parse(req.note_date)) / DAY);
    if (age > maxAge) add("R06", { detail: `The clinical note is ${age} days old; the limit is ${maxAge}.`, short: `the clinical note is ${age} days old`, fix: "Request an updated clinical note." });
    const win = rule("R07")?.threshold ?? 30;
    const created = Date.parse(req.created_at);
    const first = ctx.requests
      .filter((o) => o.id !== req.id && req.corrects_id !== o.id && o.member_id === req.member_id && o.cpt === req.cpt && Date.parse(o.created_at) < created && created - Date.parse(o.created_at) <= win * DAY)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    if (first && req.member_id) add("R07", { detail: `Same member and CPT as ${first.id}, requested in the last ${win} days.`, short: `it duplicates request ${first.id}`, fix: `Open ${first.id} and withdraw this duplicate, or explain why a second scan is needed.`, link_request: first.id });
    if ((region === "lumbar" || region === "brain") && req.icd10.trim() && !FIT[region].test(req.icd10)) {
      add("R08", { detail: `${req.icd10} (${ICD[req.icd10] ?? "diagnosis"}) does not fit a ${region} scan.`, short: `diagnosis ${req.icd10} does not fit a ${region} scan`, fix: "Ask the clinician to correct the diagnosis or the CPT code.", evidence_fields: ["icd10", "cpt"] });
    }
  }

  const has = (o: string) => out.some((t) => t.outcome === o);
  const decision: Decision = has("NOT_REQUIRED") ? "NOT_REQUIRED" : has("ESCALATE") ? "ESCALATE" : has("NEEDS_FIX") || missing.length ? "NEEDS_FIX" : "READY";
  const risk = decision === "NOT_REQUIRED" ? null : scoreOf(out.reduce((s, t) => s + t.points, 0));
  return {
    decision, risk, band: risk === null ? null : bandOf(risk), triggered: out, rule_codes: [...new Set(out.map((t) => t.code))],
    retrieved: got.map((x) => x.code), missing_fields: missing, coverage, checklist,
  };
}

/* ---- Clock (R10) ---- */
export const clockHours = (p: Payer, u: Urgency) => (u === "expedited" ? p.expedited_hours : p.standard_hours);
export const dueAt = (received: string, p: Payer, u: Urgency) => new Date(Date.parse(received) + clockHours(p, u) * 3_600_000).toISOString();
export const clockSource = (p: Payer) => (p.cms_rule_applies ? "CMS-0057-F clock" : "payer's configured clock (commercial plan, CMS-0057-F does not apply)");
export function clockState(due: string, now: number): { state: "overdue" | "soon" | "later"; text: string } {
  const ms = Date.parse(due) - now;
  const h = Math.floor(Math.abs(ms) / 3_600_000), m = Math.floor((Math.abs(ms) % 3_600_000) / 60_000);
  const span = h >= 48 ? `${Math.floor(h / 24)} days ${h % 24} h` : `${h} h ${m} min`;
  return ms < 0 ? { state: "overdue", text: `Overdue by ${span}` } : { state: ms <= DAY ? "soon" : "later", text: `${span} left` };
}

/* ---- States ---- */
const NEXT: Record<Status, Status[]> = {
  DRAFT: ["READY", "NEEDS_FIX", "ESCALATED"], READY: ["SUBMITTED"], NEEDS_FIX: ["DRAFT", "READY"], ESCALATED: ["DRAFT", "READY"],
  SUBMITTED: ["APPROVED", "DENIED"], APPROVED: [], DENIED: ["APPEALED"], APPEALED: [],
};
export const canTransition = (a: Status, b: Status) => NEXT[a].includes(b);

/* ---- Denials (R11) ---- */
export function suggestPath(reason: string): { path: DenialPath; why: string } {
  if (/upheld|after peer-to-peer|final determination/i.test(reason)) return { path: "appeal", why: "The payer upheld its denial after a peer-to-peer call, so the remaining route is a formal appeal." };
  if (/medical necessity/i.test(reason)) return { path: "p2p", why: "The payer disputes medical necessity, which a clinician can address directly with the payer's reviewer." };
  if (/not received|missing|incomplete/i.test(reason)) return { path: "resubmit", why: "The payer says a document was not received. Attaching it and resubmitting addresses the stated reason." };
  return { path: "p2p", why: "The reason is not a missing document, so a clinician-to-clinician call is the safest first step." };
}
export const PATH_LABEL: Record<DenialPath, string> = { resubmit: "Resubmit", p2p: "Peer-to-peer (P2P)", appeal: "Appeal" };

/* ---- Permissions: checked inside every action ---- */
export const PERMISSIONS = {
  create: { label: "Create and edit requests", roles: ["coordinator"] },
  check: { label: "Read notes and run checks", roles: ["coordinator", "clinician", "admin"] },
  draft: { label: "Draft packets and messages", roles: ["coordinator"] },
  submit: { label: "Submit a request (simulated) and record payer replies", roles: ["coordinator"] },
  denial: { label: "Prepare a denial response", roles: ["coordinator", "clinician"] },
  review: { label: "Confirm expedited, complete reviews, override", roles: ["clinician"] },
  approve_appeal: { label: "Approve an appeal", roles: ["clinician"] },
  rules: { label: "Edit payer rules", roles: ["admin"] },
  tests: { label: "Run tests and accept new test cases", roles: ["admin"] },
  full_log: { label: "Read the full audit log", roles: ["admin"] },
} satisfies Record<string, { label: string; roles: Role[] }>;
export type Permission = keyof typeof PERMISSIONS;
export const allowed = (role: Role, p: Permission) => (PERMISSIONS[p].roles as Role[]).includes(role);
