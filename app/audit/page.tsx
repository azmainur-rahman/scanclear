import type { Metadata } from "next";
import { Suspense } from "react";
import { AuditView } from "@/components/views/audit";
export const metadata: Metadata = { title: "Audit and tests" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading audit and tests...</p>}><AuditView /></Suspense>; }
