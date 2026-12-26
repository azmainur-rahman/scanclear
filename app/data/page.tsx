import type { Metadata } from "next";
import { Suspense } from "react";
import { DataView } from "@/components/views/data";
export const metadata: Metadata = { title: "Data" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading data...</p>}><DataView /></Suspense>; }
