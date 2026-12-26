import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminView } from "@/components/views/admin";
export const metadata: Metadata = { title: "Payer rules" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading payer rules...</p>}><AdminView /></Suspense>; }
