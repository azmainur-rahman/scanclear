"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { CLAIMS, RECORD, claimStatus } from "@/lib/claims";

const L = ({ items }: { items: ReactNode[] }) => <ul className="mt-8 max-w-3xl space-y-4 text-xl leading-snug sm:text-2xl">{items.map((x, k) => <li key={k} className="border-l-2 border-primary pl-4">{x}</li>)}</ul>;

export function PresentationView() {
  const s = useStore(); const [i, setI] = useState(0); const run = s.db?.eval_run;
  const built = CLAIMS.filter((c) => claimStatus(c.id) === "Built").length;
  const slides: [string, ReactNode][] = [
    ["Clinics find out what was missing after the denial", <L key="1" items={["About 40 prior authorization requests per physician per week (AMA, 2025)", "Nearly one third of physicians say requests are often or always denied", "A missing therapy record or an old note delays the patient's scan"]} />],
    ["Maria prepares every MRI request by hand", <L key="2" items={["She is the coordinator at a 6-physician neurology and spine clinic in Houston", "She works across payer portals, fax and phone", "We estimate 18 minutes for each request. Target: 6 minutes"]} />],
    ["One path from order to decision", <L key="3" items={["Read the note, then check coverage, documents and risk", "Fix what is missing, or send it to the clinician", "Draft the packet, submit (simulated) and watch the deadline", "If it is denied: resubmit, call peer-to-peer or appeal"]} />],
    ["See it with sample S04", <div key="4"><L items={["21 of 42 therapy days, and no therapy record", "Risk 45, Medium: 5 base, +15 for R04, +25 for R05", "Attach the record and the risk drops to 20"]} /><Link href="/app/check?id=S04" className={buttonVariants({ size: "lg", className: "mt-8" })}>Open S04</Link></div>],
    ["AI reads and drafts. People decide", <L key="5" items={["Every field comes with a quote from the note", "Ordinary code rejects any answer that breaks the rules", "Clinicians confirm urgent cases and can override with a reason", "If no AI model is available, a rules engine does the same jobs and says so"]} />],
    ["What the latest tests show", <div key="6"><L items={[RECORD.rule_cases ? `${RECORD.rule_cases} rule cases matched in the last browser test` : "Browser test of rule cases: not run", RECORD.run_at ? `${built} of ${CLAIMS.length} feature claims passed on the published site, ${RECORD.run_at.slice(0, 10)}` : "Feature claims: not run", run ? `Your own run: ${run.passed} of ${run.total} passed, ${run.escalate_passed} of ${run.escalate_total} escalations` : "Your own run: not run yet"]} /><Link href="/audit" className={buttonVariants({ size: "lg", variant: "outline", className: "mt-8" })}>Run the tests yourself</Link></div>],
    ["Where it goes next", <L key="7" items={["Year 1: Houston clinics, Texas payer packs, English and Spanish", "Years 2 to 3: more states, EHR and FHIR connections", "Years 3 to 5: country packs for the UAE, India and Saudi Arabia", "From MRI to CT, surgery and specialty drugs"]} />],
    ["What it cannot do yet", <L key="8" items={["Tested on 14 synthetic cases, MRI only", "Demo criteria, not any real payer's rules", "No payer is connected and submission is simulated", "Risk is not a real denial probability and this is not medical advice"]} />],
  ];
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).matches("input,select,textarea")) return; if (e.key === "ArrowRight") setI((x) => Math.min(7, x + 1)); if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1)); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  return <section aria-roledescription="slides" aria-label="Presentation" className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-6xl flex-col px-4 py-8 sm:px-8 sm:py-14"><div className="flex-1" aria-live="polite"><h1 className="max-w-4xl !text-3xl sm:!text-5xl" data-testid="slide">{slides[i][0]}</h1>{slides[i][1]}</div>
    <div className="mt-10 flex flex-wrap items-center gap-3 border-t pt-5"><Button variant="outline" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button><Button disabled={i === 7} onClick={() => setI(i + 1)}>Next</Button><span className="num ml-1 text-muted-foreground">Slide {i + 1} of 8. Arrow keys work too.</span></div></section>;
}
