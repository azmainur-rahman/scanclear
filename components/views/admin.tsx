"use client";
import Link from "next/link";
import { useState } from "react";
import { Page, WithData } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useStore } from "@/lib/store";
import { POLICY_LABEL } from "@/lib/rules";
import type { Rule } from "@/lib/types";

export function AdminView() { return <Page title="Payer rules" intro="Payer criteria change. Edit a limit here and the next check uses it at once. Each save makes a new version and an audit entry." actions={<Link href="/app/check?id=S04" className={buttonVariants({ variant: "outline" })}>Check S04 now</Link>}><WithData>{(db) => <>
  <p className="mb-4 text-[0.9375rem] text-muted-foreground">{POLICY_LABEL}. R10 is the exception: its source is CMS-0057-F.</p>
  <ul className="panel divide-y">{db.rules.map((r) => <Row key={`${r.code}-${r.version}`} r={r} />)}</ul>
  <section className="panel mt-6 p-5 sm:p-6"><h2>Payer clocks</h2><ul className="mt-3 space-y-2">{db.payers.map((p) => <li key={p.id}><strong>{p.name}</strong> ({p.type}): <span className="num">{p.standard_hours / 24} days standard, {p.expedited_hours} hours expedited</span>. {p.cms_rule_applies ? "CMS-0057-F applies." : "Clock configured for this commercial plan."}</li>)}</ul></section>
  <p className="mt-6"><Link href="/audit" className="tlink">Run the 14 tests and read the audit log</Link></p></>}</WithData></Page>; }
function Row({ r }: { r: Rule }) {
  const s = useStore(); const [t, setT] = useState(r.threshold?.toString() ?? ""); const [on, setOn] = useState(r.active);
  const dirty = t !== (r.threshold?.toString() ?? "") || on !== r.active;
  return <li className="grid gap-x-6 gap-y-3 p-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_21rem]" data-rule={r.code}><div className="min-w-0"><p><strong>{r.code} {r.title}</strong></p><p className="text-[0.9375rem]">{r.condition}.</p><p className="num mt-1 text-sm text-muted-foreground">{r.outcome.replace("_", " ")}, +{r.risk_points} points. Version {r.version}. {r.source}.{r.active ? "" : " Off."}</p></div>
    <div className="flex flex-wrap items-end gap-3 lg:justify-end">{r.threshold !== null && <div><label htmlFor={`t-${r.code}`} className="mb-1 block text-sm font-medium">{r.code} threshold ({r.unit})</label><Input id={`t-${r.code}`} type="number" min={0} max={365} className="w-28" value={t} onChange={(e) => setT(e.target.value)} /></div>}
      {r.safety ? <span className="flex h-10 items-center text-sm text-muted-foreground">Safety rule, always on</span> : <label className="flex h-10 cursor-pointer items-center gap-2 text-[0.9375rem]"><Checkbox checked={on} onCheckedChange={(v) => setOn(v === true)} />Active</label>}
      {(r.threshold !== null || !r.safety) && <Button variant={dirty ? "default" : "outline"} disabled={!dirty} aria-label={`Save ${r.code}`} onClick={() => s.saveRule(r.code, r.threshold === null ? null : t.trim() === "" ? NaN : Number(t), on)}>Save</Button>}</div></li>;
}
