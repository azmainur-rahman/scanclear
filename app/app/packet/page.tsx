import type { Metadata } from "next";
import { Suspense } from "react";
import { PacketView } from "@/components/views/packet";
export const metadata: Metadata = { title: "Payer packet" };
export default function Page() { return <Suspense fallback={<p role="status" className="p-8 text-muted-foreground">Loading payer packet...</p>}><PacketView /></Suspense>; }
