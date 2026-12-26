"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ROLE_NAME, useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
export function Enter({ role, to }: { role: Role; to: string }) {
  const { db, deleted, setRole } = useStore(); const router = useRouter();
  const waiting = !db && !deleted, set = !db || (db.role_chosen && db.role === role);
  useEffect(() => { if (waiting) return; if (!set) setRole(role); else router.replace(to); }, [waiting, set, setRole, role, to, router]);
  return <div className="p-8" role="status"><h1>Opening the {ROLE_NAME[role]} demo</h1><p className="mt-2 text-muted-foreground">Preparing your own copy of the sample data. If nothing happens, <a className="tlink" href={to}>continue here</a>.</p></div>;
}
