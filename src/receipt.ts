/** The consent receipt: the person's terms, in a form a machine can check, stored with the record and sent with every export. */
import type { Lang } from "./script.ts";

export const PURPOSES = {
  health_research: "Health research",
  health_planning: "Planning health services",
  commercial_ai_training: "Training a company's AI",
  advertising: "Advertising",
  resale: "Selling the data on",
  insurance_or_hiring: "Insurance or hiring decisions",
} as const;
export type Purpose = keyof typeof PURPOSES;

export interface Receipt {
  schema: "voice-consent-receipt/0.1";
  receipt_id: string;
  synthetic: true;
  given_at: string;
  expires_at: string;
  how: { spoken: true; language: Lang; understanding_check: "passed" };
  allowed_uses: Purpose[];
  banned_uses: Purpose[];
  council_approval: "required_for_every_use";
  benefit_sharing: string;
  withdrawal: string;
}

export function makeReceipt(language: Lang, now: Date): Receipt {
  const expires = new Date(now);
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return {
    schema: "voice-consent-receipt/0.1",
    receipt_id: crypto.randomUUID(),
    synthetic: true,
    given_at: now.toISOString(),
    expires_at: expires.toISOString(),
    how: { spoken: true, language, understanding_check: "passed" },
    allowed_uses: ["health_research", "health_planning"],
    banned_uses: ["commercial_ai_training", "advertising", "resale", "insurance_or_hiring"],
    council_approval: "required_for_every_use",
    benefit_sharing: "Money or credit from an approved use goes back to the community. The council decides how.",
    withdrawal: "At any time, by voice. Anyone holding a copy must delete it.",
  };
}

/** A use must be named as allowed. Anything the person was never asked about is a no. */
export function permits(receipt: Receipt, purpose: Purpose, now: Date): boolean {
  return (
    receipt.allowed_uses.includes(purpose) &&
    !receipt.banned_uses.includes(purpose) &&
    now < new Date(receipt.expires_at)
  );
}
