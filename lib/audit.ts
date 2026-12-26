import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { AuditEntry } from "./types";

export const GENESIS = "0".repeat(64);
type Content = Omit<AuditEntry, "hash">;
/** SHA-256 over the entry's content plus the previous entry's hash. */
export function hashEntry(e: Content): string {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([e.seq, e.id, e.actor_role, e.action, e.entity, e.entity_id, e.before, e.after, e.time, e.prev_hash]))));
}
export function appendEntry(log: AuditEntry[], x: { actor_role: string; action: string; entity: string; entity_id: string; before?: string; after?: string; time?: string }): AuditEntry {
  const prev = log.at(-1);
  const seq = (prev?.seq ?? 0) + 1;
  const time = x.time ?? new Date().toISOString();
  const content: Content = { id: `L${seq}`, created_at: time, seq, actor_role: x.actor_role, action: x.action, entity: x.entity, entity_id: x.entity_id, before: x.before ?? "", after: x.after ?? "", time, prev_hash: prev?.hash ?? GENESIS };
  const e = { ...content, hash: hashEntry(content) };
  log.push(e);
  return e;
}
/** Returns the first broken entry number, or null if the chain is intact. */
export function verifyChain(log: AuditEntry[]): number | null {
  let prev = GENESIS;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.seq !== i + 1 || e.prev_hash !== prev || hashEntry(e) !== e.hash) return i + 1;
    prev = e.hash;
  }
  return null;
}
