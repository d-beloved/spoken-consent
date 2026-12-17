/**
 * Puts the website in dist/. The consent logic is the same TypeScript the tests run, with the types removed.
 * No bundler: what a visitor's browser runs can be read line by line.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { recordedLines } from "../src/audio.ts";
import { SCRIPTS } from "../src/script.ts";

const at = (path: string) => new URL(`../${path}`, import.meta.url);

rmSync(at("dist/"), { recursive: true, force: true });
cpSync(at("public/"), at("dist/"), { recursive: true });
for (const dir of ["dist/lib/src/", "dist/lib/script/", "dist/audio/"]) mkdirSync(at(dir), { recursive: true });

for (const name of ["flow", "receipt", "script", "store", "synthetic", "understand"]) {
  const js = stripTypeScriptTypes(readFileSync(at(`src/${name}.ts`), "utf8"))
    .replace(/(from "\.[^"]+)\.ts"/g, '$1.js"')
    .replace(/(from "\.[^"]+)\.json" with \{ type: "json" \}/g, '$1.js"'); // older browsers can't import JSON
  writeFileSync(at(`dist/lib/src/${name}.js`), js);
}
for (const lang of Object.keys(SCRIPTS)) {
  writeFileSync(at(`dist/lib/script/${lang}.js`), `export default ${readFileSync(at(`script/${lang}.json`), "utf8").trim()};\n`);
}
writeFileSync(at("dist/audio/lines.json"), JSON.stringify(recordedLines()));
