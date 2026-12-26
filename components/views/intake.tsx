"use client";
import { useId, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { EngineBadge, NoteView, Page, StatusBadge, SyntheticOnly, WithData, useSelected } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { useStore, type Editable } from "@/lib/store";
import { CPT, DOC_LABEL, FIELD_LABEL, ICD, requiredDocs } from "@/lib/rules";
import { IMPLANTS, RED_FLAGS } from "@/lib/agents";
import type { DB } from "@/lib/db";
import type { Engine, PARequest, ReaderOutput } from "@/lib/types";

type Form = Record<"label" | "member_id" | "patient_alias" | "payer_id" | "cpt" | "icd10" | "service_date" | "setting" | "urgency" | "note_text" | "note_date" | "therapy_days" | "red_flag" | "implant" | "egfr", string>;
const day = (s: string) => s.slice(0, 10);
const toForm = (r?: PARequest): Form => r ? { label: r.label, member_id: r.member_id, patient_alias: r.patient_alias, payer_id: r.payer_id, cpt: r.cpt, icd10: r.icd10, service_date: day(r.service_date), setting: r.setting, urgency: r.urgency, note_text: r.note_text, note_date: day(r.note_date), therapy_days: r.therapy_days?.toString() ?? "", red_flag: r.red_flag ?? "", implant: r.implant ?? "", egfr: r.egfr?.toString() ?? "" }
  : { label: "New MRI request", member_id: `DEMO-4${Math.floor(Math.random() * 900 + 100)}`, patient_alias: "Patient (synthetic)", payer_id: "lonestar", cpt: "", icd10: "", service_date: day(new Date(Date.now() + 7 * 864e5).toISOString()), setting: "outpatient", urgency: "standard", note_text: "", note_date: day(new Date().toISOString()), therapy_days: "", red_flag: "", implant: "", egfr: "" };
const iso = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toISOString() : "");

export function IntakeView() {
  return <Page title="Intake" intro="Choose a sample or paste a synthetic note. The reader finds the fields a payer asks for and shows the exact words behind each one."><WithData>{(db) => <Keyed db={db} />}</WithData></Page>;
}
/** Next.js keeps visited pages alive, so a new ?id= starts a new picker. */
function Keyed({ db }: { db: DB }) { const q = useSearchParams().get("id"); return <Picker key={q ?? ""} db={db} />; }
function Picker({ db }: { db: DB }) {
  const isNewUrl = useSearchParams().get("id") === "new";
  const pid = useId();
  const [fresh, setFresh] = useState(isNewUrl);
  const list = db.requests.filter((r) => !["Q", "X"].includes(r.id[0]));
  const [id, setId] = useSelected(db, list);
  const r = fresh ? undefined : list.find((x) => x.id === id);
  return <><div className="mb-6 w-full max-w-md"><label htmlFor={pid} className="mb-1 block font-medium">Sample or saved request</label><NativeSelect id={pid} data-testid="picker" className="w-full" value={r?.id ?? "new"} onChange={(e) => { if (e.target.value === "new") setFresh(true); else { setFresh(false); setId(e.target.value); } }}>{list.map((x) => <NativeSelectOption key={x.id} value={x.id}>{x.id}: {x.label}</NativeSelectOption>)}<NativeSelectOption value="new">New request</NativeSelectOption></NativeSelect></div>
    <Editor key={r?.id ?? "new"} db={db} r={r} onSaved={(x) => { setFresh(false); setId(x); }} /></>;
}
function Editor({ db, r, onSaved }: { db: DB; r?: PARequest; onSaved: (id: string) => void }) {
  const s = useStore(); const router = useRouter();
  const saved = r ? db.readings[r.id] : undefined;
  const [f, setF] = useState<Form>(() => toForm(r));
  const [read, setRead] = useState<{ output: ReaderOutput; engine: Engine; note: string } | null>(saved && saved.note === r?.note_text ? saved : null);
  const [active, setActive] = useState(true); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const locked = Boolean(r) && !["DRAFT", "NEEDS_FIX", "ESCALATED"].includes(r!.status);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const dirty = !r || JSON.stringify(f) !== JSON.stringify(toForm(r));
  const patch = (): Editable => ({ label: f.label.trim() || "MRI request", member_id: f.member_id.trim(), patient_alias: f.patient_alias.trim(), payer_id: f.payer_id, cpt: f.cpt, icd10: f.icd10.trim().toUpperCase(), service_date: r && day(r.service_date) === f.service_date ? r.service_date : iso(f.service_date), setting: f.setting as Editable["setting"], urgency: f.urgency as Editable["urgency"], note_text: f.note_text, note_date: r && day(r.note_date) === f.note_date ? r.note_date : iso(f.note_date) || new Date().toISOString(), therapy_days: f.therapy_days === "" ? null : Number(f.therapy_days), red_flag: f.red_flag || null, implant: f.implant || null, egfr: f.egfr === "" ? null : Number(f.egfr) });
  async function doRead() {
    if (f.note_text.trim().length < 20) { setErr("Enter a note of at least 20 characters, or choose a sample."); return; }
    setErr(""); setBusy(true); const x = await s.readNoteFor(r?.id ?? "new", f.note_text); setBusy(false);
    if (x) setRead({ ...x, note: f.note_text });
  }
  const useFields = () => { const o = read!.output; setF((x) => ({ ...x, cpt: o.cpt ?? "", icd10: o.icd10 ?? "", therapy_days: o.therapy_days?.toString() ?? "", red_flag: o.red_flag ?? "", implant: o.implant ?? "" })); s.say("Fields copied into the request form. Review them, then save."); };
  const save = () => { const id = s.saveRequest(r?.id ?? null, patch(), active); if (id) { s.say(`${id} saved as a draft.`); onSaved(id); } return id; };
  async function doCheck() { let id = r?.id ?? null; if (dirty && !locked) id = save(); if (!id) return; setBusy(true); const ok = await s.check(id); setBusy(false); if (ok) router.push(`/app/check?id=${id}`); }
  const current = read && read.note === f.note_text ? read : null;
  return <div className="grid items-start gap-6 lg:grid-cols-2">
    <section className="panel p-5 sm:p-6" aria-labelledby="note-h"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="note-h">Clinical note</h2>{r && <StatusBadge status={r.status} />}</div>
      <label htmlFor="note" className="sr-only">Clinical note text</label><Textarea id="note" className="min-h-64 leading-7" maxLength={3000} value={f.note_text} readOnly={locked} onChange={set("note_text")} aria-describedby="note-help" placeholder="Paste a synthetic note in English or Spanish." />
      <div id="note-help" className="mt-2 flex flex-wrap justify-between gap-2"><SyntheticOnly /><span className="num text-sm text-muted-foreground">{f.note_text.length} of 3,000</span></div>
      {err && <p role="alert" className="mt-3 rounded-md bg-amber-soft px-3 py-2 text-amber-ink">{err}</p>}
      <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => void doRead()} disabled={busy}>{busy ? "Working..." : "Read note"}</Button><Button variant="outline" onClick={() => void doCheck()} disabled={busy}>{dirty && !locked ? "Save and check request" : "Check request"}</Button></div>
      {locked && <div className="mt-4 rounded-md bg-muted p-3 text-[0.9375rem]"><p>{r!.id} is {r!.status.toLowerCase()} and can no longer be edited.</p><Button className="mt-2" size="sm" variant="outline" onClick={() => { const id = s.copyAsDraft(r!.id); if (id) onSaved(id); }}>Copy as new draft</Button></div>}
    </section>
    <section className="panel p-5 sm:p-6" aria-labelledby="read-h" aria-live="polite"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="read-h">What the note says</h2>{current && <EngineBadge engine={current.engine} />}</div>
      {!current ? <p className="text-muted-foreground">{busy ? "Reading the note..." : "Click \"Read note\" to extract the diagnosis, CPT code, therapy days, red flags and implants."}</p> : <Reading db={db} r={r} o={current.output} note={current.note} setting={f.setting} onUse={locked ? undefined : useFields} />}
    </section>
    <details className="panel p-5 sm:p-6 lg:col-span-2" open={!r}><summary className="cursor-pointer font-semibold">Request details</summary>
      <fieldset disabled={locked} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Text id="label" label="Short description" f={f} set={set} max={80} /><Text id="patient_alias" label="Patient alias" f={f} set={set} max={40} /><Text id="member_id" label="Member ID" f={f} set={set} max={30} />
        <Pick id="payer_id" label="Payer" f={f} set={set} options={db.payers.map((p) => [p.id, p.name])} />
        <Pick id="cpt" label="CPT code" f={f} set={set} options={[["", "Not set"], ...Object.entries(CPT).map(([k, v]) => [k, `${k}: ${v.name}`])]} /><Text id="icd10" label="ICD-10 code" f={f} set={set} max={8} hint={ICD[f.icd10]} />
        <Text id="service_date" label="Date of service" f={f} set={set} type="date" /><Text id="note_date" label="Note date" f={f} set={set} type="date" /><Text id="therapy_days" label="Conservative therapy (days)" f={f} set={set} type="number" />
        <Pick id="red_flag" label="Red flag" f={f} set={set} options={[["", "None"], ...RED_FLAGS.map((x) => [x, x])]} /><Pick id="implant" label="Implant" f={f} set={set} options={[["", "None"], ...IMPLANTS.map((x) => [x, x])]} /><Text id="egfr" label="eGFR (kidney function)" f={f} set={set} type="number" />
        <Pick id="setting" label="Setting" f={f} set={set} options={[["outpatient", "Outpatient"], ["emergency", "Emergency department"]]} />
      </fieldset>
      {!r && <label className="mt-4 flex w-fit cursor-pointer items-center gap-2"><Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} />Demo coverage is active for this member</label>}
      <div className="mt-5 flex flex-wrap items-center gap-3">{!locked && <Button variant="outline" onClick={save} disabled={!dirty}>Save request</Button>}<SyntheticOnly /></div>
    </details>
  </div>;
}
type FP = { id: keyof Form; label: string; f: Form; set: (k: keyof Form) => (e: { target: { value: string } }) => void };
const Text = ({ id, label, f, set, max, type = "text", hint }: FP & { max?: number; type?: string; hint?: string }) => <div><label htmlFor={id} className="mb-1 block text-[0.9375rem] font-medium">{label}</label><Input id={id} type={type} maxLength={max} min={type === "number" ? 0 : undefined} value={f[id]} onChange={set(id)} />{hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}</div>;
const Pick = ({ id, label, f, set, options }: FP & { options: string[][] }) => <div><label htmlFor={id} className="mb-1 block text-[0.9375rem] font-medium">{label}</label><NativeSelect id={id} className="w-full" value={f[id]} onChange={set(id)}>{options.map(([v, t]) => <NativeSelectOption key={v} value={v}>{t}</NativeSelectOption>)}</NativeSelect></div>;

function Reading({ db, r, o, note, setting, onUse }: { db: DB; r?: PARequest; o: ReaderOutput; note: string; setting: string; onUse?: () => void }) {
  const q = (field: string) => o.evidence.find((e) => e.field === field)?.quote;
  const rows: [string, string, string | null][] = [
    ["Diagnosis", o.icd10 ? `${o.icd10} ${ICD[o.icd10] ?? ""}` : "", "icd10"], ["CPT", o.cpt ? `${o.cpt} ${CPT[o.cpt]?.name ?? ""}` : "", "cpt"],
    ["Therapy days", o.therapy_days === null ? "" : String(o.therapy_days), "therapy_days"], ["Red flag", o.red_flag ?? "None found", "red_flag"], ["Implant", o.implant ?? "None found", "implant"], ["Language", o.language === "es" ? "Spanish" : "English", null],
  ];
  const needTherapy = o.missing_fields.includes("therapy_days");
  const docs = setting === "emergency" || !o.cpt ? [] : requiredDocs({ cpt: o.cpt, icd10: o.icd10 ?? "" } as PARequest).filter((t) => !(t === "therapy_record" && o.red_flag) && t !== "clinical_note" && !db.documents.some((d) => d.request_id === r?.id && d.type === t && d.present));
  return <><dl className="divide-y">{rows.map(([label, value, field]) => <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 py-3" data-testid={`field-${label.toLowerCase().replace(" ", "-")}`}><dt className="text-muted-foreground">{label}</dt><dd><span className="num font-semibold">{value || (label === "Therapy days" && !needTherapy ? "Not stated, not required" : "Not found in the note")}</span>{field && q(field) && <q className="mt-0.5 block text-[0.9375rem]">{q(field)}</q>}</dd></div>)}</dl>
    <h3 className="mt-4">Missing items</h3>{docs.length + o.missing_fields.length === 0 ? <p className="mt-1">Nothing is missing.</p> : <ul className="mt-2 space-y-2" data-testid="missing">{o.missing_fields.map((m) => <li key={m} className="rounded-md bg-amber-soft px-3 py-2 text-amber-ink"><strong>{FIELD_LABEL[m]}</strong> is not clear in the note. Enter the exact value in the request details.</li>)}{docs.map((d) => <li key={d} className="rounded-md bg-amber-soft px-3 py-2 text-amber-ink"><strong>{DOC_LABEL[d]}</strong> is not attached.{d === "therapy_record" && q("therapy_days") && <> The note only says <q>{q("therapy_days")}</q>.</>}</li>)}</ul>}
    <details className="mt-4"><summary className="cursor-pointer font-medium text-primary">See the quotes in the note</summary><div className="mt-3"><NoteView note={note} evidence={o.evidence} lang={o.language} /></div></details>
    {onUse && <Button variant="outline" size="sm" className="mt-4" onClick={onUse}>Use these fields in the request</Button>}</>;
}
