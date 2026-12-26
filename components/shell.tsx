"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, BookOpen, CalendarClock, ClipboardCheck, Database, FileText, Gavel, Inbox, LayoutList, Lock, Megaphone, Menu, Network, Presentation, RotateCcw, ScrollText, Settings2, Stethoscope, TrendingUp, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ROLE_NAME, useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
  { title: "Work", items: [["/app", "Work queue", Inbox], ["/app/intake", "Intake", FileText], ["/app/check", "Check", ClipboardCheck], ["/app/review", "Clinician review", Stethoscope], ["/app/packet", "Payer packet", ScrollText], ["/app/dashboard", "Deadlines", CalendarClock], ["/app/denials", "Denials", Gavel]] },
  { title: "Control", items: [["/admin", "Payer rules", Settings2], ["/audit", "Audit and tests", Activity], ["/data", "Data", Database], ["/security", "Security", Lock]] },
  { title: "About", items: [["/features", "Features", LayoutList], ["/architecture", "Architecture", Network], ["/presentation", "Presentation", Presentation], ["/pitchdeck", "Pitch deck", TrendingUp], ["/launch", "Launch kit", Megaphone]] },
] as const;

export function Logo() {
  return <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight"><svg viewBox="0 0 32 32" className="size-7" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0f766e" /><path d="M8 10h16M8 16h16M8 22h9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".55" /><path d="m18 22 2.6 2.6L26 19" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>ScanClear</Link>;
}
function RoleSwitch({ id }: { id: string }) {
  const s = useStore();
  return <div><label htmlFor={id} className="mb-1 block text-sm font-medium">Switch demo role</label>
    <NativeSelect id={id} className="w-full" value={s.role} disabled={!s.db} onChange={(e) => s.setRole(e.target.value as Role)}>{(Object.keys(ROLE_NAME) as Role[]).map((r) => <NativeSelectOption key={r} value={r}>{ROLE_NAME[r]}</NativeSelectOption>)}</NativeSelect></div>;
}
function NavBody({ id, close }: { id: string; close?: () => void }) {
  const path = usePathname(); const s = useStore();
  return <div className="flex min-h-full flex-col gap-5">
    <nav aria-label="Main" className="space-y-4">{NAV.map((g) => <div key={g.title}><p className="mb-1 px-2 text-sm text-muted-foreground">{g.title}</p><ul>{g.items.map(([href, label, Icon]) => {
      const on = path === href;
      return <li key={href}><Link href={href} onClick={close} aria-current={on ? "page" : undefined} className={cn("flex min-h-9 items-center gap-2.5 rounded-md px-2 text-[0.9375rem] hover:bg-muted", on && "bg-accent font-semibold")}><Icon className={cn("size-4 shrink-0 text-muted-foreground", on && "text-primary")} aria-hidden="true" />{label}</Link></li>;
    })}</ul></div>)}</nav>
    <div className="mt-auto space-y-3 border-t pt-4"><RoleSwitch id={id} />
      <Button variant="outline" size="sm" className="w-full" onClick={() => { close?.(); void s.reset(); }}><RotateCcw aria-hidden="true" />Reset demo data</Button>
      <Button variant="ghost" size="sm" className="w-full" disabled={!s.db} onClick={() => { close?.(); s.setTour({ open: true, step: 0 }); }}><BookOpen aria-hidden="true" />Show the tour</Button></div>
  </div>;
}

const TOUR = [
  { text: "Open sample S04 and read the note. Every field comes with the words it was read from.", href: "/app/intake?id=S04", go: "Go to intake" },
  { text: "Check S04. The risk is 45 because therapy is short and the record is missing.", href: "/app/check?id=S04", go: "Go to check" },
  { text: "Switch to S01, draft its packet and submit it (simulated).", href: "/app/packet?id=S01", go: "Go to packet" },
  { text: "Find S01 on the deadline board with its payer clock running.", href: "/app/dashboard", go: "Go to deadlines" },
];
function Tour() {
  const s = useStore(); const path = usePathname();
  if (!s.db?.tour.open || !path.startsWith("/app")) return null;
  const n = Math.min(s.db.tour.step, 3), t = TOUR[n];
  return <section aria-label="Tour" className="border-b bg-accent"><div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-8">
    <p className="min-w-0 flex-1 basis-64 text-[0.9375rem]"><strong>Tour, step {n + 1} of 4.</strong> {t.text}</p>
    <div className="flex flex-wrap items-center gap-1"><Link href={t.href} className={buttonVariants({ size: "sm" })}>{t.go}</Link>
      <Button size="sm" variant="ghost" disabled={n === 0} onClick={() => s.setTour({ open: true, step: n - 1 })}>Back</Button>
      <Button size="sm" variant="ghost" onClick={() => s.setTour(n === 3 ? { open: false, step: 0 } : { open: true, step: n + 1 })}>{n === 3 ? "Finish" : "Next"}</Button>
      <Button size="icon-sm" variant="ghost" className="size-9" aria-label="Dismiss tour" onClick={() => s.setTour({ open: false, step: n })}><X /></Button></div></div></section>;
}
function NoticeBar() {
  const { notice: n, dismiss, setRole } = useStore();
  useEffect(() => { if (n?.kind !== "ok") return; const t = setTimeout(dismiss, 6000); return () => clearTimeout(t); }, [n, dismiss]);
  return <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center p-4">{n && <div data-testid="notice" data-kind={n.kind} className="pointer-events-auto flex max-w-xl flex-wrap items-center gap-3 rounded-lg bg-foreground px-4 py-3 text-[0.9375rem] text-background">
    <p className="min-w-0 flex-1 basis-60">{n.text}</p>
    {n.need && <Button size="sm" variant="secondary" onClick={() => setRole(n.need!)}>Switch to {ROLE_NAME[n.need]}</Button>}
    <button className="rounded-md p-2 hover:bg-white/15" aria-label="Close message" onClick={dismiss}><X className="size-4" /></button></div>}</div>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false); const s = useStore(); const path = usePathname();
  const here = NAV.flatMap((g) => g.items as readonly (readonly [string, string, unknown])[]).find(([h]) => h === path)?.[1] ?? "Home";
  const close = () => setOpen(false);
  return <div className="lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-4 focus:py-2 focus:text-background">Skip to content</a>
    <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r bg-card p-4 lg:block"><div className="mb-5 px-2"><Logo /><p className="mt-1 text-sm text-muted-foreground">Role: {ROLE_NAME[s.role]}</p></div><NavBody id="role-desktop" /></aside>
    <header className="sticky top-0 z-30 border-b bg-card lg:hidden"><div className="flex items-center justify-between gap-2 px-4 py-2"><Logo /><div className="flex items-center gap-2"><span className="text-right text-sm leading-tight text-muted-foreground"><span className="block">{here}</span><span className="block">{ROLE_NAME[s.role]}</span></span>
      <Button variant="outline" size="icon" className="size-10" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</Button></div></div>
      {open && <div id="mobile-menu" className="max-h-[calc(100dvh-3.75rem)] overflow-y-auto border-t p-4"><NavBody id="role-mobile" close={close} /></div>}</header>
    <div className="min-w-0"><Tour /><main id="main" tabIndex={-1} className="outline-none">{children}</main>
      <footer className="border-t"><p className="mx-auto max-w-6xl px-4 py-6 pb-24 text-sm text-muted-foreground sm:px-8">Demonstration with synthetic data and invented payers. Do not enter real patient information. Not medical advice. Submission is simulated; no payer is connected.</p></footer></div>
    <NoticeBar />
  </div>;
}
