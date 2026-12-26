"use client";
import { useRouter } from "next/navigation";
import { Page } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ROLE_NAME, useStore } from "@/lib/store";
import { CLAIMS, RECORD, claimStatus } from "@/lib/claims";
import { cn } from "@/lib/utils";

export function FeaturesView() {
  const s = useStore(); const router = useRouter();
  return <Page title="Features" intro={<>Ten claims you can check yourself. Status comes from the latest browser test{RECORD.run_at ? ` (${RECORD.run_at.slice(0, 10)})` : ", which has not run yet"}. Open also switches to the demo role that does the job.</>}><ol className="grid gap-4 md:grid-cols-2">{CLAIMS.map((c) => { const st = claimStatus(c.id); return <li key={c.id} className="panel flex flex-col p-5" data-claim={c.id}><div className="flex items-start justify-between gap-3"><h2>{c.id}. {c.name}</h2><Badge className={cn("rounded-md text-sm", st === "Built" ? "bg-teal-soft text-[#0b5e58]" : "bg-muted text-foreground")}>{st}</Badge></div>
    <dl className="mt-3 mb-5 grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.9375rem]">{[["Where", c.where], ["Do", c.act], ["See", c.see], ["Solves", c.solves]].map(([a, b]) => <div key={a} className="contents"><dt className="text-muted-foreground">{a}</dt><dd>{b}</dd></div>)}</dl>
    {st !== "Not built" && <a href={c.href} className={buttonVariants({ variant: "outline", className: "mt-auto w-fit" })} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); if (s.db) s.setRole(c.role); router.push(c.href); }}>Open as {ROLE_NAME[c.role]}</a>}</li>; })}</ol></Page>;
}
