/**
 * The only server code the demo has. It wakes the voice engine and turns one recording into text.
 * Nothing here is stored or logged: not the recording, not the words.
 */
import { EngineError, voiceFromEnv, type Voice } from "./engine.ts";
import { isLang } from "./script.ts";

const MAX_AUDIO_BYTES = 1_000_000; // 30 seconds is well under this
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 30;

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function createVoiceApi(voice: Voice | null, now: () => number = Date.now) {
  // Voice runs on a paid GPU, so one visitor can't use it without end. Each running copy of the server counts for itself.
  const used = new Map<string, { count: number; until: number }>();
  function tooMany(visitor: string): boolean {
    for (const [key, entry] of used) if (entry.until <= now()) used.delete(key);
    const entry = used.get(visitor) ?? { count: 0, until: now() + WINDOW_MS };
    entry.count++;
    used.set(visitor, entry);
    return entry.count > MAX_PER_WINDOW;
  }

  /** Other websites must not be able to use this demo's voice engine from their visitors' browsers. */
  function refusal(request: Request): Response | null {
    const origin = request.headers.get("origin");
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
      return answer(403, { error: "Requests must come from this page." });
    }
    if (!voice) return answer(503, { error: "The voice engine is not set up." });
    const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    if (tooMany(visitor)) return answer(429, { error: "That's a lot of recordings. Please type your answer, or try again in 10 minutes." });
    return null;
  }

  return {
    /** Is there a voice engine at all? Asking this wakes nothing. */
    status: () => answer(200, { voice: voice !== null }),

    async wake(request: Request): Promise<Response> {
      return refusal(request) ?? answer(200, { ready: await voice!.warm() });
    },

    async hear(request: Request): Promise<Response> {
      const refused = refusal(request);
      if (refused) return refused;
      const lang = new URL(request.url, "http://localhost").searchParams.get("lang");
      if (!isLang(lang)) return answer(400, { error: "Choose a language." });
      if (!request.headers.get("content-type")?.startsWith("audio/")) return answer(415, { error: "Expected a recording." });
      if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES) return answer(413, { error: "That recording is too long." });
      const audio = await request.arrayBuffer();
      if (audio.byteLength > MAX_AUDIO_BYTES) return answer(413, { error: "That recording is too long." });
      try {
        return answer(200, { heard: await voice!.transcribe(audio, lang) });
      } catch (e) {
        if (e instanceof EngineError && e.status < 500 && e.status !== 401) return answer(422, { error: "That recording couldn't be heard. Please try again." });
        console.error("Voice engine:", e instanceof Error ? e.message : "unknown error");
        return answer(502, { error: "The voice isn't answering right now. Please type your answer." });
      }
    },
  };
}

export const voiceApi = createVoiceApi(voiceFromEnv());
