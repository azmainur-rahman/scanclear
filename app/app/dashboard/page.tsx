import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardView } from "@/components/views/dashboard";
export const metadata: Metadata = { title: "Deadlines" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading deadlines...</p>}><DashboardView /></Suspense>; }
