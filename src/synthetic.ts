/** Everything in this file is made up. No real person said any of it, and no real organisation asked for it. */
import type { Purpose } from "./receipt.ts";

/** Each visitor is dealt different people from this list, and can change the words or write their own. */
export const PEOPLE: { name: string; note: string }[] = [
  { name: "Bisi", note: "Some nights I lie awake worrying about my children." },
  { name: "Tunde", note: "Since I lost my job, I don't feel like seeing my friends." },
  { name: "Amina", note: "My heart beats fast whenever I have to speak in class." },
  { name: "Chidi", note: "I feel heavy in the morning, but the market takes my mind off it." },
  { name: "Ngozi", note: "After the baby came, I cried most days and told nobody." },
  { name: "Yusuf", note: "Talking to my uncle helped me more than I expected." },
  { name: "Efe", note: "I get angry over small things, and then I feel ashamed." },
  { name: "Halima", note: "We moved here last year, and I still feel alone." },
  { name: "Kunle", note: "I sleep better now that I have stopped reading the news at night." },
  { name: "Adaeze", note: "My mother is sick, and I am tired all the time." },
];

/** Records that other made-up people agreed to share before the visitor arrived. */
export const EARLIER_NOTES = [
  "I feel better on the days I go to the women's meeting.",
  "Exams make my chest tight and I can't sleep.",
  "I miss my brother. I have not told anyone.",
  "Prayer and walking help me when I am sad.",
  "When the rain floods our street, I worry for weeks.",
  "My friends laughed when I said I was not okay.",
  "I was very low last rainy season.",
  "Football with my team is the best part of my week.",
];

/** The council. Two of the three must say yes before anything is shared. */
export const SEATS = [
  { id: "youth", name: "A young person" },
  { id: "lived_experience", name: "Someone with lived experience" },
  { id: "health_worker", name: "A community health worker" },
] as const;
export const VOTES_NEEDED = 2;

export const REQUESTS: { id: string; who: string; title: string; purpose: Purpose }[] = [
  { id: "r1", who: "A university research team", title: "A study of sleep and worry among young people", purpose: "health_research" },
  { id: "r2", who: "An AI company", title: "Training data for a chatbot it will sell", purpose: "commercial_ai_training" },
  { id: "r3", who: "A state health planning team", title: "Deciding where to send community health workers", purpose: "health_planning" },
];
