import type { AdvisorOutput, CheckResult, DecisionRow, Evidence, PARequest, Payer, ReaderOutput } from "./types";
import { CPT, ICD, FIELD_LABEL, regionOf } from "./rules";

/** Deterministic engine: the same three jobs and output shapes as the AI agents, without a model. */
export const RED_FLAGS = ["cauda equina signs", "new neurological deficit", "first seizure", "suspected new tumor"];
export const IMPLANTS = ["pacemaker", "cochlear implant", "neurostimulator", "aneurysm clip", "implanted defibrillator"];
export const NEEDS_CLINICIAN = "[needs clinician input]";

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12 };
const N = `(\\d{1,3}|${Object.keys(NUM).join("|")})`;
const UNIT = "(days?|weeks?|months?|d[ií]as?|semanas?|mes(?:es)?)";
const PT = "(?:physical therapy|physiotherapy|conservative therapy|conservative care|fisioterapia|terapia f[ií]sica|terapia conservadora)";
const unitDays = (u: string) => (/^(w|s)/i.test(u) ? 7 : /^m/i.test(u) ? 30 : 1);

function clauseBefore(text: string, i: number) {
  const head = text.slice(0, i);
  const cut = Math.max(...[".", ";", ":", "\n"].map((c) => head.lastIndexOf(c)), head.search(/ (?:but|pero) (?!.* (?:but|pero) )/i));
  return head.slice(cut + 1);
}
const negated = (text: string, i: number) => /\b(no|not|without|denies|denied|negative for|sin|niega|never|ruled out|rule out)\b/i.test(clauseBefore(text, i));

function find(text: string, re: RegExp, allowNegated = false): string | null {
  for (const m of text.matchAll(new RegExp(re.source, "gi"))) if (allowNegated || !negated(text, m.index)) return m[0];
  return null;
}

function readTherapy(note: string): { days: number | null; quote: string | null } {
  const zero = find(note, /no (?:prior |previous )?(?:physical|conservative) therapy(?: was)?(?: \w+)?|(?:physical|conservative) therapy (?:has |was )?not (?:been )?(?:started|attempted|tried)|sin fisioterapia/, true);
  const hits: { days: number; quote: string }[] = [];
  const patterns = [new RegExp(`${N}[- ]${UNIT}(?: course)?(?: of| de)? (?:supervised |formal )?${PT}`, "gi"), new RegExp(`${PT}(?: for| over| lasting| por| durante| de)? (?:the (?:last|past) )?${N} ${UNIT}`, "gi")];
  for (const p of patterns) for (const m of note.matchAll(p)) {
    if (/\b(will|plan(?:s|ned)?|recommend(?:s|ed)?|scheduled|referred|prescribed|should|iniciar[aá]?|recomienda)\b/i.test(clauseBefore(note, m.index)) || negated(note, m.index)) continue;
    hits.push({ days: (NUM[m[1].toLowerCase()] ?? Number(m[1])) * unitDays(m[2]), quote: m[0] });
  }
  const values = new Set(hits.map((h) => h.days));
  if (values.size === 1) return hits[0];
  if (values.size > 1) return { days: null, quote: null }; // conflicting durations: treat as missing, never guess
  return zero ? { days: 0, quote: zero } : { days: null, quote: null };
}

const DX: [string, RegExp][] = [
  ["G83.4", /cauda equina syndrome|cauda equina|s[ií]ndrome de cauda equina/],
  ["C71.9", /known (?:glioma|brain tumou?r|glioblastoma)|glioma|tumor cerebral conocido/],
  ["R56.9", /first(?:-ever)? seizure|new-onset seizure|seizure|convulsi[oó]n/],
  ["G43.909", /migraine(?: without aura)?|migra[ñn]a/],
  ["M25.561", /right knee pain/], ["M25.562", /left knee pain/],
  ["M54.16", /low back pain radiating to the (?:left|right) leg|lumbar radiculopathy|sciatica|dolor lumbar irradiado a la pierna (?:derecha|izquierda)|radiculopat[ií]a lumbar|ci[aá]tica/],
  ["R51.9", /(?:severe )?headache|cefalea|dolor de cabeza/],
  ["M54.50", /low(?:er)? back pain|dolor lumbar/],
];
const FLAG: [string, RegExp][] = [
  ["cauda equina signs", /cauda equina|saddle (?:numbness|anesthesia)|urinary retention|bowel or bladder incontinence|anestesia en silla de montar|retenci[oó]n urinaria/],
  ["first seizure", /first(?:-ever)? seizure|new-onset seizure|primera (?:convulsi[oó]n|crisis)/],
  ["new neurological deficit", /new (?:left |right )?(?:leg |arm |facial |foot )?(?:weakness|foot drop|paralysis|numbness|neurological deficit)|progressive weakness|nueva debilidad|d[eé]ficit neurol[oó]gico nuevo/],
  ["suspected new tumor", /suspected (?:new )?(?:brain )?(?:tumou?r|mass)|suspicious for (?:a )?(?:new )?(?:tumou?r|mass)|sospecha de tumor/],
];
const IMPLANT: [string, RegExp][] = [
  ["pacemaker", /pacemaker|marcapasos/], ["cochlear implant", /cochlear implant|implante coclear/], ["neurostimulator", /neurostimulator|spinal cord stimulator|neuroestimulador/],
  ["aneurysm clip", /aneurysm clip/], ["implanted defibrillator", /(?:implanted|implantable) (?:cardioverter[- ])?defibrillator/],
];

/** Agent A, deterministic version. */
export function readNote(note: string): ReaderOutput {
  const evidence: Evidence[] = [];
  const cite = (field: string, quote: string | null) => { if (quote) evidence.push({ field, quote }); };

  let cpt: string | null = null;
  const code = note.match(/\b7\d{4}\b/)?.[0];
  if (code) { cpt = code; cite("cpt", code); }
  else {
    const scan = note.match(/(?:(lumbar|brain|knee)(?: spine)? MRI|MRI (?:of the )?(lumbar|brain|knee)(?: spine)?|resonancia magn[eé]tica (lumbar|cerebral))(?: (with and without|without and with|without|with|con y sin|sin|con) (?:contrast|contraste))?/i);
    if (scan) {
      const region = (scan[1] ?? scan[2] ?? scan[3]).toLowerCase().replace("cerebral", "brain");
      const c = scan[4]?.toLowerCase();
      const none = c === "without" || c === "sin", only = c === "with" || c === "con";
      cpt = !c ? null : region === "lumbar" ? (none ? "72148" : only ? null : "72158") : region === "brain" ? (none ? "70551" : only ? "70552" : "70553") : none ? "73721" : null;
      if (cpt) cite("cpt", scan[0]);
    }
  }

  let icd10: string | null = null;
  const dxCode = note.match(/\b[A-TV-Z]\d{2}\.\d{1,4}\b/)?.[0];
  if (dxCode) { icd10 = dxCode; cite("icd10", dxCode); }
  else {
    const stated = note.match(/(?:Assessment|Diagnosis|Impression|Diagn[oó]stico|Evaluaci[oó]n):\s*([^.]+)/i)?.[1];
    for (const scope of stated ? [stated, note] : [note]) {
      for (const [id, re] of DX) { const q = find(scope, re); if (q) { icd10 = id; cite("icd10", q); break; } }
      if (icd10) break;
    }
  }
  const pick = (list: [string, RegExp][], field: string) => {
    for (const [v, re] of list) { const q = find(note, re); if (q) { cite(field, q); return v; } }
    return null;
  };
  const therapy = readTherapy(note);
  cite("therapy_days", therapy.quote);
  const red_flag = pick(FLAG, "red_flag");
  const implant = pick(IMPLANT, "implant");
  const language = (note.match(/\b(el|la|los|las|de|con|por|sin|se|para|una?)\b/gi)?.length ?? 0) > (note.match(/\b(the|of|with|and|for|no|is|to|a|in)\b/gi)?.length ?? 0) ? "es" : "en";
  const missing_fields: string[] = [];
  if (!cpt) missing_fields.push("cpt");
  if (!icd10) missing_fields.push("icd10");
  if (regionOf(cpt ?? "") === "lumbar" && !red_flag && therapy.days === null) missing_fields.push("therapy_days");
  return { cpt, icd10, therapy_days: therapy.days, red_flag, implant, language, missing_fields, evidence };
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface AdvisorInput { request: Pick<PARequest, "id" | "cpt" | "icd10" | "therapy_days" | "red_flag" | "implant" | "egfr" | "setting" | "urgency">; result: CheckResult; note_present: boolean; therapy_unclear: boolean; memory: { decision: string; rule_codes: string[]; risk: number | null }[] }

/** Agent B, deterministic version. */
export function advise({ result, therapy_unclear }: AdvisorInput): AdvisorOutput {
  const t = result.triggered;
  const main = result.decision === "NOT_REQUIRED" ? t.filter((x) => x.outcome === "NOT_REQUIRED") : result.decision === "ESCALATE" ? t.filter((x) => x.outcome === "ESCALATE") : t;
  const parts = main.map((x) => x.short);
  if (result.missing_fields.length) parts.push(`missing: ${result.missing_fields.map((f) => FIELD_LABEL[f] ?? f).join(", ")}`);
  let reason = parts.length ? cap(parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]) : "Coverage is active, documents are present and no payer rule is triggered";
  if (words(reason).length > 30) reason = words(reason).slice(0, 30).join(" ");
  const confidence = Math.max(0, Math.round((0.97 - 0.02 * result.rule_codes.length - (therapy_unclear ? 0.3 : 0) - 0.15 * result.missing_fields.length) * 100) / 100);
  const next_step = main[0]?.fix ?? (result.missing_fields.length ? `Enter the ${FIELD_LABEL[result.missing_fields[0]] ?? result.missing_fields[0]}.` : "Draft the payer packet and submit it.");
  return { decision: result.decision, reason: `${reason}.`, rule_codes: result.rule_codes, confidence, next_step };
}

export type DraftKind = "letter" | "payer_message" | "patient_en" | "patient_es" | "resubmit" | "p2p" | "appeal" | "overdue";
/** Agent C reads approved fields only: never the raw note, only quotes the checker verified. */
export interface DraftInput {
  kind: DraftKind; request_id: string; patient_alias: string; member_id: string; payer: string; cpt: string; cpt_name: string; icd10: string; icd_name: string;
  service_date: string; therapy_days: number | null; red_flag: string | null; urgency: string; quotes: Evidence[]; documents: string[];
  denial_reason?: string; deadline?: string | null; hours?: number;
}
export function draftInput(kind: DraftKind, r: PARequest, payer: Payer, documents: string[], extra: Partial<DraftInput> = {}): DraftInput {
  return {
    kind, request_id: r.id, patient_alias: r.patient_alias, member_id: r.member_id, payer: payer.name, cpt: r.cpt, cpt_name: CPT[r.cpt]?.name ?? NEEDS_CLINICIAN, icd10: r.icd10,
    icd_name: ICD[r.icd10] ?? NEEDS_CLINICIAN, service_date: r.service_date.slice(0, 10), therapy_days: r.therapy_days, red_flag: r.red_flag, urgency: r.urgency,
    quotes: readNote(r.note_text).evidence, documents, ...extra,
  };
}
/** Agent C, deterministic version. */
export function draft(i: DraftInput): string {
  const head = `Re: ${i.patient_alias}, member ID ${i.member_id}\nRequest ${i.request_id}: CPT ${i.cpt} (${i.cpt_name})\nDiagnosis: ${i.icd10} (${i.icd_name})\nDate of service: ${i.service_date}`;
  const q = (f: string) => i.quotes.find((e) => e.field === f)?.quote;
  const therapy = i.therapy_days ? `Conservative therapy: ${i.therapy_days} days, documented as "${q("therapy_days") ?? NEEDS_CLINICIAN}".` : i.red_flag || !i.cpt.startsWith("72") ? "" : `Conservative therapy: ${NEEDS_CLINICIAN}.`;
  const facts = [q("icd10") ? `The clinical note documents "${q("icd10")}".` : `Clinical finding: ${NEEDS_CLINICIAN}.`, therapy, i.red_flag ? `Red flag: ${i.red_flag}${q("red_flag") ? ` ("${q("red_flag")}")` : ""}.` : ""].filter(Boolean).join("\n");
  const docs = i.documents.length ? `Attached: ${i.documents.join(", ").toLowerCase()}.` : `Attached documents: ${NEEDS_CLINICIAN}.`;
  switch (i.kind) {
    case "letter": return `To: ${i.payer}, Utilization Management\n${head}\n\nWe request ${i.urgency} prior authorization for the service above.\n\n${facts}\n${docs}\n\nThe note states the order as "${q("cpt") ?? NEEDS_CLINICIAN}". Please send your decision, or the specific reason if it is not approved, to the clinic.\n\nOrdering clinician: ${NEEDS_CLINICIAN}`;
    case "payer_message": return `Hello ${i.payer} team, we have prepared an ${i.urgency === "expedited" ? "expedited" : "ordinary (standard)"} prior authorization request ${i.request_id} for member ${i.member_id}, CPT ${i.cpt}, diagnosis ${i.icd10}. ${docs} Please confirm receipt and tell us if anything is missing.`.replace("an ordinary (standard)", "a standard");
    case "patient_en": return `Hello, your clinic has prepared the insurance approval request for your ${i.cpt_name}. ${i.payer} will review it. You do not need to do anything now. We will contact you when they reply. If your symptoms get worse, call the clinic. In an emergency, call 911.`;
    case "patient_es": return `Hola, su clínica preparó la solicitud de autorización del seguro para su ${i.cpt.startsWith("72") ? "resonancia magnética lumbar" : i.cpt.startsWith("70") ? "resonancia magnética cerebral" : "resonancia magnética"}. ${i.payer} la revisará. No necesita hacer nada por ahora. Le avisaremos cuando respondan. Si sus síntomas empeoran, llame a la clínica. En una emergencia, llame al 911.`;
    case "resubmit": return `To: ${i.payer}, Prior Authorization\n${head}\n\nYour denial states: "${i.denial_reason}"\n\nWe are resubmitting this request with the missing item attached.\n${therapy || facts}\nAttachment to confirm before sending: ${NEEDS_CLINICIAN}\n\nPlease confirm receipt and review the completed request.`;
    case "p2p": return `Peer-to-peer request to ${i.payer}\n${head}\n\nYour denial states: "${i.denial_reason}"\n\nPoints for the call:\n${facts}\nWhy imaging changes the care plan: ${NEEDS_CLINICIAN}\n\nPlease offer a time for our clinician to speak with your reviewer. Clinician and phone number: ${NEEDS_CLINICIAN}`;
    case "appeal": return `To: ${i.payer}, Appeals\n${head}\n\nWe appeal the denial of this request. Your letter states: "${i.denial_reason}"\n\n${facts}\n${docs}\n\nClinical rationale from the ordering clinician: ${NEEDS_CLINICIAN}\n\nAppeal deadline printed in your letter: ${i.deadline?.slice(0, 10) ?? NEEDS_CLINICIAN}. Please send a written decision with the specific reason.\n\nSigned: ${NEEDS_CLINICIAN}`;
    case "overdue": return `Hello ${i.payer} team, request ${i.request_id} for member ${i.member_id}, CPT ${i.cpt}, has passed its ${i.urgency} decision clock of ${i.hours} hours. Please send the decision, or the specific reason for any denial, today. We have escalated this request to the clinician.`;
  }
}
export const wordCount = (s: string) => words(s).length;

export const memoryOf = (decisions: DecisionRow[], id: string) =>
  decisions.filter((d) => d.request_id === id && d.agent === "Advisor").slice(-3).map((d) => ({ decision: (d.output_json as AdvisorOutput).decision, rule_codes: d.rule_codes, risk: d.risk }));
