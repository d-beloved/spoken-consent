import { start, step } from "/lib/src/flow.js";
import { PURPOSES } from "/lib/src/receipt.js";
import { SCRIPTS } from "/lib/src/script.js";
import { Store } from "/lib/src/store.js";
import { SEATS, VOTES_NEEDED } from "/lib/src/synthetic.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null));
  return node;
};

const SAVED = "voice-consent-demo";
const MAX_RECORDING_MS = 30_000;

/** Everything a visitor does lives in their own browser. If it can't be saved, the demo still works until the page closes. */
const storage = {
  read: () => { try { return localStorage.getItem(SAVED); } catch { return null; } },
  write: (text) => { try { localStorage.setItem(SAVED, text); } catch {} },
};
const store = new Store({ saved: storage.read(), save: storage.write });

let person = store.people()[0].id;
let lang = "en";
let session = null;
let recorded = new Set(); // script lines that have a voice file
let voice = "off"; // off, asleep, waking, ready
let turn = 0; // goes up whenever the conversation restarts, so old audio and replies are dropped
let playing = null; // the line being spoken
const player = new Audio(); // one player for every line: phones only allow sound from one that a tap has started
let typing = false; // the visitor asked to type although the voice works
let drafts = {}; // half-made council decisions, kept when the page redraws
let recorder = null;
let removedId = null; // the number of the record just withdrawn, to show who still holds a copy

async function post(path, body, type) {
  const res = await fetch(`/api/${path}`, { method: "POST", body, ...(type ? { headers: { "content-type": type } } : {}) });
  const data = await res.json().catch(() => ({ error: "The voice isn't answering right now. Please type your answer." }));
  if (!res.ok) throw new Error(data.error);
  return data;
}

function problem(message = "") {
  $("problem").textContent = message;
  $("problem").hidden = !message;
}

async function attempt(work) {
  problem();
  try {
    await work();
  } catch (e) {
    problem(e.message);
  }
}

const shortId = (id) => `Record ${id.slice(0, 4).toUpperCase()}`;
const date = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const names = (uses) => uses.map((u) => PURPOSES[u]).join(", ");

function refresh() {
  drawChoices();
  drawVoice();
  drawKept();
  drawRequests();
  const log = store.log();
  $("log").replaceChildren(...(log.length
    ? log.map((l) => el("li", {}, el("time", { textContent: l.day }), el("span", { textContent: l.entry })))
    : [el("li", { textContent: "Nothing has happened yet." })]));
}

function drawChoices() {
  const buttons = (list, current, choose) => list.map(({ id, name }) => {
    const b = el("button", { type: "button", textContent: name, onclick: () => choose(id) });
    b.setAttribute("aria-pressed", String(id === current));
    return b;
  });
  const newcomer = el("button", { type: "button", textContent: "Someone new", onclick: openNewPerson });
  newcomer.setAttribute("aria-expanded", String(!$("new-person").hidden));
  $("people").replaceChildren(...buttons(store.people(), person, (id) => { person = id; restart(); }), newcomer);
  $("languages").replaceChildren(...buttons(
    Object.entries(SCRIPTS).map(([id, s]) => ({ id, name: s.language })), lang, (id) => { lang = id; restart(); }));
  $("draft-note").hidden = SCRIPTS[lang].reviewed;
}

// ---- someone new ----

function openNewPerson() {
  $("new-person").reset();
  $("new-person").hidden = false;
  $("listen").hidden = true; // Listen would still be for the person before
  drawChoices();
  $("new-name").focus();
}
function closeNewPerson() {
  $("new-person").hidden = true;
}
$("cancel-new").onclick = () => { closeNewPerson(); drawChoices(); if ($("reply").hidden) showListen(); };
$("new-person").onsubmit = (e) => {
  e.preventDefault();
  attempt(() => {
    person = store.addPerson($("new-name").value, $("new-note").value).id;
    restart();
  });
};

// ---- the voice engine ----

const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

function drawVoice() {
  const usable = voice !== "off" && canRecord();
  $("record").hidden = !usable;
  $("record").disabled = voice === "waking";
  if (recorder?.state !== "recording") $("record").textContent = voice === "waking" ? "Getting ready to listen…" : "Record your answer";
  $("typing").hidden = usable && !typing;
  $("type-instead").hidden = !usable || typing;
  $("voice-note").textContent = !usable
    ? ""
    : voice === "waking"
      ? (playing ? "" : "Almost ready. You can also type your answer.") // silent while the script is still being read out
      : "Your recording is sent to be turned into text, then thrown away. It stops by itself after 30 seconds.";
}

$("type-instead").onclick = () => {
  typing = true;
  drawVoice();
  $("typed").focus();
};

/** The engines sleep when nobody is using them. Waking starts when someone presses Listen, so it's ready to hear the answer. */
async function wakeVoice() {
  if (voice !== "asleep" || !canRecord()) return;
  voice = "waking";
  drawVoice();
  try {
    voice = (await post("voice")).ready ? "ready" : "off";
  } catch {
    voice = "off";
  }
  drawVoice();
}

function drawKept() {
  const who = store.people().find((p) => p.id === person);
  const record = store.recordOf(person);
  const box = $("kept");
  box.classList.toggle("full", Boolean(record));
  if (who.left) {
    const copies = store.requests().flatMap((r) => r.recalled.filter((c) => c.record_id === removedId).map((c) => recallCard(r, c)));
    box.replaceChildren(
      el("h3", { textContent: `${who.name}'s record is gone from here` }),
      el("p", { textContent: "Their words, their terms and the link to them were deleted. Future requests can't include them." }),
      ...(!removedId ? [] : copies.length
        ? [el("p", { className: "recall", textContent: copies.length === 1 ? "One group still holds a copy:" : `${copies.length} groups still hold a copy:` }), ...copies]
        : [el("p", { className: "approved", textContent: "Nobody else holds a copy." })]),
    );
    return;
  }
  if (!record) {
    box.replaceChildren(
      el("h3", { textContent: `Nothing is kept about ${who.name}` }),
      el("p", { textContent: `In this demo, ${who.name} has told a health worker: "${who.note}" It is kept only if ${who.name} agrees.` }),
    );
    return;
  }
  const { record_id, note, receipt } = record;
  const row = (term, value, className = "") => [el("dt", { textContent: term }), el("dd", { textContent: value, className })];
  box.replaceChildren(
    el("h3", { textContent: `Kept for ${who.name}, with their terms attached` }),
    el("blockquote", { textContent: note }),
    el("p", { className: "note", textContent: shortId(record_id) }),
    el("dl", {},
      ...row("May be used for", names(receipt.allowed_uses), "yes"),
      ...row("Never for", names(receipt.banned_uses), "no"),
      ...row("Who decides", "The community council, every time"),
      ...row("Ends", date(receipt.expires_at)),
      ...row("Any benefit", receipt.benefit_sharing),
      ...row("To leave", lang === "yo" ? "Say “Ẹ pa ọ̀rọ̀ mi rẹ́”" : "Say “remove my data”"),
    ),
    el("details", {},
      el("summary", { textContent: "See these terms as a computer file" }),
      el("p", { className: "note", textContent: "This is for the software of any group that receives the record. The person never needs to read it. It says the same as the terms above, and goes wherever the record goes, so a computer can check what is allowed." }),
      el("pre", { textContent: JSON.stringify(receipt, null, 2) })),
  );
}

function drawRequests() {
  $("requests").replaceChildren(...store.requests().map((r) => {
    const about = el("div", {},
      el("p", { className: "who", textContent: r.who }),
      el("h3", { textContent: r.title }),
      el("p", { className: "note", textContent: `Use: ${PURPOSES[r.purpose]}` }));
    return el("article", { className: "request" }, about, r.status === "waiting" ? decisionForm(r) : outcome(r), holdings(r));
  }));
}

/** A withdrawn record that a group still holds. In real life, that group deletes its copy and confirms it. */
function recallCard(r, { record_id, day }) {
  const button = el("button", { type: "button", className: "danger", textContent: "Delete this copy", onclick: () => attempt(() => {
    store.confirmDeleted(r.id, record_id);
    refresh();
  }) });
  return el("div", { className: "copy withdrawn" },
    el("div", {},
      el("p", { className: "recall", textContent: `${shortId(record_id)}: this person has withdrawn` }),
      el("p", { className: "note", textContent: `Held by: ${r.who}. Shared on ${date(day)}. Their words are hidden.` })),
    button);
}

/** What a group received, in words. Each record arrives with its own terms. */
function holdings(r) {
  if (!r.holds.length && !r.recalled.length) return null;
  const open = document.querySelector(`#holds-${r.id}`)?.open ?? false;
  return el("div", { className: "holdings" },
    ...r.recalled.map((c) => recallCard(r, c)),
    r.holds.length
      ? el("details", { id: `holds-${r.id}`, open },
          el("summary", { textContent: `See what they received (${r.holds.length})` }),
          el("ul", { className: "copies" }, ...r.holds.map(({ record_id, note, receipt }) => el("li", { className: "copy" },
            el("blockquote", { textContent: note }),
            el("p", { className: "yes", textContent: `May be used for: ${names(receipt.allowed_uses)}` }),
            el("p", { className: "no", textContent: `Never for: ${names(receipt.banned_uses)}` }),
            el("p", { className: "note", textContent: `${shortId(record_id)}. Must be deleted by ${date(receipt.expires_at)}, unless they agree again.` })))))
      : null);
}

function decisionForm(r) {
  const draft = (drafts[r.id] ??= { votes: {}, reason: "", promise: "" });
  const field = (key, label, placeholder, maxLength) => {
    const input = el("input", { id: `${key}-${r.id}`, value: draft[key], placeholder, maxLength, autocomplete: "off", oninput: () => { draft[key] = input.value; } });
    return el("div", { className: "field" }, el("label", { htmlFor: input.id, textContent: label }), input);
  };
  const promise = field("promise", "What the community gets back", "Results explained at a meeting", 200);
  const reason = field("reason", "The council's reason, for the public log", "It helps young people here", 300);
  const error = el("p", { className: "problem", hidden: true });
  error.setAttribute("role", "alert");

  const seats = SEATS.map(({ id, name }) => {
    const buttons = ["yes", "no"].map((vote) => el("button", { type: "button", textContent: vote === "yes" ? "Yes" : "No", onclick: () => { draft.votes[id] = vote; show(); } }));
    const row = el("div", { className: "seat" }, el("span", { textContent: name }), el("div", { className: "switch" }, ...buttons));
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `${name} votes`);
    return { row, show: () => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(draft.votes[id] === ["yes", "no"][i]))) };
  });
  // Only a yes needs something in return.
  const show = () => {
    seats.forEach((s) => s.show());
    promise.hidden = Object.values(draft.votes).filter((v) => v === "yes").length < VOTES_NEEDED;
  };
  show();

  return el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      try {
        store.decide(r.id, draft.votes, draft.reason, draft.promise);
        delete drafts[r.id];
        refresh();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    },
  }, ...seats.map((s) => s.row), promise, reason, el("button", { textContent: "Record the decision" }), error);
}

function outcome(r) {
  const records = (n, kind = "") => `${n} ${kind}${n === 1 ? "record" : "records"}`;
  const approved = r.status === "approved";
  const started = r.promise_status !== "none";
  const owed = r.promise_status === "owed";
  const yes = Object.values(r.votes).filter((v) => v === "yes").length;
  const button = (textContent, act) => el("button", { type: "button", textContent, onclick: () => attempt(() => { act(); refresh(); }) });
  const line = (textContent, className = "") => el("p", { textContent, className });
  return el("div", { className: "outcome" },
    el("p", {}, el("span", { className: r.status, textContent: `${approved ? "Approved" : "Refused"}, ${yes} of ${SEATS.length} said yes. ` }), r.reason),
    approved && r.ready && !owed ? button(started ? `Share ${records(r.ready, "new ")}` : `Share ${records(r.ready)}`, () => store.share(r.id)) : null,
    approved && r.ready && owed ? line(`${records(r.ready, "new ")} waiting. This group must keep its promise first.`, "recall") : null,
    approved && started && !r.ready ? line("Shared. There is nothing new to send.") : null,
    approved && !started && !r.ready ? line("Nothing can be shared. No person's own terms allow this use.") : null,
    approved && r.held_back && (started || r.ready) ? line(`${records(r.held_back)} held back by the person's own terms.`) : null,
    approved ? line(`${r.promise_status === "kept" ? "The community received" : "Promised to the community"}: ${r.promise}`, r.promise_status === "kept" ? "approved" : "") : null,
    owed ? button("The community received it", () => store.promiseKept(r.id)) : null,
    r.deleted ? line(`${r.deleted === 1 ? "One copy" : `${r.deleted} copies`} deleted after a withdrawal.`, "approved") : null);
}

// ---- the conversation ----

function stopSound() {
  playing = null;
  player.pause();
  if (recorder?.state === "recording") {
    recorder.onstop = null;
    recorder.stop();
  }
  recorder?.stream.getTracks().forEach((t) => t.stop());
  recorder = null;
  $("record").classList.remove("on");
  drawVoice();
}

function restart() {
  turn++;
  stopSound();
  session = null;
  removedId = null;
  $("conversation").replaceChildren();
  $("reply").hidden = true;
  closeNewPerson();
  showListen();
  attempt(refresh);
}

/** Someone who has left can't be asked again: their words are gone. */
function showListen() {
  $("listen").hidden = store.people().find((p) => p.id === person).left;
}

function bubble(who, text) {
  const li = el("li", { className: who, textContent: text });
  $("conversation").append(li);
  return li;
}

/** Shows each line and plays it if it has a voice. Without one, the words are still on screen. */
async function say(keys) {
  const mine = turn;
  const spoken = keys.map((key) => [key, bubble("system", SCRIPTS[lang].lines[key])]);
  for (const [key, li] of spoken) {
    if (mine !== turn) return;
    if (!recorded.has(`${lang}-${key}`)) continue;
    playing = li;
    li.classList.add("speaking");
    await new Promise((done) => {
      player.onended = player.onerror = done;
      player.onpause = () => { if (player.paused) done(); }; // a late "pause" from the last line must not cut this one
      player.src = `/audio/${lang}-${key}.mp3`;
      player.play().catch(done);
    });
    li.classList.remove("speaking");
    if (playing !== li) return; // the person started answering, which interrupts the voice
  }
  playing = null;
  drawVoice();
}

$("listen").onclick = () => attempt(() => {
  turn++;
  const started = start(store.recordOf(person) !== null);
  session = started.session;
  $("listen").hidden = true;
  $("reply").hidden = false;
  say(started.say);
  wakeVoice();
  if (!$("typing").hidden) $("typed").focus({ preventScroll: true });
});

function answer(heard) {
  const record = store.recordOf(person);
  const next = step(session, heard, record !== null);
  session = next.session;
  if (next.effect === "save") store.save(person, lang);
  if (next.effect === "remove") {
    store.withdraw(person);
    removedId = record.record_id;
  }
  bubble("them", heard || "(nothing was heard)");
  say(next.say);
  // After a no, or after leaving, there is nothing more to answer.
  if (session.stage === "done" && !store.recordOf(person)) {
    $("reply").hidden = true;
    showListen();
  }
  refresh();
}

async function answerAloud(recording, type) {
  const mine = turn;
  $("reply").inert = true;
  $("voice-note").textContent = "Turning your answer into text…";
  try {
    const { heard } = await post(`hear?lang=${lang}`, recording, type);
    if (mine === turn) answer(heard);
  } finally {
    $("reply").inert = false;
    drawVoice();
  }
}

$("reply").onsubmit = (e) => {
  e.preventDefault();
  const text = $("typed").value.trim();
  if (!text) return;
  $("typed").value = "";
  stopSound();
  attempt(() => answer(text));
};

$("record").onclick = () => attempt(async () => {
  if (recorder?.state === "recording") return recorder.stop();
  stopSound();
  const mine = turn;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
    throw new Error("The microphone is blocked. Allow it in the browser, or type the answer.");
  });
  if (mine !== turn) return stream.getTracks().forEach((t) => t.stop());
  const chunks = [];
  const current = (recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48_000 }));
  current.ondataavailable = (e) => chunks.push(e.data);
  current.onstop = () => {
    const type = current.mimeType || "audio/webm";
    stopSound();
    attempt(() => answerAloud(new Blob(chunks, { type }), type));
  };
  current.start();
  setTimeout(() => { if (current.state === "recording") current.stop(); }, MAX_RECORDING_MS);
  $("record").classList.add("on");
  $("record").textContent = "Stop and send";
});

$("reset").onclick = () => attempt(() => {
  store.reset();
  drafts = {};
  typing = false;
  person = store.people()[0].id;
  restart();
});

restart();
const getJson = (path, otherwise) => fetch(path).then((r) => (r.ok ? r.json() : otherwise), () => otherwise);
getJson("/audio/lines.json", []).then((lines) => { recorded = new Set(lines); });
getJson("/api/voice", { voice: false }).then(({ voice: there }) => {
  if (there) voice = "asleep";
  drawVoice();
  if (!$("reply").hidden) wakeVoice(); // Listen was pressed before this answer arrived
});
