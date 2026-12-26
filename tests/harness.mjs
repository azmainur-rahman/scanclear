// Tests the AI harness against a local stand-in model server. No real model is called.
// Usage: node tests/harness.mjs  (after "npx next build")
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const note = "Low back pain radiating to the left leg for 5 weeks. Completed 3 weeks of physical therapy with partial relief. Requesting lumbar MRI without contrast.";
const good = { cpt: "72148", icd10: "M54.16", therapy_days: 21, red_flag: null, implant: null, language: "en", missing_fields: [], evidence: [{ field: "cpt", quote: "lumbar MRI without contrast" }, { field: "icd10", quote: "Low back pain radiating to the left leg" }, { field: "therapy_days", quote: "3 weeks of physical therapy" }] };
const bad = { ...good, evidence: [...good.evidence.slice(0, 2), { field: "therapy_days", quote: "eight weeks of therapy" }] };
let replies = [], seen = [];
const model = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { seen.push(JSON.parse(b)); const r = replies.shift(); if (r === "hang") return; if (r === 500) { res.writeHead(500, { "content-type": "application/json" }); return res.end('{"type":"error","error":{"type":"api_error","message":"x"}}'); }
  res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason: r.stop ?? "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: r.stop ? [] : [{ type: "text", text: typeof r === "string" ? r : JSON.stringify(r) }] })); }); }).listen(3998);
const app = spawn("npx", ["next", "start", "-p", "3999"], { env: { ...process.env, ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: "http://localhost:3998" }, stdio: "ignore", detached: true });
const url = "http://localhost:3999/api/agent";
for (let i = 0; i < 60; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
const call = async (list, input = note, cookie = "") => { replies = [...list]; seen = []; const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ agent: "reader", input }) }); return r.json(); };
let code = 0;
try {
  let r = await call([good]); assert.ok(r.ok); assert.deepEqual(r.output, good); assert.equal(seen[0].model, "claude-opus-5-6"); assert.ok(seen[0].messages[0].content.includes("<data>"));
  r = await call([bad, good]); assert.ok(r.ok); assert.match(r.rejections[0], /quote not found/); assert.match(seen[1].messages[0].content, /rejected by the checker/);
  r = await call([bad, "not json"]); assert.equal(r.ok, false); assert.equal(r.rejections.length, 2); assert.equal(seen.length, 2);
  r = await call([{ stop: "refusal" }, 500]); assert.equal(r.ok, false); assert.match(r.rejections[0], /refusal/); assert.match(r.rejections[1], /model error 500/);
  r = await call([good], "x".repeat(3001)); assert.equal(r.reason, "input too long"); assert.equal(seen.length, 0);
  r = await call([good], note, "sc_ai=20"); assert.match(r.reason, /limit/); assert.equal(seen.length, 0);
  const t = Date.now(); r = await call(["hang", good]); assert.ok(r.ok); assert.match(r.rejections[0], /timed out after 15/); assert.ok(Date.now() - t < 20_000);
  console.log("harness: 7 of 7 passed");
} catch (e) { console.error("harness FAILED", e.message); code = 1; }
process.kill(-app.pid); model.close(); process.exit(code);
