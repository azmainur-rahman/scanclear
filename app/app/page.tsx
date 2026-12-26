import type { Metadata } from "next";
import { Suspense } from "react";
import { QueueView } from "@/components/views/queue";
export const metadata: Metadata = { title: "Work queue" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading work queue...</p>}><QueueView /></Suspense>; }
