"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { AdvisorOutput, DenialPath, DocType, Engine, EvalCase, PARequest, ReaderOutput, Role, Status } from "./types";
import { CPT, PATH_LABEL, PERMISSIONS, allowed, canTransition, clockHours, dueAt, evaluate, suggestPath, DOC_LABEL, type Permission } from "./rules";
import { advise, draft, draftInput, memoryOf, readNote, type DraftInput, type DraftKind } from "./agents";
import { appendEntry } from "./audit";
import { createDB, fromPayload, isDB, rollDates, toPayload, type DB } from "./db";
import { runEvals, type EvalRun } from "./evals";

const KEY = "scanclear.v1";
const ROLE_NAME: Record<Role, string> = { coordinator: "Coordinator", clinician: "Clinician", admin: "Admin" };
export { ROLE_NAME };
export interface Notice { kind: "ok" | "blocked" | "error"; text: string; need?: Role }
export type Editable = Pick<PARequest, "label" | "member_id" | "patient_alias" | "payer_id" | "cpt" | "icd10" | "service_date" | "setting" | "urgency" | "note_text" | "note_date" | "therapy_days" | "red_flag" | "implant" | "egfr">;

/** Until a visitor picks a role, each page opens in the role that uses it. */
const pageRole = (path: string): Role => (path.startsWith("/app/review") ? "clinician" : path.startsWith("/admin") || path.startsWith("/audit") ? "admin" : "coordinator");

function useStoreValue() {
  const path = usePathname();
  const [db, setDb] = useState<DB | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [storage, setStorage] = useState<"checking" | "supabase" | "browser" | "memory">("checking");
  const ref = useRef<DB | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const persist = useCallback((next: DB) => {
    let local = true;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { local = false; setStorage((s) => (s === "supabase" ? s : "memory")); }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      chain.current = chain.current.then(async () => {
        try {
          const res = await fetch("/api/store", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(toPayload(next)) });
          const body = await res.json();
          setStorage(res.ok && body.storage === "supabase" ? "supabase" : local ? "browser" : "memory");
        } catch { setStorage(local ? "browser" : "memory"); }
      });
    }, 1200);
  }, []);
  const put = useCallback((next: DB, save = true) => { ref.current = next; setDb(next); if (save) persist(next); }, [persist]);
  const update = useCallback((fn: (d: DB) => void) => { if (!ref.current) return; const next = structuredClone(ref.current); fn(next); put(next); }, [put]);

  useEffect(() => {
    let off = false;
    (async () => {
      let found: DB | null = null;
      try { const raw = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (isDB(raw)) found = raw; else if (raw?.deleted) { setDeleted(true); return; } } catch { /* blocked or unreadable storage: continue */ }
      if (!found) try {
        const res = await fetch("/api/store", { signal: AbortSignal.timeout(3000) });
        const body = await res.json(); found = fromPayload(body.data); if (found) setStorage("supabase");
      } catch { /* no database: a fresh browser copy is created below */ }
      if (!off) put(rollDates(found ?? createDB()));
    })();
    fetch("/api/agent").then((r) => r.json()).then((b) => { if (!off) setAiOn(Boolean(b.available)); }).catch(() => {});
    const onStorage = (e: StorageEvent) => { if (e.key !== KEY || !e.newValue) return; try { const x = JSON.parse(e.newValue); if (isDB(x)) put(x, false); } catch { /* ignore */ } };
    window.addEventListener("storage", onStorage);
    return () => { off = true; window.removeEventListener("storage", onStorage); };
  }, [put]);

  const role: Role = db?.role_chosen ? db.role : pageRole(path);

  const api = useMemo(() => {
    const log = (d: DB, action: string, entity: string, entity_id: string, before = "", after = "", actor: string = role) => appendEntry(d.audit_log, { actor_role: actor, action, entity, entity_id, before, after });
    const say = (text: string) => setNotice({ kind: "ok", text });
    const fail = (text: string) => { setNotice({ kind: "error", text }); return false; };
    /** Role check inside every action. A blocked action shows a message and is logged. */
    const can = (p: Permission): boolean => {
      if (allowed(role, p)) return true;
      const need = PERMISSIONS[p].roles[0] as Role;
      update((d) => log(d, `blocked: ${PERMISSIONS[p].label.toLowerCase()}`, "permission", p, role, `needs ${need}`));
      setNotice({ kind: "blocked", need, text: `Blocked. "${PERMISSIONS[p].label}" needs the ${ROLE_NAME[need]} role; you are ${ROLE_NAME[role]}. The attempt was logged.` });
      return false;
    };
    const req = (d: DB, id: string) => d.requests.find((r) => r.id === id);
    const move = (d: DB, r: PARequest, to: Status, why = "") => {
      if (r.status === to) return true;
      if (!canTransition(r.status, to)) return false;
      log(d, `status changed${why ? ` (${why})` : ""}`, "request", r.id, r.status, to);
      r.status = to;
      return true;
    };
    const docNames = (d: DB, id: string) => d.documents.filter((x) => x.request_id === id && x.present).map((x) => DOC_LABEL[x.type]);

    /** Tries the AI model when connected; otherwise, or after two failures, uses the deterministic engine. */
    async function agent<T>(name: "reader" | "advisor" | "drafter", input: unknown, local: () => T): Promise<{ output: T; engine: Engine; events: string[] }> {
      if (!aiOn) return { output: local(), engine: "rules", events: [] };
      try {
        const res = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agent: name, input }), signal: AbortSignal.timeout(35_000) });
        const b = await res.json();
        const events = (b.rejections ?? []).map((x: string) => `AI output rejected: ${x}`);
        if (b.ok) return { output: b.output as T, engine: "ai", events };
        return { output: local(), engine: "rules", events: [...events, `fallback to rules engine: ${b.reason}`] };
      } catch { return { output: local(), engine: "rules", events: ["fallback to rules engine: AI service unreachable"] }; }
    }
    const logRun = (d: DB, who: string, id: string, engine: Engine, events: string[], after: string) => {
      for (const e of events) log(d, e, "agent", id, "", who, "system");
      log(d, `${who} run`, "agent", id, "", `${engine === "ai" ? "AI model" : "Rules engine"}: ${after}`);
    };
    const nextId = (d: DB) => `R${String(d.next_id++).padStart(2, "0")}`;
    const rowId = (d: DB) => `V${d.decisions.length + 1}-${Date.now().toString(36)}`;

    async function readNoteFor(id: string, note: string): Promise<{ output: ReaderOutput; engine: Engine } | null> {
      if (!can("check")) return null;
      const res = await agent<ReaderOutput>("reader", note, () => readNote(note));
      update((d) => {
        d.readings[id] = { output: res.output, engine: res.engine, note }; d.open_id = id;
        logRun(d, "Note Reader", id, res.engine, res.events, `${res.output.evidence.length} quotes, ${res.output.missing_fields.length} missing fields`);
      });
      return res;
    }

    async function check(id: string): Promise<AdvisorOutput | null> {
      if (!can("check")) return null;
      const d0 = ref.current!; const r0 = req(d0, id);
      if (!r0) { fail("Request not found."); return null; }
      const result = evaluate(r0, d0);
      const input = {
        request: { id: r0.id, cpt: r0.cpt, icd10: r0.icd10, therapy_days: r0.therapy_days, red_flag: r0.red_flag, implant: r0.implant, egfr: r0.egfr, setting: r0.setting, urgency: r0.urgency },
        result, note_present: Boolean(r0.note_text), therapy_unclear: CPT[r0.cpt]?.region === "lumbar" && r0.therapy_days === null && !r0.red_flag, memory: memoryOf(d0.decisions, id),
      };
      const res = await agent<AdvisorOutput>("advisor", input, () => advise(input));
      const out = res.output;
      update((d) => {
        const r = req(d, id)!; d.open_id = id;
        d.decisions.push({ id: rowId(d), created_at: new Date().toISOString(), request_id: id, agent: "Advisor", engine: res.engine, output_json: out, rule_codes: result.rule_codes, risk: result.risk, confidence: out.confidence, human_action: null, human_reason: null });
        logRun(d, "Advisor", id, res.engine, res.events, `${result.decision}, ${result.risk === null ? "risk not scored" : `risk ${result.risk}`}${result.rule_codes.length ? `, ${result.rule_codes.join(", ")}` : ""}`);
        if (role !== "coordinator" || !["DRAFT", "NEEDS_FIX", "ESCALATED"].includes(r.status) || result.decision === "NOT_REQUIRED") return;
        const gate = d.eval_run?.below_target ? "test accuracy below target" : out.confidence < 0.7 ? "confidence under 0.70" : "";
        const target: Status = result.decision === "ESCALATE" || gate ? "ESCALATED" : result.decision === "READY" ? "READY" : "NEEDS_FIX";
        const why = gate || result.rule_codes.join(", ") || "no rule triggered";
        if (r.status !== target) { if (!canTransition(r.status, target) || r.status === "ESCALATED") move(d, r, "DRAFT", "re-check"); move(d, r, target, why); }
      });
      return out;
    }

    return {
      say, fail, can,
      dismiss: () => setNotice(null),
      setRole: (next: Role) => { setNotice(null); update((d) => { if (!d.role_chosen || d.role !== next) log(d, "demo role switched", "role", next, role, next); d.role = next; d.role_chosen = true; }); },
      setOpen: (id: string) => update((d) => { d.open_id = id; }),
      setTour: (t: { open: boolean; step: number }) => update((d) => { d.tour = t; }),
      readNoteFor, check,

      saveRequest(id: string | null, f: Editable, active: boolean): string | null {
        if (!can("create")) return null;
        if (f.note_text.length > 3000 || f.member_id.length > 30 || f.patient_alias.length > 40 || f.label.length > 80) { fail("One of the fields is too long."); return null; }
        if (f.therapy_days !== null && !(Number.isInteger(f.therapy_days) && f.therapy_days >= 0 && f.therapy_days <= 3650)) { fail("Therapy days must be a whole number from 0 to 3650."); return null; }
        if (f.egfr !== null && !(f.egfr >= 0 && f.egfr <= 200)) { fail("eGFR must be from 0 to 200."); return null; }
        if (f.icd10 && !/^[A-Z]\d{2}(\.\d{1,4})?$/.test(f.icd10)) { fail("The ICD-10 code should look like M54.16."); return null; }
        if (f.cpt && !/^\d{5}$/.test(f.cpt)) { fail("The CPT code should be five digits."); return null; }
        let out: string | null = id;
        const now = new Date().toISOString();
        update((d) => {
          let r = id ? req(d, id) : undefined;
          if (r) {
            if (!["DRAFT", "NEEDS_FIX", "ESCALATED"].includes(r.status)) { out = null; return; }
            Object.assign(r, f); log(d, "request edited", "request", r.id, r.status, "fields updated"); move(d, r, "DRAFT", "edited");
          } else {
            out = nextId(d);
            r = { id: out, created_at: now, status: "DRAFT", received_at: null, due_at: null, is_synthetic: true, corrects_id: null, user_submitted: false, ...f };
            d.requests.push(r); log(d, "request created", "request", out, "", "DRAFT");
            d.documents.push({ id: `${out}-clinical_note`, created_at: now, request_id: out, type: "clinical_note", present: Boolean(f.note_text.trim()), date: f.note_date });
          }
          if (f.member_id && !d.coverage.some((c) => c.member_id === f.member_id)) d.coverage.push({ id: `C-${f.member_id}`, created_at: now, member_id: f.member_id, payer_id: f.payer_id, start_date: new Date(Date.now() - 300 * 864e5).toISOString(), end_date: new Date(Date.now() + (active ? 300 : -30) * 864e5).toISOString() });
          d.open_id = out!;
        });
        if (!out) fail("This request can no longer be edited. Use \"Copy as new draft\" instead.");
        return out;
      },

      copyAsDraft(id: string): string | null {
        if (!can("create")) return null;
        let out = "";
        update((d) => {
          const o = req(d, id)!; out = nextId(d);
          d.requests.push({ ...structuredClone(o), id: out, created_at: new Date().toISOString(), label: `Corrected copy of ${id}`, status: "DRAFT", urgency: "standard", received_at: null, due_at: null, corrects_id: id, user_submitted: false });
          for (const x of d.documents.filter((y) => y.request_id === id)) d.documents.push({ ...x, id: `${out}-${x.type}`, request_id: out });
          log(d, "corrected copy created", "request", out, id, "DRAFT"); d.open_id = out;
        });
        say(`${out} was created from ${id} as a new draft.`);
        return out;
      },

      async receiveDocs(id: string, types: DocType[]) {
        if (!can("create")) return;
        const now = new Date().toISOString();
        update((d) => {
          const r = req(d, id)!;
          for (const type of types) {
            const x = d.documents.find((y) => y.request_id === id && y.type === type);
            if (x) { x.present = true; x.date = now; } else d.documents.push({ id: `${id}-${type}`, created_at: now, request_id: id, type, present: true, date: now });
            log(d, "document received", "document", `${id} ${DOC_LABEL[type]}`, "missing", "present");
          }
          move(d, r, "DRAFT", "document received");
        });
        await check(id);
        say("Saved. The request was checked again with the new documents.");
      },

      review(id: string, action: "confirm" | "override" | "return", reason: string): boolean {
        if (!can("review")) return false;
        const text = reason.trim();
        if (action !== "confirm" && text.length < 5) return fail("Write a reason of at least 5 characters. It is stored with the decision.");
        if (text.length > 500) return fail("Keep the reason under 500 characters.");
        update((d) => {
          const r = req(d, id)!; if (r.status !== "ESCALATED") return;
          const result = evaluate(r, d);
          const expedite = action === "confirm" && result.rule_codes.includes("R02");
          const payer = d.payers.find((p) => p.id === r.payer_id)!;
          const label = action === "confirm" ? (expedite ? "confirmed expedited" : "review completed") : action === "override" ? "override" : "returned to coordinator";
          const last = d.decisions.findLast((x) => x.request_id === id);
          if (last) { last.human_action = label; last.human_reason = text || null; }
          log(d, `clinician ${label}`, "request", id, `${result.decision}, ${clockHours(payer, r.urgency)} hour clock`, action === "return" ? "sent back with a reason" : `${expedite ? `expedited, ${payer.expedited_hours} hour clock` : `approved to proceed, ${clockHours(payer, r.urgency)} hour clock`}${text ? ", reason recorded" : ""}`);
          if (expedite) r.urgency = "expedited";
          move(d, r, action === "return" ? "DRAFT" : "READY", label);
          if (action === "override") {
            d.eval_cases.push({ id: `O-${id}-${d.eval_cases.length}`, created_at: new Date().toISOString(), request_id: id, expected_decision: "READY", expected_risk: result.risk, expected_rules: result.rule_codes, actual: null, passed: null, run_at: null, source: "override", accepted: false });
            log(d, "test case suggested from override", "eval_case", id, "", "waiting for admin");
          }
        });
        say(action === "confirm" ? `${id} is confirmed and ready to submit.` : action === "override" ? `${id} was overridden with your reason and is ready to submit.` : `${id} went back to the coordinator.`);
        return true;
      },

      async makePacket(id: string): Promise<boolean> {
        if (!can("draft")) return false;
        if (req(ref.current!, id)?.status === "DRAFT") await check(id);
        const d0 = ref.current!, r = req(d0, id)!;
        if (r.status !== "READY") return fail(r.status === "DRAFT" ? `${id} needs no prior authorization, so there is no packet to draft.` : `${id} is ${r.status.replace("_", " ").toLowerCase()}. A packet can be drafted only when a request is ready.`);
        const payer = d0.payers.find((p) => p.id === r.payer_id)!, docs = docNames(d0, id);
        const mk = (k: DraftKind) => draftInput(k, r, payer, docs);
        const input = mk("letter");
        const res = await agent<string | { text: string }>("drafter", input, () => draft(input));
        const letter = typeof res.output === "string" ? res.output : res.output.text;
        update((d) => {
          d.packets[id] = { letter, payer_message: draft(mk("payer_message")), patient_en: draft(mk("patient_en")), patient_es: draft(mk("patient_es")), engine: res.engine }; d.open_id = id;
          logRun(d, "Drafter", id, res.engine, res.events, "packet drafted");
        });
        return true;
      },
      editPacket: (id: string, field: "letter" | "payer_message" | "patient_en" | "patient_es", value: string) => update((d) => { if (d.packets[id]) d.packets[id][field] = value.slice(0, 4000); }),
      submit(id: string): boolean {
        if (!can("submit")) return false;
        const d0 = ref.current!, r0 = req(d0, id)!;
        if (r0.status !== "READY" || !d0.packets[id]) return fail("Draft the packet for a ready request first.");
        const human = d0.decisions.some((x) => x.request_id === id && (x.human_action === "override" || x.human_action?.startsWith("confirmed") || x.human_action === "review completed"));
        const now = evaluate(r0, d0);
        if (now.decision !== "READY" && !human) return fail(`The rules changed since the last check: ${id} is now ${now.decision.replace("_", " ").toLowerCase()} (${now.rule_codes.join(", ")}). Use "Copy as new draft" in intake to correct it.`);
        if (r0.urgency === "expedited" && !human) return fail("An expedited request needs clinician confirmation first.");
        update((d) => {
          const r = req(d, id)!, p = d.payers.find((x) => x.id === r.payer_id)!;
          r.received_at = new Date().toISOString(); r.due_at = dueAt(r.received_at, p, r.urgency); r.user_submitted = true;
          log(d, "coordinator approved submission (simulated)", "request", id, "", `${clockHours(p, r.urgency)} hour clock started`);
          move(d, r, "SUBMITTED", "simulated");
        });
        say(`${id} was submitted (simulated). No real payer was contacted.`);
        return true;
      },
      payerReply(id: string, to: "APPROVED" | "DENIED", reason = "") {
        if (!can("submit")) return false;
        if (to === "DENIED" && reason.trim().length < 5) return fail("Enter the payer's specific reason.");
        update((d) => {
          const r = req(d, id)!; if (!move(d, r, to, "payer reply recorded")) return;
          if (to === "DENIED") {
            const did = `D${String(d.denials.length + 1).padStart(2, "0")}`;
            d.denials.push({ id: did, created_at: new Date().toISOString(), request_id: id, reason: reason.trim().slice(0, 300), letter_deadline: null, suggested_path: null, path_reason: null, draft: null, handled: null });
            log(d, "denial recorded (R11)", "denial", did, "", "reason recorded, deadline not on file");
          }
        });
        say(to === "APPROVED" ? `${id} is recorded as approved.` : `${id} is recorded as denied. Open Denials to respond.`);
        return true;
      },
      escalateOverdue(id: string): string | null {
        if (!can("submit")) return null;
        const d0 = ref.current!, r = req(d0, id)!, p = d0.payers.find((x) => x.id === r.payer_id)!;
        update((d) => log(d, "overdue request escalated (R10)", "request", id, "", "payer message drafted, clinician notified in demo"));
        return draft(draftInput("overdue", r, p, [], { hours: clockHours(p, r.urgency) }));
      },

      async suggestDenial(id: string) {
        if (!can("denial")) return;
        const d0 = ref.current!, x = d0.denials.find((y) => y.id === id)!, r = req(d0, x.request_id)!;
        const s = suggestPath(x.reason);
        const input: DraftInput = draftInput(s.path, r, d0.payers.find((p) => p.id === r.payer_id)!, docNames(d0, r.id), { denial_reason: x.reason, deadline: x.letter_deadline });
        const res = await agent<string | { text: string }>("drafter", input, () => draft(input));
        update((d) => {
          const y = d.denials.find((z) => z.id === id)!; y.suggested_path = s.path; y.path_reason = s.why; y.draft = typeof res.output === "string" ? res.output : res.output.text;
          logRun(d, "Drafter", id, res.engine, res.events, `suggested ${PATH_LABEL[s.path]}`);
        });
      },
      editDenial: (id: string, patch: { draft?: string; letter_deadline?: string | null }) => update((d) => {
        const y = d.denials.find((z) => z.id === id)!;
        if (patch.letter_deadline !== undefined) log(d, "letter deadline entered", "denial", id, y.letter_deadline?.slice(0, 10) ?? "none", patch.letter_deadline?.slice(0, 10) ?? "none");
        Object.assign(y, patch);
      }),
      finishDenial(id: string, path: DenialPath): string | null {
        if (!can(path === "appeal" ? "approve_appeal" : "denial")) return null;
        const x = ref.current!.denials.find((y) => y.id === id)!;
        if (path === "resubmit") {
          if (!can("create")) return null;
          const copy = this.copyAsDraft(x.request_id);
          if (copy) update((d) => { d.denials.find((y) => y.id === id)!.handled = `Corrected draft ${copy} created`; });
          return copy;
        }
        update((d) => {
          const y = d.denials.find((z) => z.id === id)!, r = req(d, y.request_id)!;
          if (path === "appeal") { log(d, "clinician approved appeal", "denial", id, "", "sent (simulated)"); move(d, r, "APPEALED", "appeal, simulated"); y.handled = "Appeal approved and sent (simulated)"; }
          else { log(d, "peer-to-peer requested", "denial", id, "", "simulated"); y.handled = "Peer-to-peer call requested (simulated)"; }
        });
        say(path === "appeal" ? "Appeal approved and marked as sent (simulated)." : "Peer-to-peer request recorded (simulated).");
        return null;
      },

      saveRule(code: string, threshold: number | null, active: boolean): boolean {
        if (!can("rules")) return false;
        const old = ref.current!.rules.find((x) => x.code === code)!;
        if (old.threshold !== null && !(threshold !== null && Number.isInteger(threshold) && threshold >= 0 && threshold <= 365)) return fail("Enter a whole number from 0 to 365.");
        if (!active && old.safety) return fail(`${code} is a safety rule and cannot be turned off.`);
        if (old.threshold === threshold && old.active === active) { say("Nothing changed."); return true; }
        update((d) => {
          const x = d.rules.find((y) => y.code === code)!; const fmt = (r: typeof x) => `${r.threshold !== null ? `threshold ${r.threshold}` : "no threshold"}, ${r.active ? "active" : "off"}, v${r.version}`;
          const before = fmt(x); x.threshold = threshold; x.active = active; x.version++;
          log(d, "rule changed", "rule", code, before, fmt(x));
        });
        say(`${code} saved. The change is in the audit log.`);
        return true;
      },
      async runTests(): Promise<EvalRun | null> {
        if (!can("tests")) return null;
        const d0 = ref.current!;
        const extra = d0.eval_cases.filter((c) => c.source === "override" && c.accepted).flatMap((c) => { const r = req(d0, c.request_id); return r ? [{ c, req: r, ctx: { ...d0 } }] : []; });
        const run = await runEvals({ extra, ai: aiOn ? async (note) => { const x = await agent<ReaderOutput | null>("reader", note, () => null); return x.output; } : undefined });
        update((d) => {
          d.eval_run = run;
          for (const res of [...run.results, ...run.extra]) for (const c of d.eval_cases) if (c.request_id === res.id && (c.source === "seed") === run.results.includes(res)) { c.actual = res.actual; c.passed = res.passed; c.run_at = run.run_at; }
          log(d, "tests run", "eval", "S01-S14", "", `${run.passed} of ${run.total} passed, escalations ${run.escalate_passed} of ${run.escalate_total}`);
        });
        return run;
      },
      acceptCase(c: EvalCase) { if (!can("tests")) return; update((d) => { d.eval_cases.find((x) => x.id === c.id)!.accepted = true; log(d, "test case accepted", "eval_case", c.id, "suggested", "accepted"); }); say("Test case accepted. It runs with the next test run and is scored separately."); },

      async reset() {
        const keep = ref.current; if (timer.current) clearTimeout(timer.current);
        await chain.current; try { await fetch("/api/store", { method: "DELETE" }); } catch { /* browser copy still resets */ }
        const fresh = createDB(); if (keep) { fresh.role = keep.role; fresh.role_chosen = keep.role_chosen; }
        setDeleted(false); put(fresh); say("Demo data was reset to the original samples.");
      },
      async erase() {
        if (timer.current) clearTimeout(timer.current); await chain.current;
        let ok = true; try { ok = (await fetch("/api/store", { method: "DELETE" })).ok; } catch { ok = false; }
        try { localStorage.setItem(KEY, JSON.stringify({ deleted: true })); } catch { /* nothing stored */ }
        ref.current = null; setDb(null); setDeleted(true);
        setNotice(ok ? { kind: "ok", text: "Your demo data was deleted from this browser and the demo database." } : { kind: "error", text: "Deleted from this browser. The database copy could not be reached; it expires 30 days after its last use." });
      },
    };
  }, [role, aiOn, update, put]);

  return { db, deleted, role, aiOn, storage, notice, ...api };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) { return <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>; }
export function useStore() { const s = useContext(Ctx); if (!s) throw new Error("StoreProvider missing"); return s; }
