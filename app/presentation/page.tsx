import type { Metadata } from "next";
import { Suspense } from "react";
import { PresentationView } from "@/components/views/presentation";
export const metadata: Metadata = { title: "Presentation" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading presentation...</p>}><PresentationView /></Suspense>; }
