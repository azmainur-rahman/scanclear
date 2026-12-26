"use client";
import { useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, CircleMinus } from "lucide-react";
import { DECISION_LABEL, EngineBadge, Limits, NoteView, Page, RequestPicker, RiskBar, StatusBadge, WithData, fmtDate, useSelected } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useStore } from "@/lib/store";
import { CPT, FIELD_LABEL, ICD, POLICY_LABEL, bandOf, clockHours, clockSource, dueAt, evaluate, scoreOf } from "@/lib/rules";
import { readNote } from "@/lib/agents";
import type { DB } from "@/lib/db";
import type { AdvisorOutput, CheckResult, DecisionRow, DocType, Evidence, PARequest } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CheckView() {
  return <Page title="Check request" intro="See what the payer would question, and what to fix first, before anything is sent."><WithData>{(db) => <Body db={db} />}</WithData></Page>;
}
export const evidenceFor = (db: DB, r: PARequest): Evidence[] => { const x = db.readings[r.id]; return x?.note === r.note_text ? x.output.evidence : readNote(r.note_text).evidence; };
function Body({ db }: { db: DB }) {
  const s = useStore(); const [id, setId] = useSelected(db, db.requests);
  const [hot, setHot] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const r = db.requests.find((x) => x.id === id);
  if (!r) return <p>No requests yet. Create one in intake.</p>;
  const rows = db.decisions.filter((d) => d.request_id === id && d.agent === "Advisor"), last = rows.at(-1), before = rows.at(-2);
  const live = evaluate(r, db);
  const stale = Boolean(last) && (last!.risk !== live.risk || last!.rule_codes.join() !== live.rule_codes.join());
  const evidence = evidenceFor(db, r), payer = db.payers.find((p) => p.id === r.payer_id)!;
  async function run() { setBusy(true); await s.check(id); setBusy(false); }
  return <><div className="mb-6 flex flex-wrap items-end gap-3"><RequestPicker requests={db.requests} value={id} onChange={(x) => { setId(x); setHot([]); }} /><Button onClick={() => void run()} disabled={busy}>{busy ? "Checking..." : "Check request"}</Button></div>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="panel p-5 sm:p-6 lg:sticky lg:top-6" aria-labelledby="n"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 id="n">Clinical note</h2><StatusBadge status={r.status} /></div>
        <NoteView note={r.note_text} evidence={evidence} hot={hot} lang={/\bresonancia\b/i.test(r.note_text) ? "es" : undefined} />
        <dl className="mt-5 grid gap-x-6 gap-y-3 border-t pt-4 text-[0.9375rem] sm:grid-cols-2">{([["Member ID", r.member_id], ["Payer", `${payer.name} (${payer.type})`], ["CPT", `${r.cpt} ${CPT[r.cpt]?.name ?? "not set"}`], ["ICD-10", `${r.icd10} ${ICD[r.icd10] ?? ""}`], ["Date of service", fmtDate(r.service_date)], ["Note date", fmtDate(r.note_date)], ["Conservative therapy", r.therapy_days === null ? "Not stated" : `${r.therapy_days} days`], ["Urgency", r.urgency === "expedited" ? "Expedited" : "Standard"]]).map(([a, b]) => <div key={a}><dt className="text-muted-foreground">{a}</dt><dd className="num font-medium">{b}</dd></div>)}</dl></section>
      <div aria-live="polite">{!last ? <section className="panel p-6"><h2>Not checked yet</h2><p className="mt-2 text-muted-foreground">Click &quot;Check request&quot; to look at coverage, documents and denial risk for {r.id}.</p></section>
        : stale ? <section className="panel p-6"><h2>Rules or data changed since the last check</h2><p className="mt-2 text-muted-foreground">The last risk for {r.id} was {last.risk ?? "not scored"}. Click &quot;Check request&quot; to see the current result.</p></section>
        : <Result key={last.id} db={db} r={r} result={live} row={last} before={before && before.risk !== last.risk ? before : undefined} evidence={evidence} setHot={setHot} hot={hot} clock={`${clockHours(payer, r.urgency)} hours, ${clockSource(payer)}. ${r.due_at ? `Due ${fmtDate(r.due_at)}` : `If received now, due ${fmtDate(dueAt(new Date().toISOString(), payer, r.urgency))}`}`} />}</div></div>
    <div className="mt-6 space-y-1"><p className="text-sm text-muted-foreground">{POLICY_LABEL}.</p><Limits /></div></>;
}
function Result({ db, r, result, row, before, evidence, setHot, hot, clock }: { db: DB; r: PARequest; result: CheckResult; row: DecisionRow; before?: DecisionRow; evidence: Evidence[]; setHot: (f: string[]) => void; hot: string[]; clock: string }) {
  const s = useStore(); const [ticked, tick] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const out = row.output_json as AdvisorOutput;
  const fixes = result.triggered.filter((t) => t.points > 0).sort((a, b) => b.points - a.points);
  const total = result.triggered.reduce((n, t) => n + t.points, 0);
  const score = (skip: string[]) => scoreOf(total - result.triggered.filter((t) => skip.includes(t.key)).reduce((n, t) => n + t.points, 0));
  const preview = ticked.length > 0; const risk = result.risk === null ? null : score(ticked);
  const docs = fixes.filter((t) => t.doc && ticked.includes(t.key)).map((t) => t.doc as DocType);
  const editable = ["DRAFT", "NEEDS_FIX", "ESCALATED"].includes(r.status);
  return <div className="space-y-6">
    <section className="panel p-5 sm:p-6" aria-labelledby="d"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="d" data-testid="decision" data-decision={result.decision}>{DECISION_LABEL[result.decision]}</h2><EngineBadge engine={row.engine} /></div>
      <p className="mt-1">{out.reason}</p>
      {result.decision === "NOT_REQUIRED" ? <p className="mt-4 rounded-md bg-teal-soft px-4 py-3 text-lg font-semibold">Do not delay emergency care for paperwork. Risk is not scored.</p> : <div className="mt-5"><h3 className="mb-2">Rule-based denial risk</h3><RiskBar risk={risk!} band={bandOf(risk!)} preview={preview} />{before && <p className="num mt-2 text-[0.9375rem]" data-testid="previous">Previous check: {before.risk ?? "not scored"}. Now: {result.risk}.</p>}</div>}
      <p className="mt-4 border-t pt-4"><strong>Next step:</strong> {out.next_step}</p>
      {row.human_action && <p className="mt-2"><strong>Clinician:</strong> {row.human_action}{row.human_reason ? `. Reason: ${row.human_reason}` : ""}</p>}
      <div className="mt-4 flex flex-wrap gap-2">{r.status === "READY" && <Link href={`/app/packet?id=${r.id}`} className={buttonVariants()}>Draft packet</Link>}{r.status === "ESCALATED" && <Link href={`/app/review?id=${r.id}`} className={buttonVariants()}>Open clinician review</Link>}{editable && <Link href={`/app/intake?id=${r.id}`} className={buttonVariants({ variant: "outline" })}>Edit in intake</Link>}</div></section>

    {fixes.length > 0 && <section className="panel p-5 sm:p-6" aria-labelledby="f"><h2 id="f">Fix first</h2><p className="mt-1 text-muted-foreground">Tick a fix to preview the new score. Nothing is saved yet.</p>
      <ul className="mt-4 divide-y">{fixes.map((t) => <li key={t.key} className="py-3"><label className="grid cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3"><Checkbox className="mt-0.5" checked={ticked.includes(t.key)} onCheckedChange={(v) => tick((x) => (v === true ? [...x, t.key] : x.filter((k) => k !== t.key)))} aria-label={fixLabel(t.code, t.doc)} /><span><span className="font-medium">{fixLabel(t.code, t.doc)}</span><span className="block text-[0.9375rem] text-muted-foreground">{t.fix}</span></span><span className="num font-semibold">−{t.points}</span></label></li>)}</ul>
      {preview && <p className="num mt-3 font-medium" data-testid="preview">Preview: {result.risk} to {risk}, {bandOf(risk!)}.</p>}
      {fixes.some((t) => t.doc) && editable && <Button className="mt-3" disabled={!docs.length || busy} onClick={async () => { setBusy(true); await s.receiveDocs(r.id, docs); setBusy(false); }}>{busy ? "Saving..." : "Save received documents"}</Button>}
      {ticked.some((k) => !fixes.find((t) => t.key === k)?.doc) && <p className="mt-3 text-sm text-muted-foreground">Fixes other than documents are preview only. Update the request in intake when they are really done.</p>}</section>}

    <section className="panel p-5 sm:p-6" aria-labelledby="t"><h2 id="t">Rules triggered</h2>
      {result.triggered.length === 0 && !result.missing_fields.length ? <p className="mt-2">None. The base risk is 5.</p> : <ul className="mt-3 space-y-2">{result.triggered.map((t) => { const on = t.evidence_fields.length > 0 && t.evidence_fields.some((f) => hot.includes(f)); const has = evidence.some((e) => t.evidence_fields.includes(e.field));
        return <li key={t.key}><button type="button" data-testid={`rule-${t.code}`} aria-pressed={on} onMouseEnter={() => setHot(t.evidence_fields)} onMouseLeave={() => setHot([])} onFocus={() => setHot(t.evidence_fields)} onBlur={() => setHot([])} onClick={() => setHot(t.evidence_fields)} className={cn("w-full rounded-md border px-3 py-2.5 text-left", on && "border-primary bg-accent")}><span className="flex flex-wrap justify-between gap-x-3"><span className="font-semibold">{t.code} {t.title}</span><span className="num font-semibold">+{t.points}</span></span><span className="block text-[0.9375rem]">{t.detail}</span>{t.points === 0 && <span className="block text-[0.9375rem] text-muted-foreground">{t.fix}</span>}<span className="block text-sm text-muted-foreground">{has ? "Highlights its quote in the note" : "From the clinic record, not the note"}</span></button>{t.link_request && <Link className="tlink text-[0.9375rem]" href={`/app/check?id=${t.link_request}`}>Open first request {t.link_request}</Link>}</li>; })}
        {result.missing_fields.map((f) => <li key={f} className="rounded-md bg-amber-soft px-3 py-2 text-amber-ink">Missing field: <strong>{FIELD_LABEL[f]}</strong>. Enter it in intake.</li>)}</ul>}</section>

    <section className="panel p-5 sm:p-6" aria-labelledby="e"><h2 id="e">Eligibility and documents</h2><ul className="mt-3 space-y-2.5">
      <Line ok={result.coverage.active} text={result.coverage.text} bold={!result.coverage.active} />
      {result.checklist.map((c) => <Line key={c.type} ok={c.present} waived={c.waived && !c.present} text={`${c.label}: ${c.present ? `present${c.date ? `, ${fmtDate(c.date)}` : ""}` : c.waived ? "waived because of the red flag" : "missing"}`} />)}</ul><p className="mt-4 border-t pt-3 text-[0.9375rem]"><strong>Payer clock (R10):</strong> {clock}.</p></section>

    <details className="panel p-5 sm:p-6"><summary className="cursor-pointer text-lg font-semibold">Why?</summary><div className="mt-4 space-y-4">
      <div><h3>Points</h3><p className="num">5 base{result.triggered.map((t) => ` + ${t.points} (${t.code})`)}{result.risk === null ? ". Not scored for emergency care." : ` = ${result.risk}, ${result.band}. Capped at 95.`}</p></div>
      <div><h3>Rules retrieved for this request</h3><p>{result.retrieved.join(", ")}</p></div>
      <div><h3>Quotes used</h3>{evidence.length ? <ul>{evidence.map((e) => <li key={e.field}>{FIELD_LABEL[e.field] ?? e.field}: <q>{e.quote}</q></li>)}</ul> : <p>None found.</p>}</div>
      <div><h3>Confidence and engine</h3><p className="num">{Math.round(out.confidence * 100)}%, {row.engine === "ai" ? "AI model, accepted by the checker" : "Rules engine, a fixed formula based on missing or unclear evidence"}. Below 70% a clinician must look.</p></div>
      {db.eval_run?.below_target && <p className="text-red-ink">The last test run was below target, so every case goes to a clinician.</p>}</div></details>
  </div>;
}
const FIX: Record<string, string> = { R01: "Active coverage confirmed", R04: "Therapy completed and documented", R06: "Updated clinical note received", R07: "Duplicate resolved", R08: "Diagnosis or CPT code corrected" };
const DOCS: Record<DocType, string> = { clinical_note: "Clinical note received", therapy_record: "Therapy record received", neuro_exam: "Neurological exam received", prior_imaging: "Prior imaging report received" };
const fixLabel = (code: string, doc: DocType | null) => (doc ? DOCS[doc] : FIX[code] ?? code);
function Line({ ok, waived, text, bold }: { ok: boolean; waived?: boolean; text: string; bold?: boolean }) {
  const Icon = waived ? CircleMinus : ok ? CircleCheck : CircleX;
  return <li className={cn("flex items-start gap-2.5", bold && "font-semibold")}><Icon className={cn("mt-0.5 size-5 shrink-0", waived ? "text-muted-foreground" : ok ? "text-primary" : "text-amber-ink")} aria-hidden="true" />{text}</li>;
}
