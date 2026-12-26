"use client";
import Link from "next/link";
import { useState } from "react";
import { Page, StatusBadge, WithData, Limits, STATUS_LABEL } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PARequest, Status } from "@/lib/types";
import { CPT } from "@/lib/rules";

const NEXT: Record<Status, [string, (id: string) => string]> = {
  DRAFT: ["Check", (i) => `/app/check?id=${i}`], NEEDS_FIX: ["Fix", (i) => `/app/check?id=${i}`], ESCALATED: ["Review", (i) => `/app/review?id=${i}`], READY: ["Draft packet", (i) => `/app/packet?id=${i}`],
  SUBMITTED: ["Track", () => "/app/dashboard"], DENIED: ["Respond", () => "/app/denials"], APPROVED: ["View", (i) => `/app/packet?id=${i}`], APPEALED: ["View", () => "/app/denials"],
};
const GROUPS: [string, Status[]][] = [["To prepare", ["DRAFT", "NEEDS_FIX", "READY"]], ["With clinician", ["ESCALATED"]], ["With payer", ["SUBMITTED"]], ["Decided", ["APPROVED", "DENIED", "APPEALED"]]];
export function QueueView() {
  const [g, setG] = useState(0);
  return <Page title="Work queue" intro="Every MRI request at the clinic and the next step for each one." actions={<Link href="/app/intake?id=new" className={buttonVariants()}>New request</Link>}><WithData>{(db) => {
    const inG = (r: PARequest, i: number) => GROUPS[i][1].includes(r.status);
    const rows = db.requests.filter((r) => inG(r, g));
    return <><div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by stage">{GROUPS.map(([name], i) => <Button key={name} variant={g === i ? "default" : "outline"} aria-pressed={g === i} onClick={() => setG(i)}>{name} <span className="num">{db.requests.filter((r) => inG(r, i)).length}</span></Button>)}</div>
      {rows.length === 0 ? <p className="panel p-6 text-muted-foreground">No requests at this stage.</p> : <ul className="panel divide-y">{rows.map((r) => { const [label, href] = NEXT[r.status]; return <li key={r.id} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start sm:items-center gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-[3rem_minmax(0,1fr)_8rem_8rem]"><span className="num font-semibold">{r.id}</span><div className="min-w-0"><p className="font-medium">{r.label}</p><p className="text-sm text-muted-foreground">{r.patient_alias}, {r.member_id}. {CPT[r.cpt]?.name ?? "CPT missing"}. {db.payers.find((p) => p.id === r.payer_id)?.name}</p></div>
        <span className="col-start-2 sm:col-start-auto"><StatusBadge status={r.status} /><span className="sr-only">{STATUS_LABEL[r.status]}</span></span><Link className={buttonVariants({ variant: "outline", size: "sm", className: "col-start-2 w-fit sm:col-start-auto sm:w-full" })} href={href(r.id)} aria-label={`${label} ${r.id}`}>{label}</Link></li>; })}</ul>}
      <div className="mt-6"><Limits /></div></>;
  }}</WithData></Page>;
}
