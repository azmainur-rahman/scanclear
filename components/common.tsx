"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, Cpu, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useStore } from "@/lib/store";
import type { Decision, Engine, Evidence, PARequest, Status } from "@/lib/types";
import type { DB } from "@/lib/db";
import { cn } from "@/lib/utils";

export function Page({ title, intro, children, actions }: { title: string; intro?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10"><div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div className="max-w-2xl"><h1>{title}</h1>{intro && <p className="mt-2 text-muted-foreground">{intro}</p>}</div>{actions}</div>{children}</div>;
}
/** Loading, deleted and ready states for every page that needs the visitor's data. */
export function WithData({ children }: { children: (db: DB) => ReactNode }) {
  const s = useStore();
  if (s.deleted) return <div className="panel p-8 text-center"><h2>Your demo data was deleted</h2><p className="mx-auto mt-2 mb-5 max-w-md text-muted-foreground">Nothing is stored for you now. Load the synthetic samples to use the app again.</p><Button onClick={() => void s.reset()}>Load sample data</Button></div>;
  if (!s.db) return <div role="status" className="space-y-3"><p className="text-muted-foreground">Loading your copy of the demo data...</p>{[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div>;
  return <>{children(s.db)}</>;
}
export const STATUS_LABEL: Record<Status, string> = { DRAFT: "Draft", READY: "Ready", NEEDS_FIX: "Needs fix", ESCALATED: "Escalated", SUBMITTED: "Submitted", APPROVED: "Approved", DENIED: "Denied", APPEALED: "Appealed" };
export const DECISION_LABEL: Record<Decision, string> = { READY: "Ready", NEEDS_FIX: "Needs fix", ESCALATE: "Escalate to clinician", NOT_REQUIRED: "Not required" };
export function StatusBadge({ status }: { status: Status }) {
  const c = status === "NEEDS_FIX" ? "bg-amber-soft text-amber-ink" : status === "ESCALATED" || status === "DENIED" ? "bg-red-soft text-red-ink" : ["READY", "SUBMITTED", "APPROVED"].includes(status) ? "bg-teal-soft text-[#0b5e58]" : "bg-muted text-foreground";
  return <Badge data-testid="status" data-status={status} className={cn("rounded-md text-sm", c)}>{STATUS_LABEL[status].toUpperCase()}</Badge>;
}
export const EngineBadge = ({ engine }: { engine: Engine }) => <Badge variant="outline" className="rounded-md bg-card text-sm">{engine === "ai" ? <Sparkles aria-hidden="true" /> : <Cpu aria-hidden="true" />}{engine === "ai" ? "AI model" : "Rules engine"}</Badge>;
export const SyntheticOnly = ({ id }: { id?: string }) => <p id={id} className="flex items-start gap-1.5 text-sm text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Synthetic data only. Do not enter real patient information.</p>;
const TONE = { Low: ["#0f766e", "text-[#0b5e58]"], Medium: ["#b76a00", "text-amber-ink"], High: ["#a32a1e", "text-red-ink"] } as const;
export function RiskBar({ risk, band, preview }: { risk: number; band: "Low" | "Medium" | "High"; preview?: boolean }) {
  return <div><div className="flex items-baseline gap-2"><span className="num text-5xl leading-none font-bold" data-testid="risk">{risk}</span><span className={cn("text-lg font-semibold", TONE[band][1])} data-testid="band">{band}</span>{preview && <span className="text-sm text-muted-foreground">Preview, not saved</span>}</div>
    <div role="img" aria-label={`Rule-based denial risk ${risk} of 95, ${band}`} className="relative mt-3 h-3 overflow-hidden rounded-sm bg-muted"><div className="h-full transition-[width] duration-150" style={{ width: `${(risk / 95) * 100}%`, background: TONE[band][0] }} />{[30, 60].map((x) => <span key={x} className="absolute top-0 h-full w-0.5 bg-card" style={{ left: `${(x / 95) * 100}%` }} />)}</div>
    <div className="num relative mt-1 h-5 text-sm text-muted-foreground" aria-hidden="true"><span className="absolute left-0">Low</span><span className="absolute" style={{ left: `${(30 / 95) * 100}%` }}>Medium 30</span><span className="absolute" style={{ left: `${(60 / 95) * 100}%` }}>High 60</span></div></div>;
}
/** The note with evidence marked. Rendered as text nodes, so note content is always escaped. */
export function NoteView({ note, evidence, hot = [], lang }: { note: string; evidence: Evidence[]; hot?: string[]; lang?: string }) {
  const spans = evidence.map((e) => ({ ...e, at: note.indexOf(e.quote) })).filter((e) => e.at >= 0).sort((a, b) => a.at - b.at || b.quote.length - a.quote.length);
  const out: ReactNode[] = []; let i = 0;
  const groups: { at: number; end: number; fields: string[] }[] = [];
  for (const e of spans) { const g = groups.at(-1); if (g && e.at < g.end) { g.end = Math.max(g.end, e.at + e.quote.length); g.fields.push(e.field); } else groups.push({ at: e.at, end: e.at + e.quote.length, fields: [e.field] }); }
  groups.forEach((g, k) => { out.push(note.slice(i, g.at)); out.push(<mark key={k} className="ev" data-field={g.fields.join(" ")} data-hot={g.fields.some((f) => hot.includes(f))}>{note.slice(g.at, g.end)}</mark>); i = g.end; });
  out.push(note.slice(i));
  return <p lang={lang} className="text-lg leading-8 whitespace-pre-wrap" data-testid="note">{out}</p>;
}
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, set] = useState<"" | "ok" | "no">("");
  useEffect(() => { if (state) { const t = setTimeout(() => set(""), 2500); return () => clearTimeout(t); } }, [state]);
  return <Button type="button" variant="outline" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(text); set("ok"); } catch { set("no"); } }}>{state === "ok" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}<span aria-live="polite">{state === "ok" ? "Copied" : state === "no" ? "Select the text to copy" : label}</span></Button>;
}
export function RequestPicker({ requests, value, onChange, label = "Request" }: { requests: PARequest[]; value: string; onChange: (id: string) => void; label?: string }) {
  const pid = useId();
  return <div className="w-full max-w-md"><label htmlFor={pid} className="mb-1 block font-medium">{label}</label><NativeSelect id={pid} data-testid="picker" className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>{requests.map((r) => <NativeSelectOption key={r.id} value={r.id}>{r.id}: {r.label}</NativeSelectOption>)}</NativeSelect></div>;
}
/** Current request: ?id= first, then the request kept open for this session. */
export function useSelected(db: DB, list: PARequest[]): [string, (id: string) => void] {
  const s = useStore(); const q = useSearchParams().get("id");
  const [picked, pick] = useState<string | null>(q);
  const [seen, setSeen] = useState(q);
  if (q !== seen) { setSeen(q); pick(q); }
  const has = (id: string | null) => Boolean(id && list.some((r) => r.id === id));
  const id = has(picked) ? picked! : has(db.open_id) ? db.open_id : list[0]?.id ?? "";
  return [id, (x) => { pick(x); s.setOpen(x); }];
}
export const fmtDate = (s: string) => new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const fmtTime = (s: string) => new Date(s).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export function Limits() { return <p className="text-sm text-muted-foreground">Known limits: tested on 14 synthetic cases, MRI only, demo criteria. Unusual wording may be missed. Risk is not a real denial probability and is not trained on payer outcomes. Not medical advice.</p>; }
