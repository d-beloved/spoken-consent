import assert from "node:assert/strict";
import { test } from "node:test";
import { start, step, type Session } from "../src/flow.ts";

/** Plays a whole conversation and returns every effect it had. */
function talk(replies: string[], hasRecord = false) {
  let { session } = start(hasRecord) as { session: Session };
  const effects: string[] = [];
  let say: string[] = [];
  for (const r of replies) {
    const next = step(session, r, hasRecord);
    session = next.session;
    say = next.say;
    if (next.effect !== "none") effects.push(next.effect);
    if (next.effect === "save") hasRecord = true;
    if (next.effect === "remove") hasRecord = false;
  }
  return { effects, say, stage: session.stage };
}

test("yes alone saves nothing until the person explains it back", () => {
  assert.deepEqual(talk(["I agree"]), { effects: [], say: ["check"], stage: "check" });
  assert.deepEqual(talk(["I agree", "people from my community"]).effects, ["save"]);
});
test("a no is final and saves nothing", () => {
  assert.deepEqual(talk(["No", "yes", "my community"]).effects, []);
  assert.deepEqual(talk(["No"]).say, ["refused"]);
});
test("a no during the understanding check also counts", () => {
  assert.deepEqual(talk(["yes", "No, I don't agree"]), { effects: [], say: ["refused"], stage: "done" });
});
test("three unclear answers end the conversation with nothing saved", () => {
  assert.deepEqual(talk(["hmm", "okay", "maybe"]), { effects: [], say: ["stopped"], stage: "done" });
});
test("failing the understanding check twice ends with nothing saved", () => {
  assert.deepEqual(talk(["yes", "the company"]).say, ["again", "explain", "check"]);
  assert.deepEqual(talk(["yes", "the company", "the government"]), { effects: [], say: ["stopped"], stage: "done" });
});
test("a question is never counted as an answer, however many are asked", () => {
  assert.equal(talk(["who?", "why?", "how?", "what for?"]).stage, "consent");
});
test("someone who agreed can leave at once, or when they come back", () => {
  assert.deepEqual(talk(["yes", "the council", "remove my data"]).effects, ["save", "remove"]);
  assert.deepEqual(talk(["Ẹ pa ọ̀rọ̀ mi rẹ́"], true), { effects: ["remove"], say: ["removed"], stage: "done" });
});
