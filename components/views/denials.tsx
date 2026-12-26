"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CopyButton, Page, StatusBadge, SyntheticOnly, WithData, fmtDate } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useStore } from "@/lib/store";
import { CPT, PATH_LABEL } from "@/lib/rules";
import type { DB } from "@/lib/db";
import { cn } from "@/lib/utils";

const ACT = { resubmit: "Create corrected draft", p2p: "Record P2P request (simulated)", appeal: "Approve and send appeal (simulated)" };
export function DenialsView() { return <Page title="Denials" intro="Each denial keeps the payer's own reason and the deadline printed in its letter. ScanClear never makes up a deadline."><WithData>{(db) => <Keyed db={db} />}</WithData></Page>; }
function Keyed({ db }: { db: DB }) { const q = useSearchParams().get("denial"); return <Body key={q ?? ""} db={db} />; }
function Body({ db }: { db: DB }) {
  const s = useStore(); const router = useRouter(); const q = useSearchParams().get("denial");
  const [id, setId] = useState(q && db.denials.some((d) => d.id === q) ? q : db.denials[0]?.id); const [busy, setBusy] = useState(false); const [date, setDate] = useState("");
  const d = db.denials.find((x) => x.id === id); if (!d) return <p className="panel p-6">No denials are recorded.</p>;
  const r = db.requests.find((x) => x.id === d.request_id)!; const p = db.payers.find((x) => x.id === r.payer_id)!;
  return <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]"><ul className="panel divide-y overflow-hidden" aria-label="Denials">{db.denials.map((x) => <li key={x.id}><button aria-pressed={x.id === id} className={cn("w-full px-4 py-3 text-left hover:bg-muted", x.id === id && "bg-accent")} onClick={() => setId(x.id)}><strong>{x.id}</strong><span className="block text-[0.9375rem]">{x.reason}</span><span className="block text-sm text-muted-foreground">{x.handled ?? (x.letter_deadline ? `Deadline ${fmtDate(x.letter_deadline)}` : "Deadline not on file")}</span></button></li>)}</ul>
    <section className="panel p-5 sm:p-6" aria-labelledby="dh"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="dh">{d.id}: request {r.id}, {r.patient_alias}</h2><StatusBadge status={r.status} /></div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2"><div><dt className="text-muted-foreground">Payer&apos;s reason</dt><dd className="font-medium">{d.reason}</dd></div><div><dt className="text-muted-foreground">Appeal deadline from the letter</dt><dd className="font-medium" data-testid="deadline">{d.letter_deadline ? fmtDate(d.letter_deadline) : "Not on file"}</dd></div><div><dt className="text-muted-foreground">Payer</dt><dd>{p.name}</dd></div><div><dt className="text-muted-foreground">Service</dt><dd>{r.cpt} {CPT[r.cpt]?.name}</dd></div></dl>
      {!d.letter_deadline && <div className="mt-4 flex flex-wrap items-end gap-2 rounded-md bg-amber-soft p-3"><div><label htmlFor="dl" className="mb-1 block font-medium text-amber-ink">Enter the deadline printed in the letter</label><Input id="dl" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div><Button size="sm" className="h-10" disabled={!date} onClick={() => s.editDenial(d.id, { letter_deadline: new Date(`${date}T12:00:00Z`).toISOString() })}>Save deadline</Button></div>}
      <div className="mt-5"><Button disabled={busy} onClick={async () => { setBusy(true); await s.suggestDenial(d.id); setBusy(false); }}>{busy ? "Working..." : d.draft ? "Suggest again" : "Suggest response"}</Button></div>
      {d.suggested_path && d.draft !== null && <div className="mt-6 border-t pt-5" aria-live="polite"><h3 className="text-xl" data-testid="path">Suggested: {PATH_LABEL[d.suggested_path]}</h3><p className="mt-1">{d.path_reason}</p>
        <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-2"><label htmlFor="draft" className="font-semibold">Draft, editable</label><CopyButton text={d.draft} /></div><Textarea id="draft" className="min-h-80 leading-7" maxLength={4000} value={d.draft} onChange={(e) => s.editDenial(d.id, { draft: e.target.value })} /><div className="mt-2"><SyntheticOnly /></div>
        {d.handled ? <p className="mt-4 rounded-md bg-teal-soft p-3 font-medium">{d.handled}. <Link className="tlink" href="/audit#log">See the audit log</Link></p> : <div className="mt-4"><Button variant="outline" onClick={() => { const c = s.finishDenial(d.id, d.suggested_path!); if (c) router.push(`/app/check?id=${c}`); }}>{ACT[d.suggested_path]}</Button>{d.suggested_path === "appeal" && <p className="mt-2 text-sm text-muted-foreground">An appeal needs clinician approval.</p>}</div>}</div>}
      <p className="mt-6 text-sm text-muted-foreground">P2P means a peer-to-peer call between your clinician and the payer&apos;s reviewer.</p></section>
    <Link href="/app" className={buttonVariants({ variant: "ghost", className: "w-fit" })}>Back to work queue</Link></div>;
}
