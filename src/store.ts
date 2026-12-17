/**
 * One visitor's private copy of the demo. It runs in their browser and is saved only there, so no visitor can see
 * another's people, words or decisions, and the server has nothing to leak.
 */
import { makeReceipt, permits, type Purpose, type Receipt } from "./receipt.ts";
import type { Lang } from "./script.ts";
import { EARLIER_NOTES, PEOPLE, REQUESTS, SEATS, VOTES_NEEDED } from "./synthetic.ts";

export interface Person {
  id: string;
  name: string;
  note: string | null; // null once they have left: their words are gone from here too
  left: boolean;
}
export interface RecordRow { record_id: string; note: string; receipt: Receipt }
export interface RequestRow {
  id: string; who: string; title: string; purpose: Purpose;
  status: "waiting" | "approved" | "refused"; reason: string | null;
  votes: Votes | null;
  promise: string | null; // what the community gets back, agreed before anything is shared
  promise_status: "none" | "owed" | "kept"; // owed from the moment the first records are shared
  deleted: number; // copies this group has confirmed deleting
}
export type Votes = Record<(typeof SEATS)[number]["id"], "yes" | "no">;
export interface Sharing {
  holds: RecordRow[]; // what this group has received and may still keep
  recalled: { record_id: string; day: string }[]; // copies it must delete, because the person withdrew
  ready: number; // allowed by each person's terms, and not shared yet
  held_back: number;
}
interface State {
  version: 2;
  people: Person[];
  records: (RecordRow & { person: string | null })[];
  requests: RequestRow[];
  deliveries: { request_id: string; record_id: string; day: string; recalled: boolean }[];
  log: { day: string; entry: string }[];
}
interface Options {
  saved?: string | null; // what `save` was last given
  save?: (state: string) => void;
  now?: () => Date;
  random?: () => number;
}

export class RuleError extends Error {}

const MAX_PEOPLE = 4;

export class Store {
  #state: State;
  #save: (state: string) => void;
  #now: () => Date;
  #random: () => number;

  constructor({ saved = null, save = () => {}, now = () => new Date(), random = Math.random }: Options = {}) {
    this.#save = save;
    this.#now = now;
    this.#random = random;
    this.#state = read(saved) ?? this.#deal();
    this.#commit();
  }

  reset() {
    this.#state = this.#deal();
    this.#commit();
  }

  #commit() {
    this.#save(JSON.stringify(this.#state));
  }

  #shuffled<T>(items: readonly T[]): T[] {
    return items.map((item) => ({ item, order: this.#random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
  }

  /** A fresh start: different people each time, and five records from before, one of which has expired. */
  #deal(): State {
    const given = (yearsAgo: number) => {
      const day = this.#now();
      day.setUTCFullYear(day.getUTCFullYear() - yearsAgo);
      return day;
    };
    return {
      version: 2,
      people: this.#shuffled(PEOPLE).slice(0, 2).map((p) => ({ id: crypto.randomUUID(), ...p, left: false })),
      records: this.#shuffled(EARLIER_NOTES).slice(0, 5).map((note, i) => ({
        record_id: crypto.randomUUID(), person: null, note, receipt: makeReceipt(i % 2 ? "en" : "yo", given(i === 4 ? 2 : 0)),
      })),
      requests: REQUESTS.map((r) => ({ ...r, status: "waiting", reason: null, votes: null, promise: null, promise_status: "none", deleted: 0 })),
      deliveries: [],
      log: [],
    };
  }

  #today() {
    return this.#now().toISOString().slice(0, 10);
  }

  /** The public log carries the day, never the time, and never anything that points to a person. */
  #log(entry: string) {
    this.#state.log = [{ day: this.#today(), entry }, ...this.#state.log].slice(0, 50);
  }

  // ---- people ----

  people(): Person[] {
    return this.#state.people;
  }

  #person(id: string): Person {
    const person = this.#state.people.find((p) => p.id === id);
    if (!person) throw new RuleError("That person is not here.");
    return person;
  }

  addPerson(name: string, note: string): Person {
    const person = { id: crypto.randomUUID(), name: name.trim().slice(0, 30), note: note.trim().slice(0, 200), left: false };
    if (!person.name || !person.note) throw new RuleError("Give a name, and what this person said.");
    // Room is made by people who have left, then by people who never agreed. Nobody's record is dropped to make space.
    const keep = [...this.#state.people];
    while (keep.length >= MAX_PEOPLE) {
      let out = keep.findIndex((p) => p.left);
      if (out < 0) out = keep.findIndex((p) => !this.recordOf(p.id));
      if (out < 0) throw new RuleError("That's enough people for one demo. Ask someone to leave, or reset it.");
      keep.splice(out, 1);
    }
    this.#state.people = [...keep, person];
    this.#commit();
    return person;
  }

  recordOf(person: string): RecordRow | null {
    const row = this.#state.records.find((r) => r.person === person);
    return row ? withoutPerson(row) : null;
  }

  save(personId: string, language: Lang) {
    const person = this.#person(personId);
    if (person.note === null || this.recordOf(personId)) throw new RuleError("There is nothing new to save.");
    this.#state.records.push({ record_id: crypto.randomUUID(), person: personId, note: person.note, receipt: makeReceipt(language, this.#now()) });
    this.#log("One person agreed to share, after explaining back who decides.");
    this.#commit();
  }

  /** Deletes the words, the receipt and the link to the person. What stays: a line saying someone left, and recall notices. */
  withdraw(personId: string): boolean {
    const record = this.recordOf(personId);
    if (!record) return false;
    const person = this.#person(personId);
    person.note = null;
    person.left = true;
    this.#state.records = this.#state.records.filter((r) => r.record_id !== record.record_id);
    const copies = this.#state.deliveries.filter((d) => d.record_id === record.record_id);
    for (const copy of copies) copy.recalled = true;
    this.#log(
      copies.length
        ? `One person withdrew. Their record was deleted, and ${copies.length === 1 ? "the one group" : `the ${copies.length} groups`} holding a copy must delete it.`
        : "One person withdrew. Their record was deleted. Nobody else held a copy.",
    );
    this.#commit();
    return true;
  }

  // ---- the council ----

  #request(id: string): RequestRow {
    const request = this.#state.requests.find((r) => r.id === id);
    if (!request) throw new RuleError("No such request.");
    return request;
  }

  /** Every seat votes, and two of the three must say yes. A yes has to name what the community gets back. */
  decide(id: string, votes: Partial<Votes>, reason: string, promise = "") {
    const request = this.#request(id);
    if (request.status !== "waiting") throw new RuleError("The council has already decided this request.");
    if (!SEATS.every(({ id }) => votes[id] === "yes" || votes[id] === "no")) throw new RuleError("All three council members must vote.");
    const yes = SEATS.filter(({ id }) => votes[id] === "yes").length;
    const approved = yes >= VOTES_NEEDED;
    if (approved && !promise.trim()) throw new RuleError("Say what the community gets back.");
    if (!reason.trim()) throw new RuleError("Give a reason. It goes in the public log.");
    request.votes = votes as Votes;
    request.status = approved ? "approved" : "refused";
    request.reason = reason.trim().slice(0, 300);
    request.promise = approved ? promise.trim().slice(0, 200) : null;
    this.#log(
      `The council ${request.status} "${request.title}": ${yes} yes, ${SEATS.length - yes} no. Reason: ${request.reason}` +
        (request.promise ? `${/[.!?]$/.test(request.reason) ? "" : "."} In return: ${request.promise}` : ""),
    );
    this.#commit();
  }

  #allowed(request: RequestRow) {
    return this.#state.records.filter((r) => permits(r.receipt, request.purpose, this.#now()));
  }

  #sentTo(request: RequestRow) {
    return this.#state.deliveries.filter((d) => d.request_id === request.id);
  }

  requests(): (RequestRow & Sharing)[] {
    return this.#state.requests.map((request) => {
      const sent = this.#sentTo(request);
      const sentIds = new Set(sent.map((d) => d.record_id));
      const allowed = this.#allowed(request);
      return {
        ...request,
        holds: this.#state.records.filter((r) => sentIds.has(r.record_id)).map(withoutPerson),
        recalled: sent.filter((d) => d.recalled).map(({ record_id, day }) => ({ record_id, day })),
        ready: allowed.filter((r) => !sentIds.has(r.record_id)).length,
        held_back: this.#state.records.length - allowed.length,
      };
    });
  }

  /**
   * Needs two yeses: the council's, and each person's own terms. The council cannot override a person's no.
   * Each record goes to a group once, so sharing again sends only what is new, and only if the group kept its promise.
   */
  share(id: string): RecordRow[] {
    const request = this.#request(id);
    if (request.status !== "approved") throw new RuleError("The council has not approved this request.");
    if (request.promise_status === "owed") throw new RuleError("This group must keep its promise to the community first.");
    const sentIds = new Set(this.#sentTo(request).map((d) => d.record_id));
    const allowed = this.#allowed(request);
    const records = allowed.filter((r) => !sentIds.has(r.record_id));
    if (!records.length) throw new RuleError("There is nothing new to share.");
    for (const r of records) this.#state.deliveries.push({ request_id: id, record_id: r.record_id, day: this.#today(), recalled: false });
    if (request.promise_status === "none") request.promise_status = "owed";
    const heldBack = this.#state.records.length - allowed.length;
    this.#log(`${records.length} ${records.length === 1 ? "record" : "records"} shared for "${request.title}". ${heldBack} held back because the person's own terms don't allow it or have expired.`);
    this.#commit();
    return records.map(withoutPerson);
  }

  /** The council, not the group, says when the promise was kept. */
  promiseKept(id: string) {
    const request = this.#request(id);
    if (request.promise_status !== "owed") throw new RuleError("There is no promise waiting.");
    request.promise_status = "kept";
    this.#log(`The council confirmed the community received what it was promised for "${request.title}": ${request.promise}`);
    this.#commit();
  }

  /** The group holding a copy says it has deleted it. Only then does the last trace of the record's number go. */
  confirmDeleted(requestId: string, recordId: string) {
    const request = this.#request(requestId);
    const copy = this.#sentTo(request).find((d) => d.record_id === recordId && d.recalled);
    if (!copy) throw new RuleError("There is no copy to delete.");
    this.#state.deliveries = this.#state.deliveries.filter((d) => d !== copy);
    request.deleted++;
    this.#log(`${request.who} confirmed deleting its copy of a withdrawn record.`);
    this.#commit();
  }

  log() {
    return this.#state.log;
  }
}

/** What leaves the commons never says who the person is. */
const withoutPerson = ({ record_id, note, receipt }: RecordRow): RecordRow => ({ record_id, note, receipt });

function read(saved: string | null): State | null {
  try {
    const state = JSON.parse(saved ?? "null");
    return state?.version === 2 ? state : null;
  } catch {
    return null;
  }
}
