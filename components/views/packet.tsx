"use client";
import { useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { CopyButton, EngineBadge, Page, RequestPicker, StatusBadge, SyntheticOnly, WithData, fmtTime, useSelected } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useStore } from "@/lib/store";
import { wordCount } from "@/lib/agents";
import type { DB, Packet } from "@/lib/db";

const PARTS: ["letter" | "payer_message" | "patient_en" | "patient_es", string, string][] = [["letter", "Medical necessity letter", "min-h-96"], ["payer_message", "Message to the payer", "min-h-32"], ["patient_en", "Patient message, English", "min-h-32"], ["patient_es", "Patient message, Spanish", "min-h-32"]];
export function PacketView() { return <Page title="Payer packet" intro="Drafts use only checked fields and quotes from the note. You read them, edit them and decide when to submit."><WithData>{(db) => <Body db={db} />}</WithData></Page>; }
function Body({ db }: { db: DB }) {
  const s = useStore(); const list = db.requests.filter((r) => !["Q", "X"].includes(r.id[0])); const [id, setId] = useSelected(db, list); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  const r = list.find((x) => x.id === id); if (!r) return <p>No requests yet.</p>;
  const p: Packet | undefined = db.packets[id]; const open = r.status === "READY";
  async function make() { setBusy(true); setError(!(await s.makePacket(id))); setBusy(false); }
  const file = p ? PARTS.map(([k, label]) => `${label.toUpperCase()}\n\n${p[k]}`).join("\n\n----------\n\n") : "";
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([file], { type: "text/plain" })); a.download = `${id}-packet.txt`; a.click(); URL.revokeObjectURL(a.href); };
  return <><div className="mb-6 flex flex-wrap items-end gap-3"><RequestPicker requests={list} value={id} onChange={(x) => { setId(x); setError(false); }} />{(open || r.status === "DRAFT") && <Button onClick={() => void make()} disabled={busy}>{busy ? "Drafting..." : p ? "Draft again" : "Draft packet"}</Button>}<div className="flex h-10 items-center"><StatusBadge status={r.status} /></div></div>
    {!p ? <section className="panel p-6"><h2>No packet yet</h2><p className="mt-2 max-w-prose text-muted-foreground">{open || r.status === "DRAFT" ? `Click "Draft packet". ${r.status === "DRAFT" ? `${id} is checked first; the packet is drafted only if it is ready.` : ""}` : r.status === "NEEDS_FIX" || r.status === "ESCALATED" ? `${id} cannot be drafted until it is ready.` : `No packet was stored for ${id}.`}</p>{(error || r.status === "NEEDS_FIX" || r.status === "ESCALATED") && <Link className={buttonVariants({ variant: "outline", className: "mt-4" })} href={r.status === "ESCALATED" ? `/app/review?id=${id}` : `/app/check?id=${id}`}>{r.status === "ESCALATED" ? "Open clinician review" : "See what to fix"}</Link>}</section>
      : <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"><Part p={p} id={id} part={PARTS[0]} edit={open} /><div className="space-y-6">{PARTS.slice(1).map((x) => <Part key={x[0]} p={p} id={id} part={x} edit={open} />)}</div></div>}
    {p && <section className="panel mt-6 p-5 sm:p-6" aria-labelledby="sub"><h2 id="sub">{open ? "Submit" : r.received_at ? "Submitted (simulated)" : "Submit"}</h2>
      {open ? <><p className="mt-1 text-muted-foreground">By clicking submit you confirm that you reviewed this packet. Submission is simulated and no real payer is contacted.</p><div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => s.submit(id)}>Submit (simulated)</Button><Button variant="outline" onClick={download}><Download aria-hidden="true" />Download packet</Button></div></>
        : <><p className="mt-1">{r.received_at && r.due_at ? `Received ${fmtTime(r.received_at)}. Payer decision due ${fmtTime(r.due_at)}.` : ""}</p><div className="mt-4 flex flex-wrap gap-2"><Link href="/app/dashboard" className={buttonVariants()}>See it on the deadline board</Link><Button variant="outline" onClick={download}><Download aria-hidden="true" />Download packet</Button></div></>}</section>}</>;
}
function Part({ p, id, part: [k, label, h], edit }: { p: Packet; id: string; part: (typeof PARTS)[number]; edit: boolean }) {
  const s = useStore();
  return <section className="panel p-5"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><label htmlFor={k} className="text-lg font-semibold">{label}</label><CopyButton text={p[k]} /></div><Textarea id={k} lang={k === "patient_es" ? "es" : undefined} className={h + " leading-7"} readOnly={!edit} value={p[k]} onChange={(e) => s.editPacket(id, k, e.target.value)} />
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">{k === "letter" ? <><EngineBadge engine={p.engine} /><span className="num text-sm text-muted-foreground">{wordCount(p[k])} words, limit 180 for drafts</span></> : <EngineBadge engine="rules" />}</div>{edit && <div className="mt-2"><SyntheticOnly /></div>}</section>;
}
