"use client";
import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { slicePath } from "@/lib/brain";
import { cn } from "@/lib/utils";

const Scene = dynamic(() => import("./brain-scene"), { ssr: false });
const LABELS = ["Note read", "Rules checked", "Clinician decides"];
function Slice() {
  return <svg viewBox="-110 -125 220 250" className="h-full w-full" role="img" aria-label="Drawing of a brain scan slice"><g fill="none" stroke="#5fc9bd" strokeWidth="1.4">{([1, -1] as const).flatMap((s) => [1, 0.8, 0.58, 0.34].map((k) => <path key={`${s}${k}`} d={slicePath(s, k)} opacity={0.35 + k * 0.6} />))}</g><path d="M-104 8H104" stroke="#d8fff8" strokeWidth="1.5" /></svg>;
}
class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { bad: boolean }> {
  state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } render() { return this.state.bad ? this.props.fallback : this.props.children; }
}
/** Loads after the text, pauses off screen, and stays a still drawing without WebGL or with reduced motion. */
export function BrainHero() {
  const box = useRef<HTMLDivElement>(null); const [mode, setMode] = useState<null | number>(null); const [visible, setVisible] = useState(true); const [step, setStep] = useState(2); const [ready, setReady] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = () => { try { const c = document.createElement("canvas"); const gl = c.getContext("webgl2"); if (!gl) return; gl.getExtension("WEBGL_lose_context")?.loseContext(); setMode(innerWidth < 768 ? 2000 : 6000); } catch { /* still drawing stays */ } };
    const t = setTimeout(start, 600);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting)); if (box.current) io.observe(box.current);
    return () => { clearTimeout(t); io.disconnect(); };
  }, []);
  const still = <div className="flex h-full items-center justify-center p-10"><Slice /></div>;
  return <div ref={box} className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#0d2422] text-white lg:aspect-[5/6]" data-hero={ready ? "3d" : "still"}>
    <div className="absolute inset-0 bottom-14">{mode && <Guard fallback={still}><Scene count={mode} running={visible} onStep={(n) => { setReady(true); setStep(n); }} /></Guard>}{!ready && <div className="absolute inset-0">{still}</div>}</div>
    <ol className="absolute inset-x-0 bottom-0 grid h-14 grid-cols-3 border-t border-white/15 text-center text-sm">{LABELS.map((l, i) => <li key={l} className={cn("flex items-center justify-center px-1 transition-colors duration-150", i <= step ? "text-white" : "text-white/60", i === step && "font-semibold")}>{l}</li>)}</ol></div>;
}
