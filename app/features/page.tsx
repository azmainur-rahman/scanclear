import type { Metadata } from "next";
import { Suspense } from "react";
import { FeaturesView } from "@/components/views/features";
export const metadata: Metadata = { title: "Features" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading features...</p>}><FeaturesView /></Suspense>; }
