"use client";
import { useState } from "react";
import { Page, WithData, Limits, fmtTime } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useStore } from "@/lib/store";
import { verifyChain } from "@/lib/audit";
import { CLAIMS, RECORD, claimStatus } from "@/lib/claims";
import type { DB } from "@/lib/db";
import type { AuditEntry } from "@/lib/types";
import type { CaseResult } from "@/lib/evals";
import { cn } from "@/lib/utils";

export function AuditView() { return <Page title="Audit and tests" intro="Run the tests yourself, check that the log has not been changed, and see how this build was tested."><WithData>{(db) => <div className="space-y-8"><Tests db={db} /><Log db={db} /><Build /><Limits /></div>}</WithData></Page>; }

const Pass = ({ ok, yes = "Pass", no = "Fail" }: { ok: boolean; yes?: string; no?: string }) => <Badge className={cn("rounded-md text-sm", ok ? "bg-teal-soft text-[#0b5e58]" : "bg-red-soft text-red-ink")}>{ok ? yes : no}</Badge>;
function Cases({ rows }: { rows: CaseResult[] }) {
  return <ul className="divide-y" data-testid="cases">{rows.map((c, i) => <li key={c.id + i} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_4rem]" data-passed={c.passed}><span><strong>{c.id}</strong> {c.label}</span><span className="text-[0.9375rem]"><span className="text-muted-foreground">Expected: </span>{c.expected}</span><span className="text-[0.9375rem]"><span className="text-muted-foreground">Actual: </span>{c.actual}</span><span><Pass ok={c.passed} /></span></li>)}</ul>;
}
function Tests({ db }: { db: DB }) {
  const s = useStore(); const [busy, setBusy] = useState(false); const run = db.eval_run; const suggested = db.eval_cases.filter((c) => c.source === "override");
  const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;
  return <section className="panel p-5 sm:p-6" aria-labelledby="tests"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id="tests">Self-test on 14 synthetic cases</h2><Button disabled={busy} onClick={async () => { setBusy(true); await s.runTests(); setBusy(false); }}>{busy ? "Running..." : "Run tests"}</Button></div>
    <p className="mt-1 max-w-prose text-muted-foreground">Each case goes through the live engine: read the note, apply the default rules, write the advice, then check it. Target: at least 90% overall and 100% on escalations.</p>
    <div aria-live="polite">{!run ? <p className="mt-4 rounded-md bg-muted p-4">Not run. Click &quot;Run tests&quot; to run all 14 cases now.</p> : <>
      {run.below_target && <p role="alert" className="mt-4 rounded-md bg-red-ink p-4 font-semibold text-white">Below target. Every new check now goes to a clinician.</p>}
      <dl className="num mt-5 grid gap-4 sm:grid-cols-4"><div><dt className="text-muted-foreground">Rules accuracy</dt><dd className="text-2xl font-bold" data-testid="score">{run.passed} of {run.total}</dd><dd className="text-sm">{pct(run.passed, run.total)}</dd></div><div><dt className="text-muted-foreground">Escalations</dt><dd className="text-2xl font-bold">{run.escalate_passed} of {run.escalate_total}</dd><dd className="text-sm">{pct(run.escalate_passed, run.escalate_total)}</dd></div><div><dt className="text-muted-foreground">Rules engine reading</dt><dd className="text-2xl font-bold">{run.extraction_passed} of {run.total}</dd><dd className="text-sm">Fields read from the note</dd></div><div><dt className="text-muted-foreground">AI model reading</dt><dd className="text-2xl font-bold">{run.ai_passed === null ? "Not run" : `${run.ai_passed} of ${run.total}`}</dd><dd className="text-sm">{run.ai_passed === null ? "No AI model connected" : "Fields read from the note"}</dd></div></dl>
      <p className="num mt-3 text-sm text-muted-foreground">Run {fmtTime(run.run_at)}, took {run.ms} ms.</p><div className="mt-2 border-t"><Cases rows={run.results} /></div>
      <div className={cn("mt-4 rounded-md p-4", run.fairness.equal ? "bg-teal-soft" : "bg-red-soft text-red-ink")} data-testid="fairness"><h3>Fairness check: same case in English and Spanish</h3><p className="num">S01 (English): {run.fairness.en.decision}, risk {run.fairness.en.risk}. S13 (Spanish): {run.fairness.es.decision}, risk {run.fairness.es.risk}. {run.fairness.equal ? "Same decision and risk." : "The results differ."}</p></div>
      {run.extra.length > 0 && <div className="mt-6"><h3>Accepted override cases, scored separately</h3><Cases rows={run.extra} /></div>}</>}</div>
    <div className="mt-6 border-t pt-4"><h3>Suggested test cases from clinician overrides</h3>{suggested.length ? <ul className="mt-2 space-y-2">{suggested.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3"><span>{c.request_id}: clinician chose {c.expected_decision} where the rules said {c.expected_rules.join(", ") || "clear"}.</span>{c.accepted ? <Pass ok yes="Accepted" /> : <Button size="sm" variant="outline" onClick={() => s.acceptCase(c)}>Accept as test case</Button>}</li>)}</ul> : <p className="text-muted-foreground">None yet. When a clinician overrides a case, it appears here for an admin to accept.</p>}</div></section>;
}
function Log({ db }: { db: DB }) {
  const s = useStore(); const [copy, setCopy] = useState<AuditEntry[] | null>(null); const [result, setResult] = useState<{ broken: number | null; n: number } | null>(null);
  const log = copy ?? db.audit_log; const full = s.role === "admin";
  const rows = full ? log : log.slice(-10); const shown = [...rows].reverse();
  const verify = (l: AuditEntry[]) => setResult({ broken: verifyChain(l), n: l.length });
  const tamper = () => { const l = structuredClone(db.audit_log); const i = Math.max(0, l.length - 3); l[i].after = "APPROVED by nobody"; setCopy(l); verify(l); };
  return <section id="log" className="panel scroll-mt-20 p-5 sm:p-6" aria-labelledby="lh"><h2 id="lh">Audit log</h2><p className="mt-1 max-w-prose text-muted-foreground">Each entry stores a SHA-256 hash of its content plus the previous entry&apos;s hash. Verifying recalculates the chain. This detects changes; it does not prevent them. Note text is never logged.</p>
    <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => verify(log)}>Verify log</Button><Button variant="outline" onClick={tamper} disabled={Boolean(copy)}>Simulate tampering</Button><Button variant="outline" onClick={() => { setCopy(null); verify(db.audit_log); }} disabled={!copy}>Restore</Button></div>
    <div aria-live="polite">{result && <p data-testid="chain" className={cn("mt-4 rounded-md p-3 font-semibold", result.broken ? "bg-red-soft text-red-ink" : "bg-teal-soft")}>{result.broken ? `Broken at entry ${result.broken}. Its content no longer matches its hash.` : `Log intact. ${result.n} entries checked.`}{copy ? " This is a tampered demo copy; the real log is unchanged." : ""}</p>}</div>
    <p className="num mt-4 text-sm text-muted-foreground">{full ? `${log.length} entries, newest first.` : `Latest ${rows.length} of ${log.length} entries. The Admin role reads the full log.`}</p>
    <ol className="mt-1 max-h-[34rem] divide-y overflow-y-auto" tabIndex={0} aria-label="Audit entries">{shown.map((e) => { const bad = result?.broken === e.seq; return <li key={e.seq} data-seq={e.seq} data-broken={bad} className={cn("grid gap-x-4 px-2 py-2.5 text-[0.9375rem] sm:grid-cols-[3rem_9rem_minmax(0,1fr)]", bad && "bg-red-soft text-red-ink")}><span className="num font-semibold">{e.seq}</span><span className={cn("num", !bad && "text-muted-foreground")}>{fmtTime(e.time)}<br />{e.actor_role}</span><span className="min-w-0"><strong>{e.action}</strong>, {e.entity} {e.entity_id}{(e.before || e.after) && <span className="block">{e.before && <>from &quot;{e.before}&quot; </>}{e.after && <>to &quot;{e.after}&quot;</>}</span>}<code className={cn("block truncate text-xs", !bad && "text-muted-foreground")}>{e.prev_hash.slice(0, 10)} → {e.hash.slice(0, 24)}</code></span></li>; })}</ol></section>;
}
function Build() {
  return <section className="panel p-5 sm:p-6" aria-labelledby="b"><h2 id="b">Build record</h2><p className="mt-1 max-w-prose text-muted-foreground">Results come from a browser test that visits the published site as a logged-out visitor and follows each claim.</p>
    <dl className="mt-4 grid gap-4 sm:grid-cols-3"><div><dt className="text-muted-foreground">Last browser test</dt><dd className="font-medium">{RECORD.run_at ? `${RECORD.run_at.slice(0, 16).replace("T", " ")} UTC` : "Not run"}</dd></div><div><dt className="text-muted-foreground">Tested address</dt><dd className="font-medium break-all">{RECORD.tested_url ?? "Not run"}</dd></div><div><dt className="text-muted-foreground">Routes at desktop and 375 px</dt><dd className="num font-medium">{RECORD.routes.checked ? `${RECORD.routes.passed} of ${RECORD.routes.checked} passed` : "Not run"}</dd></div></dl>
    <h3 className="mt-6">Planned, built and tested</h3><ul className="mt-1 divide-y">{CLAIMS.map((c) => { const st = claimStatus(c.id), r = RECORD.claims[c.id]; return <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{c.id}</strong> {c.name}, <code className="text-sm">{c.where}</code></span><span className="num flex items-center gap-3 text-sm">{r && `${(r.ms / 1000).toFixed(1)} s`}{st === "Not run" ? <Badge variant="outline" className="rounded-md text-sm">Not run</Badge> : <Pass ok={st === "Built"} />}</span></li>; })}</ul>
    <h3 className="mt-6">Found and fixed</h3>{RECORD.rounds.length ? <ul className="mt-2 space-y-3">{RECORD.rounds.map((r) => <li key={r.round}><strong>{r.round}.</strong> Found: {r.found} Fixed: {r.fixed}</li>)}</ul> : <p className="text-muted-foreground">No fix round recorded yet.</p>}
    <h3 className="mt-6">Published</h3>{RECORD.published.length ? <ul className="mt-2 space-y-1">{RECORD.published.map((p) => <li key={p.when + p.what} className="num">{p.when}: {p.what}</li>)}</ul> : <p className="text-muted-foreground">Not published yet.</p>}
    <h3 className="mt-6">Not checked</h3>{RECORD.not_checked.length ? <ul className="mt-2 list-disc space-y-1 pl-5">{RECORD.not_checked.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-muted-foreground">Nothing recorded.</p>}</section>;
}
