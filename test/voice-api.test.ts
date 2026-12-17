import assert from "node:assert/strict";
import { test } from "node:test";
import { EngineError, type Voice } from "../src/engine.ts";
import { createVoiceApi } from "../src/voice-api.ts";

const voice: Voice = { warm: async () => true, transcribe: async () => "I agree" };
const post = (path: string, { origin = "https://demo.test", type = "audio/webm", bytes = 10, ip = "1.1.1.1" } = {}) =>
  new Request(`https://demo.test/api/${path}`, {
    method: "POST", body: new Uint8Array(bytes),
    headers: { host: "demo.test", "content-type": type, "x-forwarded-for": ip, ...(origin ? { origin } : {}) },
  });

test("turns a recording from this page into text", async () => {
  const res = await createVoiceApi(voice).hear(post("hear?lang=yo"));
  assert.deepEqual([res.status, await res.json()], [200, { heard: "I agree" }]);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("refuses other websites, other files, other languages and long recordings", async () => {
  const { hear, wake } = createVoiceApi(voice);
  assert.equal((await hear(post("hear?lang=yo", { origin: "https://elsewhere.test" }))).status, 403);
  assert.equal((await hear(post("hear?lang=yo", { origin: "" }))).status, 403);
  assert.equal((await hear(post("hear?lang=yo", { origin: "null" }))).status, 403);
  assert.equal((await wake(post("voice", { origin: "https://elsewhere.test" }))).status, 403);
  assert.equal((await hear(post("hear?lang=yo", { type: "text/html" }))).status, 415);
  assert.equal((await hear(post("hear?lang=__proto__"))).status, 400);
  assert.equal((await hear(post("hear?lang=yo", { bytes: 1_000_001 }))).status, 413);
});

test("one visitor can't use the voice without end, and doesn't block anyone else", async () => {
  const clock = { now: 0 };
  const { hear } = createVoiceApi(voice, () => clock.now);
  for (let i = 0; i < 30; i++) assert.equal((await hear(post("hear?lang=en"))).status, 200);
  assert.equal((await hear(post("hear?lang=en"))).status, 429);
  assert.equal((await hear(post("hear?lang=en", { ip: "2.2.2.2" }))).status, 200);
  clock.now += 11 * 60_000;
  assert.equal((await hear(post("hear?lang=en"))).status, 200);
});

test("says what to do when the voice fails, without leaking why", async () => {
  const failing = (e: Error) => createVoiceApi({ ...voice, transcribe: async () => { throw e; } }).hear(post("hear?lang=en"));
  assert.equal((await failing(new EngineError("/transcribe", 422))).status, 422);
  const down = await failing(new Error("connect ECONNREFUSED 10.0.0.1"));
  assert.equal(down.status, 502);
  assert.ok(!(await down.text()).includes("10.0.0.1"));
  assert.equal((await createVoiceApi(null).wake(post("voice"))).status, 503);
});
