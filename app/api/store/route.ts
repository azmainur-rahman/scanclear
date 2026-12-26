import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";

/** Server route for the visitor's copy. Every query is filtered by a random visitor ID held in an httpOnly cookie. */
const COOKIE = "sc_visitor";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TABLES = ["requests", "payers", "coverage", "documents", "rules", "decisions", "denials", "audit_log", "eval_cases"];
const MAX_BYTES = 1_000_000;

async function rpc(fn: string, body: object) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SCANCLEAR_DB_TOKEN: token } = process.env;
  if (!url || !key || !token) throw new Error("not configured");
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ p_token: token, ...body }), signal: AbortSignal.timeout(6000), cache: "no-store",
  });
  if (!res.ok) throw new Error(`database ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
async function visitor() {
  const v = (await cookies()).get(COOKIE)?.value;
  return v && UUID.test(v) ? v : null;
}
const offline = () => Response.json({ storage: "browser" }, { status: 200 });

export async function GET() {
  const id = await visitor();
  if (!id) return Response.json({ storage: "none", data: null });
  try { return Response.json({ storage: "supabase", data: await rpc("sc_load", { p_visitor: id }) }); } catch { return offline(); }
}

export async function PUT(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "Too much data" }, { status: 413 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (typeof body !== "object" || body === null || typeof body.meta !== "object" || !TABLES.every((t) => Array.isArray(body[t]) && (body[t] as unknown[]).length <= 2000)) {
    return Response.json({ error: "Invalid shape" }, { status: 400 });
  }
  const jar = await cookies();
  const id = (await visitor()) ?? randomUUID();
  const payload = Object.fromEntries(["meta", ...TABLES].map((k) => [k, body[k]]));
  try {
    await rpc("sc_save", { p_visitor: id, p_payload: payload });
    jar.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return Response.json({ storage: "supabase" });
  } catch { return offline(); }
}

export async function DELETE() {
  const id = await visitor();
  if (!id) return Response.json({ storage: "none" });
  try {
    await rpc("sc_delete", { p_visitor: id });
    (await cookies()).delete(COOKIE);
    return Response.json({ storage: "deleted" });
  } catch { return Response.json({ error: "Could not delete the database copy" }, { status: 502 }); }
}
