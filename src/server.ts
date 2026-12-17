/** Runs the demo on your own computer. Online, Vercel serves dist/ and runs the same two functions in api/. */
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { voiceApi } from "./voice-api.ts";

const PORT = Number(process.env.PORT) || 4786;
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8", mp3: "audio/mpeg",
};
const HEADERS = Object.fromEntries(
  JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")).headers[0].headers
    .map((h: { key: string; value: string }) => [h.key, h.value]));
// Only files that exist in dist/ can be served, so a crafted path can't reach anything else.
const files = new Set(
  readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => `${f.parentPath}/${f.name}`.replaceAll("//", "/").slice(DIST.length)));

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const file = path === "/" ? "index.html" : path.slice(1);
    if (req.method === "GET" && files.has(file)) {
      const body = readFileSync(DIST + file);
      const headers = { ...HEADERS, "content-type": TYPES[file.split(".").pop()!] ?? "application/octet-stream", "cache-control": "no-cache" };
      // Safari asks for sound in pieces, and won't play it without them.
      const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "") ?? [];
      if (from && Number(from) < body.length) {
        const end = Math.min(to ? Number(to) : Infinity, body.length - 1);
        res.writeHead(206, { ...headers, "content-range": `bytes ${from}-${end}/${body.length}` });
        return res.end(body.subarray(Number(from), end + 1));
      }
      res.writeHead(200, headers);
      return res.end(body);
    }
    const route = `${req.method} ${path}`;
    const handler = route === "POST /api/voice" ? voiceApi.wake : route === "POST /api/hear" ? voiceApi.hear : route === "GET /api/voice" ? voiceApi.status : null;
    if (!handler) return res.writeHead(404, { "content-type": "text/plain" }).end("Not found.");
    const request = new Request(`http://localhost${req.url}`, {
      method: req.method,
      headers: Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === "string"),
      ...(req.method === "POST" ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}),
    });
    const response = await handler(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Something went wrong. Please try again." }));
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`Spoken consent, a proof of concept (made-up data only): http://localhost:${PORT}`));
