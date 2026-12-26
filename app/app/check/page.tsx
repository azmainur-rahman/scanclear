import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckView } from "@/components/views/check";
export const metadata: Metadata = { title: "Check request" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading check request...</p>}><CheckView /></Suspense>; }
