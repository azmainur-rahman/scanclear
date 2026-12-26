"use client";
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { NoteView, Page, StatusBadge, SyntheticOnly, WithData, fmtDate, useSelected } from "@/components/common";
import { evidenceFor } from "@/components/views/check";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useStore } from "@/lib/store";
import { CPT, clockHours, clockSource, clockState, dueAt, evaluate } from "@/lib/rules";
import type { DB } from "@/lib/db";
import { cn } from "@/lib/utils";

export function ReviewView() { return <Page title="Clinician review" intro="Cases the rules will not decide: red flags, safety questions, services with no rule, and low confidence. A clinician makes each decision."><WithData>{(db) => <Keyed db={db} />}</WithData></Page>; }
function Keyed({ db }: { db: DB }) { const q = useSearchParams().get("id"); return <Body key={q ?? ""} db={db} />; }
function Body({ db }: { db: DB }) {
  const s = useStore();
  const [now] = useState(() => Date.now());
  const queue = db.requests.filter((r) => r.status === "ESCALATED" || db.decisions.some((d) => d.request_id === r.id && d.human_action));
  const overdue = db.requests.filter((r) => r.status === "SUBMITTED" && r.due_at && clockState(r.due_at, now).state === "overdue");
  const urgentFirst = [...queue].sort((a, b) => Number(b.status === "ESCALATED") - Number(a.status === "ESCALATED") || Number(b.red_flag === "cauda equina signs") - Number(a.red_flag === "cauda equina signs"));
  const [id, setId] = useSelected(db, urgentFirst); const [reason, setReason] = useState("");
  const r = queue.find((x) => x.id === id);
  if (!r) return <p className="panel p-6">No cases are waiting for a clinician.</p>;
  const result = evaluate(r, db), payer = db.payers.find((p) => p.id === r.payer_id)!, last = db.decisions.findLast((d) => d.request_id === id && d.human_action);
  const flag = result.rule_codes.includes("R02"), open = r.status === "ESCALATED";
  const act = (a: "confirm" | "override" | "return") => { if (s.review(id, a, reason)) setReason(""); };
  return <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
    <div className="space-y-4"><section aria-labelledby="q"><h2 id="q" className="mb-2">Cases</h2><ul className="panel divide-y overflow-hidden">{urgentFirst.map((x) => <li key={x.id}><button aria-pressed={x.id === id} onClick={() => { setId(x.id); setReason(""); }} className={cn("w-full px-4 py-3 text-left hover:bg-muted", x.id === id && "bg-accent")}><span className="flex items-center justify-between gap-2"><strong>{x.id}</strong><StatusBadge status={x.status} /></span><span className="mt-1 block text-[0.9375rem]">{x.label}</span></button></li>)}</ul></section>
      {overdue.length > 0 && <section aria-labelledby="o" className="panel p-4"><h2 id="o">Overdue at the payer (R10)</h2><ul className="mt-2 space-y-1 text-[0.9375rem]">{overdue.map((x) => <li key={x.id}><strong>{x.id}</strong> {x.label}. {clockState(x.due_at!, now).text}.</li>)}</ul><Link href="/app/dashboard" className="tlink mt-2 inline-block text-[0.9375rem]">Open the deadline board</Link></section>}</div>
    <section className="panel p-5 sm:p-6" aria-labelledby="c"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="c">{r.id}: {r.label}</h2><StatusBadge status={r.status} /></div>
      <ul className="mt-3 space-y-1">{result.triggered.map((t) => <li key={t.key}><strong>{t.code} {t.title}.</strong> {t.detail}</li>)}{result.triggered.length === 0 && <li>Escalated for low confidence or a test result below target, not by a payer rule.</li>}</ul>
      <div className="mt-5 border-y py-5"><NoteView note={r.note_text} evidence={evidenceFor(db, r)} hot={result.triggered.filter((t) => t.outcome === "ESCALATE").flatMap((t) => t.evidence_fields)} /></div>
      <dl className="mt-4 grid gap-3 text-[0.9375rem] sm:grid-cols-3"><div><dt className="text-muted-foreground">Service</dt><dd className="font-medium">{r.cpt} {CPT[r.cpt]?.name}</dd></div><div><dt className="text-muted-foreground">Urgency</dt><dd className="font-medium" data-testid="urgency">{r.urgency === "expedited" ? "Expedited" : "Standard"}</dd></div><div><dt className="text-muted-foreground">Payer clock</dt><dd className="num font-medium" data-testid="clock">{clockHours(payer, r.urgency)} hours from receipt</dd><dd className="text-sm text-muted-foreground">{clockSource(payer)}. If received now, due {fmtDate(dueAt(new Date(now).toISOString(), payer, r.urgency))}.</dd></div></dl>
      {open ? <div className="mt-6"><label htmlFor="reason" className="mb-1 block font-medium">Reason (required for override and return)</label><Textarea id="reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-20" /><div className="mt-2"><SyntheticOnly /></div>
        <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => act("confirm")}>{flag ? "Confirm expedited" : result.rule_codes.includes("R09") ? "Safety review complete" : "Approve to proceed"}</Button><Button variant="outline" onClick={() => act("override")}>Override</Button><Button variant="outline" onClick={() => act("return")}>Return to coordinator</Button></div>
        <p className="mt-3 text-sm text-muted-foreground">{flag ? "Confirm sets a 72 hour expedited clock. " : ""}Override lets the request proceed without expedited handling. Every choice is logged; the reason text stays with the decision, not in the log.</p></div>
        : <div className="mt-6 rounded-md bg-teal-soft p-4"><p><strong>Clinician decision:</strong> {last?.human_action}{last?.human_reason ? `. Reason: ${last.human_reason}` : ""}.</p><div className="mt-3 flex flex-wrap gap-2">{r.status === "READY" && <Link href={`/app/packet?id=${id}`} className={buttonVariants({ size: "sm" })}>Draft packet</Link>}<Link href="/audit#log" className={buttonVariants({ variant: "outline", size: "sm" })}>See the audit line</Link></div></div>}
    </section></div>;
}
