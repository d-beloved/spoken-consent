import assert from "node:assert/strict";
import { test } from "node:test";
import { createVoice, voiceFromEnv } from "../src/engine.ts";

const AWS = "https://aws.test";
const MODAL = "https://modal.test";

/** Two pretend engines. `up` says which are awake; every call is written down. */
function engines({ up = { [AWS]: true, [MODAL]: true } as Record<string, boolean>, status = 200 } = {}) {
  const calls: string[] = [];
  const clock = { now: 0 };
  let wakes = 0;
  const voice = createVoice({
    url: `${AWS}/`, fallbackUrl: MODAL, token: "t".repeat(16),
    wake: async () => { wakes++; },
    now: () => clock.now,
    fetch: (async (input: string) => {
      const { origin, pathname } = new URL(input);
      calls.push(`${origin === AWS ? "aws" : "modal"} ${pathname}`);
      if (!up[origin]) throw new TypeError("no answer");
      return pathname === "/health" ? Response.json({ ok: true }) : Response.json({ text: " Mo gbà " }, { status });
    }) as typeof fetch,
  });
  return { voice, up, clock, calls, wakes: () => wakes };
}
const audio = new ArrayBuffer(8);

test("uses AWS when it is awake, and leaves Modal alone", async () => {
  const e = engines();
  assert.equal(await e.voice.transcribe(audio, "yo"), "Mo gbà");
  assert.deepEqual(e.calls, ["aws /health", "aws /transcribe"]);
  assert.equal(e.wakes(), 0);
});

test("Modal answers the first visitor while AWS wakes, then AWS takes over", async () => {
  const e = engines({ up: { [AWS]: false, [MODAL]: true } });
  assert.equal(await e.voice.transcribe(audio, "yo"), "Mo gbà");
  assert.deepEqual(e.calls, ["aws /health", "modal /transcribe"]);
  assert.equal(e.wakes(), 1);

  e.calls.length = 0;
  await e.voice.transcribe(audio, "yo"); // AWS is still booting: go straight to Modal, and don't ask again
  assert.deepEqual(e.calls, ["modal /transcribe"]);
  assert.equal(e.wakes(), 1);

  e.calls.length = 0;
  e.up[AWS] = true;
  e.clock.now += 3 * 60_000;
  await e.voice.transcribe(audio, "yo");
  assert.deepEqual(e.calls, ["aws /health", "aws /transcribe"]);
});

test("warming up wakes AWS and is ready as soon as Modal answers", async () => {
  const e = engines({ up: { [AWS]: false, [MODAL]: true } });
  assert.equal(await e.voice.warm(), true);
  assert.equal(e.wakes(), 1);
  e.up[MODAL] = false;
  assert.equal(await e.voice.warm(), false);
});

test("a broken recording is not sent to the second engine", async () => {
  const e = engines({ status: 422 });
  await assert.rejects(e.voice.transcribe(audio, "en"), /422/);
  assert.ok(!e.calls.some((c) => c.startsWith("modal")));
});

test("an AWS engine that fails mid-answer falls back to Modal", async () => {
  const e = engines({ status: 500 });
  await assert.rejects(e.voice.transcribe(audio, "en"), /500/); // both fail here: what matters is that Modal was tried
  assert.deepEqual(e.calls, ["aws /health", "aws /transcribe", "modal /transcribe"]);
  assert.equal(e.wakes(), 1);
});

test("one engine on its own works too", async () => {
  const up = { ready: true };
  const voice = createVoice({ url: MODAL, token: "x", fetch: (async () => { if (!up.ready) throw new TypeError("no answer"); return Response.json({ text: "yes" }); }) as typeof fetch });
  assert.equal(await voice.warm(), true);
  assert.equal(await voice.transcribe(audio, "en"), "yes");
  up.ready = false;
  assert.equal(await voice.warm(), false);
});

test("Pidgin goes to the engine's Nigerian English model", async () => {
  const asked: string[] = [];
  const voice = createVoice({ url: MODAL, token: "x", fetch: (async (url: string) => { asked.push(url.split("?")[1]); return Response.json({ text: "I gree" }); }) as unknown as typeof fetch });
  await voice.transcribe(audio, "pcm");
  assert.deepEqual(asked, ["lang=en"]);
});

test("without settings there is no voice", () => {
  assert.equal(voiceFromEnv({}), null);
  assert.ok(voiceFromEnv({ ENGINE_URL: AWS, ENGINE_TOKEN: "x" }));
});
