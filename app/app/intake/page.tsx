import type { Metadata } from "next";
import { Suspense } from "react";
import { IntakeView } from "@/components/views/intake";
export const metadata: Metadata = { title: "Intake" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading intake...</p>}><IntakeView /></Suspense>; }
