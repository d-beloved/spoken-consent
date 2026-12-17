import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, understood, type Intent } from "../src/understand.ts";

const cases: Record<Intent, string[]> = {
  agree: ["Yes", "agreed.", "I agree.", "Yes, I agree", "Mo gbà", "Bẹ́ẹ̀ni, mo gbà", "mo ti gba o", "Mogbà", "Bẹ́ẹ̀ ni", "I gree", "Yes, I gree", "I don gree", "No wahala, I gree"],
  refuse: [
    "No", "not agreed", "I never agreed", "I do not agree", "I don't agree.", "No, I don't want that", "I can't agree to this", "I disagree",
    "Mi ò gbà", "Rárá", "Rárá, mi ò fẹ́", "n kò gbà", "mi o gba", "Miògbà", "mi ògbà", "No, why would I?",
    "I no gree", "I nor gree", "I know agree", "I no agree", "I no want", "No, I no wan do am", "I never gree",
  ],
  question: [
    "Who will see it?", "what will you do with it", "Will my husband hear about it?", "Can I remove my data later?",
    "How do I remove my data?", "Yes but who will use it?", "Ta ni yóò rí i?", "Kí ni ẹ fẹ́ fi ṣe?", "Ṣé ẹ máa tà á?",
    "Wetin una go use am do?", "Na who go see am", "Who go see am?", "Una go sell am?", "I fit comot my data later?",
  ],
  withdraw: [
    "Remove my data", "please delete everything", "I want you to erase my record", "Can you remove my data?",
    "Ẹ pa ọ̀rọ̀ mi rẹ́", "pa oro mi re", "Ẹpa ọ̀rọ̀ mi rẹ́", "ẹ̀pà ọ̀rọ̀ mi rẹ̀", "ẹpa ọ̀rọ̀mi rẹ́", "ẹpa ọ̀rọ̀ mirẹ́", "ẹ̀pọ̀ ọ̀rọ̀ mi rẹ̀", "Ẹyọ ọ̀rọ̀ mi kúrò", "Ẹ yọ ọ̀rọ̀ mi kúrò",
    "Abeg comot my data", "Commot am", "Make una remove am", "No. Remove my data", "clear wetin I talk",
  ],
  unclear: [
    "", "   ", "hmm", "okay", "maybe yes", "Yes, but don't sell it", "I agree if my name is not there", "I don't know",
    "yes no", "No problem, I agree", "Don't remove my data", "Mi ò mọ̀", "Mo gbà ṣùgbọ́n mi ò mọ̀", "Ẹ má pa ọ̀rọ̀ mi rẹ́", "Ẹmá pa ọ̀rọ̀ mi rẹ́", "ẹ mápa ọ̀rọ̀ mi rẹ́", "ẹmápa ọ̀rọ̀ mi rẹ́", "ẹ máṣe pa ọ̀rọ̀ mi rẹ́", "ẹ máa pa ọ̀rọ̀ mi rẹ́", "ẹmáa pa ọ̀rọ̀ mi rẹ́", "mú gbà",
    "I no understand", "I gree but I no sure", "Yes, but I no too understand", "No wahala", "No remove am", "Make una no comot am", "I no want make una comot am",
  ],
};

for (const [intent, phrases] of Object.entries(cases)) {
  for (const phrase of phrases) test(`${intent}: "${phrase}"`, () => assert.equal(classify(phrase), intent));
}

test("the understanding check needs the community to be named", () => {
  for (const yes of ["People from my community", "the council", "people we choose", "Àwọn aṣojú àdúgbò wa", "àwọn aṣojú àdúgbòwa", "awon eniyan wa", "Na people wey una choose from my community", "people for my area", "na we people"])
    assert.equal(understood(yes), true, yes);
  for (const no of ["", "yes", "the company", "the government", "the company, not the community", "I don't know", "ìjọba", "na government", "I no know", "na una"])
    assert.equal(understood(no), false, no);
});
