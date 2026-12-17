/**
 * Decides what a reply means, with plain rules a community can read and argue with. No model is involved.
 * The rule behind the rules: silence, doubt and mixed answers never count as a yes.
 */
export type Intent = "agree" | "refuse" | "question" | "withdraw" | "unclear";

/** Lower case, no tone marks or under-dots, no punctuation. Speech recognition often gets tone marks wrong. */
export function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The Yorùbá recogniser often joins short words: "Ẹpa ọ̀rọ̀ mi rẹ́", "mogbà". This puts the spaces back, so the rules see the words. */
const JOINED: [RegExp, string][] = [
  [/\bemaa?(?=(se|pa|yo)?\b)/g, "e ma "], // "ẹmá pa" is "don't delete", so it must never be read as "delete"
  [/\bmaa?se(?=(pa|yo)?\b)/g, "ma se "],
  [/\bmaa?(pa|yo)\b/g, "ma $1"],
  [/\bmaa (?=(se )?(pa|yo)\b)/g, "ma "], // it often writes "má" (don't) as "máa"
  [/\be ?po (?=oro ?mi ?re\b)/g, "e pa "],
  [/\be(pa|yo)\b/g, "e $1"],
  [/\b(pa|yo)(oro|ohun)/g, "$1 $2"],
  [/\b(oro|ohun)mi/g, "$1 mi"],
  [/\bmire\b/g, "mi re"],
  [/\bmi ?o ?gba\b/g, "mi o gba"],
  [/\bn ?ko ?gba\b/g, "n ko gba"],
  [/\bmo(ti)?gba\b/g, "mo $1 gba"],
];
const separate = (t: string) => JOINED.reduce((s, [joined, apart]) => s.replace(joined, apart), t).replace(/ +/g, " ").trim();

const WITHDRAW = [
  /\b(remove|delete|erase|withdraw|wipe)\b.*\b(my|it|data|everything|answers?|record|information|words)\b/,
  /\bpa\b.*\bre\b/, // "pa ọ̀rọ̀ mi rẹ́"
  /\byo\b.*\bkuro\b/, // "yọ ọ̀rọ̀ mi kúrò"
  /\b(comm?ot|clear) my\b|\b(comm?ot|clear|remove|delete|wipe) (am|everything|wetin i)\b/, // Pidgin: "comot my data", "remove am"
];
const DONT_WITHDRAW = /\b(dont|do not|never|not) (\w+ )?(remove|delete|erase|withdraw|wipe)\b|\bma (se )?(pa|yo)\b|\bno (go |wan |want )?(make (una |you )?)?(comm?ot|clear)\b|\bmake (una|you) no\b/;
/** "No remove am" is Pidgin for "don't remove it", but "No. Remove it" is the opposite. Only the pause tells them apart. */
const NO_REMOVE = /\bno\s+(remove|delete|erase|wipe)\b/i;

const REFUSE = [
  /\b(dont|do not|cant|cannot|can not|wont|will not|would not|wouldnt|never|not|no|nor|know) (\w+ )?(a?greed?|accept|consent|want|wan)\b/g, // "I no gree", which speech recognition may write as "I know agree"
  /\bi (disagree|refuse|decline)\b/g,
  /\b(no|nope|nah)\b(?! (one|body|wahala|shaking|understand|hear|sure|know|sabi))/g, // "I no understand" is doubt, not a refusal
  /\b(mi|n|emi|a|awa) (o|ko) (ni |ti |tii )?(gba|fe|fara mo)\b/g, // "mi ò gbà", "n kò fẹ́"
  /\bko (gba|fe)\b/g,
  /\brara\b/g,
];
const AGREE = /^\W*agreed\W*$|\b(yes|i agree|i do agree|i accept|i consent|i (don |dey )?gree)\b|\b(mo|a) (ti )?(gba|fara mo)\b|\bbee ?ni\b/;

/** Doubt or a condition. "Yes, but don't sell it" needs a person to talk it through, not a saved yes. */
const HEDGE =
  /\b(maybe|perhaps|not sure|unsure|dont know|do not know|think about|later|but|unless|if|only|no (too )?(sure|know|understand|sabi|hear)|never (sure|understand))\b|\b(boya|sugbon|mi o mo|n ko mo|ti o ba|ti e ba)\b/;

const QUESTION = [
  /^((yes|no|ok|okay|and|but|so|please) )*(who|what|why|how|when|where|which|can|could|will|would|is|are|do you|does|did)\b/,
  /\b(who|what|why|how) (is|are|will|can|do|does|would|happens)\b/,
  /^(abeg |but |yes |no )*(na who|wetin|una go|you go|dem go|i fit)\b/, // Pidgin
  /^(sugbon )?(ta ni|tani|ki ni|kini|ki lo|kilo|ki lode|kilode|bawo|nibo|nje|se|elo)\b/,
];
const ASKING_HOW_TO_LEAVE = /\b(can|could|may) i\b|\bi fit\b|\bhow\b|\blater\b|\bse mo le\b/;

export function classify(text: string): Intent {
  const t = separate(normalise(text));
  if (!t) return "unclear";

  const asks = text.includes("?") || QUESTION.some((re) => re.test(t));

  if (DONT_WITHDRAW.test(t) || NO_REMOVE.test(text)) return "unclear";
  if (WITHDRAW.some((re) => re.test(t))) {
    return asks && ASKING_HOW_TO_LEAVE.test(t) ? "question" : "withdraw";
  }

  const withoutRefusals = REFUSE.reduce((s, re) => s.replace(re, " "), t);
  const refuses = withoutRefusals !== t;
  const agrees = AGREE.test(withoutRefusals);

  if (refuses && agrees) return "unclear";
  if (refuses) return "refuse";
  if (asks) return "question";
  if (agrees) return HEDGE.test(t) ? "unclear" : "agree";
  return "unclear";
}

const NAMES_THE_COMMUNITY =
  /\b(community|communities|council|representatives?|neighbou?rs?|our people|our own people|people (wey )?(we|they|you|una|dem) (don )?(choose|chose|chosen|pick|select)|people chosen|we people|people (for|from) (my|our) (area|side|street|village))\b|\b\w*(adugbo|agbegbe|asoju)|\b(igbimo|awujo|ara ilu|awon eniyan wa)\b/;
const NAMES_SOMEONE_ELSE =
  /\b(company|companies|government|doctors?|hospital|university|computer|nobody|dont know|do not know|not sure|no (know|sure|sabi))\b|\b(ijoba|ile ise|dokita|ile iwosan|mi o mo|n ko mo)\b/;

/** Did the person take in that their community decides? A keyword check: good enough for a sketch, not for a pilot. */
export function understood(text: string): boolean {
  const t = normalise(text);
  return NAMES_THE_COMMUNITY.test(t) && !NAMES_SOMEONE_ELSE.test(t);
}
