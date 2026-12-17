/** Which script lines have a recording. Each file is tied to the exact words it speaks, so an edited line never plays old audio. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { SCRIPTS } from "./script.ts";

const file = (name: string) => new URL(`../public/audio/${name}`, import.meta.url);

export function recordedLines(): string[] {
  if (!existsSync(file("manifest.json"))) return [];
  const manifest: Record<string, string> = JSON.parse(readFileSync(file("manifest.json"), "utf8"));
  const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16); // the same as in tools/make_audio.py
  return Object.entries(SCRIPTS).flatMap(([lang, { lines }]) =>
    Object.entries(lines)
      .filter(([key, text]) => manifest[`${lang}-${key}`] === hash(text) && existsSync(file(`${lang}-${key}.mp3`)))
      .map(([key]) => `${lang}-${key}`));
}
