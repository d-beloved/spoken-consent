/** The consent conversation as a pure function, so every path can be tested without a microphone or a database. */
import type { LineKey } from "./script.ts";
import { classify, understood, type Intent } from "./understand.ts";

export interface Session {
  stage: "consent" | "check" | "done";
  tries: number;
}
export interface Step {
  session: Session;
  intent: Intent | "understood" | "not_understood";
  say: LineKey[];
  effect: "none" | "save" | "remove";
}

const MAX_TRIES = { consent: 3, check: 2 };

export function start(hasRecord: boolean): { session: Session; say: LineKey[] } {
  return hasRecord
    ? { session: { stage: "done", tries: 0 }, say: ["reminder"] }
    : { session: { stage: "consent", tries: 0 }, say: ["explain"] };
}

export function step(session: Session, text: string, hasRecord: boolean): Step {
  const intent = classify(text);
  const done: Session = { stage: "done", tries: 0 };

  // Leaving works at every point in the conversation.
  if (intent === "withdraw" && hasRecord) return { session: done, intent, say: ["removed"], effect: "remove" };

  if (session.stage === "done") {
    return { session: done, intent, say: [hasRecord ? "reminder" : "nothing"], effect: "none" };
  }

  if (intent === "refuse" || intent === "withdraw") {
    return { session: done, intent, say: ["refused"], effect: "none" };
  }

  if (session.stage === "consent") {
    if (intent === "agree") return { session: { stage: "check", tries: 0 }, intent, say: ["check"], effect: "none" };
    if (intent === "question") return { session, intent, say: ["question", "explain"], effect: "none" };
    const tries = session.tries + 1;
    return tries >= MAX_TRIES.consent
      ? { session: done, intent, say: ["stopped"], effect: "none" }
      : { session: { stage: "consent", tries }, intent, say: ["unclear"], effect: "none" };
  }

  if (understood(text)) return { session: done, intent: "understood", say: ["agreed"], effect: "save" };
  if (intent === "question") return { session, intent, say: ["question", "explain", "check"], effect: "none" };
  const tries = session.tries + 1;
  return tries >= MAX_TRIES.check
    ? { session: done, intent: "not_understood", say: ["stopped"], effect: "none" }
    : { session: { stage: "check", tries }, intent: "not_understood", say: ["again", "explain", "check"], effect: "none" };
}
