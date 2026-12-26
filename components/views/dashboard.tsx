"use client";
import { useEffect, useState } from "react";
import { CopyButton, Page, SyntheticOnly, WithData, fmtTime } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { CPT, clockSource, clockState, evaluate } from "@/lib/rules";
import type { DB } from "@/lib/db";
import type { PARequest } from "@/lib/types";
import { cn } from "@/lib/utils";

export function completeness(db: DB) {
  const scored = db.requests.map((r) => evaluate(r, db)).filter((x) => x.decision !== "NOT_REQUIRED");
  const ok = scored.filter((x) => !x.missing_fields.length && x.checklist.every((c) => c.present || c.waived)).length;
  return { ok, total: scored.length, pct: scored.length ? Math.round((ok / scored.length) * 100) : 0 };
}
export function DashboardView() { return <Page title="Deadlines" intro="Every submitted request and the time the payer has left to decide."><WithData>{(db) => <Body db={db} />}</WithData></Page>; }
const F = [["all", "All"], ["soon", "Due in 24 hours"], ["overdue", "Overdue"], ["later", "Later"]] as const;
function Body({ db }: { db: DB }) {
  const [now, setNow] = useState(() => Date.now()); const [f, setF] = useState<(typeof F)[number][0]>("all");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const rows = db.requests.filter((r) => r.status === "SUBMITTED" && r.due_at).map((r) => ({ r, c: clockState(r.due_at!, now) })).sort((a, b) => a.r.due_at!.localeCompare(b.r.due_at!));
  const shown = rows.filter((x) => f === "all" || x.c.state === f); const n = (k: string) => (k === "all" ? rows.length : rows.filter((x) => x.c.state === k).length);
  const c = completeness(db);
  return <><section className="panel mb-6 grid gap-6 p-5 sm:grid-cols-2 sm:p-6" aria-label="Success measures">
      <div><h2 className="text-base">Complete records and documents</h2><p className="num mt-1 text-4xl font-bold">{c.pct}%</p><p className="num text-[0.9375rem] text-muted-foreground">{c.ok} of {c.total} requests. Sample data. Target: 95%, from an assumed 70%.</p></div>
      <div><h2 className="text-base">Preparation time per request</h2><p className="num mt-1 text-4xl font-bold">6 min</p><p className="text-[0.9375rem] text-muted-foreground">Target, from an estimated 18 minutes. Not measured yet.</p></div></section>
    <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter by time left">{F.map(([k, label]) => <Button key={k} variant={f === k ? "default" : "outline"} aria-pressed={f === k} onClick={() => setF(k)}>{label} <span className="num">{n(k)}</span></Button>)}</div>
    <p className="num mb-3 text-muted-foreground" aria-live="polite" data-testid="showing">Showing {shown.length} of {rows.length} submitted requests.</p>
    {shown.length ? <ul className="panel divide-y" data-testid="board">{shown.map((x) => <Row key={x.r.id} db={db} r={x.r} c={x.c} />)}</ul> : <p className="panel p-6 text-muted-foreground">No requests match this filter.</p>}
    <p className="mt-4 text-sm text-muted-foreground">R10: warning at 24 hours left; overdue requests are escalated to the clinician review page.</p></>;
}
function Row({ db, r, c }: { db: DB; r: PARequest; c: ReturnType<typeof clockState> }) {
  const s = useStore(); const p = db.payers.find((x) => x.id === r.payer_id)!; const [msg, setMsg] = useState(""); const [reason, setReason] = useState("");
  return <li className="px-4 py-4 sm:px-5" data-id={r.id}><div className="grid gap-x-4 gap-y-2 sm:grid-cols-[3rem_minmax(0,1fr)_12rem]"><span className="num font-semibold">{r.id}</span><div className="min-w-0"><p className="font-medium">{r.label}{r.urgency === "expedited" && <Badge variant="outline" className="ml-2 rounded-md">Expedited</Badge>}</p><p className="text-[0.9375rem] text-muted-foreground">{r.patient_alias}. {CPT[r.cpt]?.name}. {p.name}, {clockSource(p)}.</p></div>
      <div className="sm:text-right"><p className={cn("num w-fit rounded-md px-2 py-0.5 font-semibold sm:ml-auto", c.state === "overdue" ? "bg-red-soft text-red-ink" : c.state === "soon" ? "bg-amber-soft text-amber-ink" : "bg-muted")} data-testid="left">{c.text}</p><p className="mt-1 text-sm text-muted-foreground">Due {fmtTime(r.due_at!)}</p></div></div>
    <div className="mt-2 flex flex-wrap items-start gap-2 sm:pl-16">{c.state !== "later" && <Button size="sm" variant="outline" onClick={() => { const t = c.state === "overdue" ? s.escalateOverdue(r.id) : `Hello ${p.name} team, please confirm the status of request ${r.id} for member ${r.member_id}, CPT ${r.cpt}. The decision is due ${fmtTime(r.due_at!)}. Tell us today if anything is missing.`; if (t) setMsg(t); }}>{c.state === "overdue" ? "Escalate and draft message" : "Draft status message"}</Button>}
      <details className="min-w-0"><summary className="flex h-9 cursor-pointer items-center rounded-md px-2 text-[0.9375rem] font-medium text-primary">Record payer reply (simulated)</summary><div className="mt-2 max-w-xl space-y-2 rounded-md bg-muted p-3"><Button size="sm" onClick={() => s.payerReply(r.id, "APPROVED")}>Approved</Button><div><label htmlFor={`why-${r.id}`} className="block text-[0.9375rem] font-medium">Payer&apos;s specific denial reason</label><Input id={`why-${r.id}`} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></div><SyntheticOnly /><Button size="sm" variant="outline" onClick={() => s.payerReply(r.id, "DENIED", reason)}>Denied</Button></div></details></div>
    {msg && <div className="mt-3 rounded-md bg-muted p-3 sm:ml-16"><p className="mb-2">{msg}</p><CopyButton text={msg} /></div>}</li>;
}
