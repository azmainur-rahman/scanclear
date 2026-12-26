export type Role = "coordinator" | "clinician" | "admin";
export type Status = "DRAFT" | "READY" | "NEEDS_FIX" | "ESCALATED" | "SUBMITTED" | "APPROVED" | "DENIED" | "APPEALED";
export type Decision = "READY" | "NEEDS_FIX" | "ESCALATE" | "NOT_REQUIRED";
export type DocType = "clinical_note" | "therapy_record" | "neuro_exam" | "prior_imaging";
export type Engine = "ai" | "rules";
export type Urgency = "standard" | "expedited";

export interface PARequest {
  id: string; created_at: string; label: string; member_id: string; patient_alias: string; payer_id: string;
  cpt: string; icd10: string; service_date: string; setting: "outpatient" | "emergency"; urgency: Urgency;
  note_text: string; note_date: string; therapy_days: number | null; red_flag: string | null; implant: string | null;
  egfr: number | null; status: Status; received_at: string | null; due_at: string | null; is_synthetic: boolean;
  /** Set when this draft corrects an earlier request, so R07 does not flag it as a duplicate. */
  corrects_id: string | null;
  /** Dates of visitor-submitted requests stay put when seed dates are rolled forward. */
  user_submitted: boolean;
}
export interface Payer { id: string; created_at: string; name: string; type: string; standard_hours: number; expedited_hours: number; cms_rule_applies: boolean }
export interface Coverage { id: string; created_at: string; member_id: string; payer_id: string; start_date: string; end_date: string }
export interface Doc { id: string; created_at: string; request_id: string; type: DocType; present: boolean; date: string | null }
export type Region = "lumbar" | "brain";
export interface Rule {
  id: string; created_at: string; code: string; title: string; condition: string; outcome: string; risk_points: number;
  threshold: number | null; unit: string | null; version: number; source: string; active: boolean;
  regions: Region[] | "all"; safety: boolean;
}
export interface DecisionRow {
  id: string; created_at: string; request_id: string; agent: string; engine: Engine; output_json: unknown;
  rule_codes: string[]; risk: number | null; confidence: number | null; human_action: string | null; human_reason: string | null;
}
export type DenialPath = "resubmit" | "p2p" | "appeal";
export interface Denial {
  id: string; created_at: string; request_id: string; reason: string; letter_deadline: string | null;
  suggested_path: DenialPath | null; path_reason: string | null; draft: string | null; handled: string | null;
}
export interface AuditEntry {
  id: string; created_at: string; seq: number; actor_role: string; action: string; entity: string; entity_id: string;
  before: string; after: string; time: string; prev_hash: string; hash: string;
}
export interface EvalCase {
  id: string; created_at: string; request_id: string; expected_decision: Decision; expected_risk: number | null;
  expected_rules: string[]; actual: string | null; passed: boolean | null; run_at: string | null;
  source: "seed" | "override"; accepted: boolean;
}
export interface Evidence { field: string; quote: string }
export interface ReaderOutput {
  cpt: string | null; icd10: string | null; therapy_days: number | null; red_flag: string | null; implant: string | null;
  language: "en" | "es"; missing_fields: string[]; evidence: Evidence[];
}
export interface AdvisorOutput { decision: Decision; reason: string; rule_codes: string[]; confidence: number; next_step: string }
export interface Triggered {
  key: string; code: string; title: string; outcome: string; points: number; detail: string; short: string; fix: string;
  doc: DocType | null; evidence_fields: string[]; link_request: string | null;
}
export interface CheckResult {
  decision: Decision; risk: number | null; band: "Low" | "Medium" | "High" | null; triggered: Triggered[]; rule_codes: string[];
  retrieved: string[]; missing_fields: string[]; coverage: { active: boolean; text: string };
  checklist: { type: DocType; label: string; present: boolean; waived: boolean; date: string | null }[];
}
