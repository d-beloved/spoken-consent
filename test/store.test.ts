import assert from "node:assert/strict";
import { test } from "node:test";
import { makeReceipt, permits } from "../src/receipt.ts";
import { RuleError, Store } from "../src/store.ts";

const YES = { youth: "yes", lived_experience: "yes", health_worker: "no" } as const;
const NO = { youth: "yes", lived_experience: "no", health_worker: "no" } as const;
const WORDS = "I said this, and only this.";

/** A visitor's browser: the store, plus what it has saved. */
function visitor(saved: string | null = null) {
  const clock = { now: new Date("2026-12-16T09:00:00Z") };
  const disk = { text: saved ?? "" };
  const store = new Store({ saved, save: (s) => { disk.text = s; }, now: () => new Date(clock.now) });
  return { store, clock, disk };
}
function withPerson() {
  const v = visitor();
  return { ...v, person: v.store.addPerson("Sade", WORDS).id };
}
const notes = (records: { note: string }[]) => records.map((r) => r.note);
const request = (store: Store, id: string) => store.requests().find((r) => r.id === id)!;

test("two visitors never see each other's people, words or decisions", () => {
  const a = withPerson();
  const b = visitor();
  a.store.save(a.person, "en");
  a.store.decide("r1", YES, "Only visitor A said this", "Results explained at a meeting");
  assert.ok(!b.disk.text.includes(WORDS));
  assert.equal(request(b.store, "r1").status, "waiting");
  assert.deepEqual(b.store.log(), []);
});

test("visitors are dealt different people", () => {
  const casts = new Set(Array.from({ length: 30 }, () => visitor().store.people().map((p) => p.name).sort().join()));
  assert.ok(casts.size > 5, `only ${casts.size} different casts in 30 visits`);
});

test("a visitor's copy survives a reload, and a broken one starts fresh", () => {
  const { store, disk, person } = withPerson();
  store.save(person, "yo");
  assert.equal(visitor(disk.text).store.recordOf(person)!.note, WORDS);
  assert.equal(visitor("{not json").store.people().length, 2);
  assert.equal(visitor('{"version":99}').store.people().length, 2);
});

test("a new person never pushes out someone whose record is kept", () => {
  const { store, person } = withPerson();
  store.save(person, "en");
  for (let i = 0; i < 6; i++) store.addPerson(`Person ${i}`, "Made up");
  assert.equal(store.people().length, 4);
  assert.ok(store.recordOf(person));
  assert.ok(store.people().some((p) => p.id === person));
  assert.throws(() => store.addPerson("  ", "words"), RuleError);
});

test("nothing is shared without the council's approval", () => {
  const { store } = visitor();
  assert.throws(() => store.share("r1"), RuleError);
  store.decide("r1", NO, "No benefit to us");
  assert.throws(() => store.share("r1"), RuleError);
});

test("the council cannot override a person's own no", () => {
  const { store, person } = withPerson();
  store.save(person, "yo");
  store.decide("r2", YES, "They offered money", "Results explained at a meeting");
  assert.throws(() => store.share("r2"), RuleError);
  const r2 = request(store, "r2");
  assert.deepEqual([r2.ready, r2.held_back, r2.holds.length], [0, 6, 0]);
});

test("what is shared carries each person's terms and nothing that identifies them", () => {
  const { store, person } = withPerson();
  store.save(person, "yo");
  store.decide("r1", YES, "Results come back to us", "Results explained at a meeting");
  const records = store.share("r1");
  assert.ok(notes(records).includes(WORDS));
  for (const r of [...records, ...request(store, "r1").holds]) {
    assert.deepEqual(Object.keys(r).sort(), ["note", "receipt", "record_id"]);
    assert.ok(r.receipt.banned_uses.includes("commercial_ai_training"));
  }
});

test("expired consent is held back", () => {
  const { store, clock } = visitor();
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  assert.equal(store.share("r1").length, 4);
  assert.equal(request(store, "r1").held_back, 1); // the earlier record from two years ago
  store.decide("r3", YES, "Useful", "Results explained at a meeting");
  clock.now = new Date("2027-12-16T09:00:00Z");
  assert.throws(() => store.share("r3"), RuleError);
});

test("a use nobody asked about is not allowed", () => {
  const now = new Date("2026-12-16");
  const receipt = { ...makeReceipt("en", now), banned_uses: [] };
  assert.equal(permits(receipt, "advertising", now), false);
});

test("each record goes to a group once, and a later yes can still be shared", () => {
  const { store, person } = withPerson();
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  store.share("r1");
  assert.equal(request(store, "r1").ready, 0);
  assert.throws(() => store.share("r1"), RuleError);
  store.save(person, "yo");
  assert.equal(request(store, "r1").ready, 1);
  assert.throws(() => store.share("r1"), /promise/); // they haven't given back what they promised
  store.promiseKept("r1");
  assert.deepEqual(notes(store.share("r1")), [WORDS]);
  assert.equal(request(store, "r1").holds.length, 5);
});

test("withdrawal erases the words from everything saved, stops future sharing and recalls copies", () => {
  const { store, disk, person } = withPerson();
  store.save(person, "yo");
  const id = store.recordOf(person)!.record_id;
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  store.share("r1");
  assert.ok(disk.text.includes(WORDS));
  assert.throws(() => store.confirmDeleted("r1", id), RuleError); // not withdrawn, so nothing to delete

  assert.equal(store.withdraw(person), true);
  assert.equal(store.recordOf(person), null);
  assert.ok(!disk.text.includes(WORDS), "the words must be gone from what is saved");
  store.decide("r3", YES, "Useful", "Results explained at a meeting");
  assert.ok(!notes(store.share("r3")).includes(WORDS));
  assert.deepEqual(request(store, "r1").recalled, [{ record_id: id, day: "2026-12-16" }]);
  assert.ok(!request(store, "r1").holds.some((r) => r.record_id === id));
  assert.equal(store.withdraw(person), false);
  assert.throws(() => store.save(person, "yo"), RuleError);

  store.confirmDeleted("r1", id);
  assert.deepEqual([request(store, "r1").recalled, request(store, "r1").deleted], [[], 1]);
  assert.throws(() => store.confirmDeleted("r1", id), RuleError);
  assert.ok(!disk.text.includes(id), "nothing is left of the record, not even its number");
});

test("the public log never points to a person", () => {
  const { store, person } = withPerson();
  store.save(person, "yo");
  const { record_id, receipt } = store.recordOf(person)!;
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  store.share("r1");
  store.withdraw(person);
  store.confirmDeleted("r1", record_id);
  const log = JSON.stringify(store.log());
  for (const secret of [record_id, receipt.receipt_id, person, "Sade", WORDS]) assert.ok(!log.includes(secret), secret);
});

test("two of the three seats must say yes, and every seat must vote", () => {
  const { store } = visitor();
  assert.throws(() => store.decide("r1", { youth: "yes", lived_experience: "yes" }, "Useful", "Results"), RuleError);
  store.decide("r1", NO, "Only one of us wants this");
  assert.equal(request(store, "r1").status, "refused");
  store.decide("r3", YES, "Useful", "A health worker visits every month");
  assert.equal(request(store, "r3").status, "approved");
  assert.match(store.log()[0].entry, /2 yes, 1 no/);
});

test("a yes must name what the community gets back, and it is owed until the council says it came", () => {
  const { store } = visitor();
  assert.throws(() => store.decide("r1", YES, "Useful"), /gets back/);
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  assert.throws(() => store.promiseKept("r1"), RuleError); // nothing shared yet, so nothing is owed
  store.share("r1");
  assert.equal(request(store, "r1").promise_status, "owed");
  store.promiseKept("r1");
  assert.equal(request(store, "r1").promise_status, "kept");
  assert.throws(() => store.promiseKept("r1"), RuleError);
});

test("a council decision needs a reason and is made once", () => {
  const { store } = visitor();
  assert.throws(() => store.decide("r1", YES, "  ", "Results explained at a meeting"), RuleError);
  store.decide("r1", YES, "Useful", "Results explained at a meeting");
  assert.throws(() => store.decide("r1", NO, "Changed our minds"), RuleError);
});
