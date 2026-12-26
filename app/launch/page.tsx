import type { Metadata } from "next";
import { Suspense } from "react";
import { LaunchView } from "@/components/views/launch";
export const metadata: Metadata = { title: "Launch kit" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading launch kit...</p>}><LaunchView /></Suspense>; }
