import type { Metadata } from "next";
import { Suspense } from "react";
import { DenialsView } from "@/components/views/denials";
export const metadata: Metadata = { title: "Denials" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading denials...</p>}><DenialsView /></Suspense>; }
