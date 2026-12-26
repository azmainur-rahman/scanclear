import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewView } from "@/components/views/review";
export const metadata: Metadata = { title: "Clinician review" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading clinician review...</p>}><ReviewView /></Suspense>; }
