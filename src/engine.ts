/**
 * Client for the open-source SoroEngine speech API, switching between two engines the way Sọ̀rọ̀'s gateway does:
 * the main one (a GPU server on AWS) sleeps when idle, so a second one (Modal) answers while it wakes up.
 * The token stays on the server and never reaches the browser.
 */
import type { Lang } from "./script.ts";

export interface Voice {
  /** Wakes the engines. True once one of them can answer. */
  warm(): Promise<boolean>;
  transcribe(audio: BodyInit, lang: Lang): Promise<string>;
}
interface Options {
  url: string;
  token: string;
  fallbackUrl?: string;
  wake?: () => Promise<void>; // starts the main engine's server; must not throw
  fetch?: typeof fetch;
  now?: () => number;
}

export class EngineError extends Error {
  status: number;
  constructor(path: string, status: number) {
    super(`The voice engine answered ${status} to ${path}.`);
    this.status = status;
  }
}

/** Unused this long, the main server may have put itself to sleep. */
const CHECK_AFTER_MS = 5 * 60_000;
/** A stopped server doesn't refuse the connection, it just never answers: don't wait long. */
const CHECK_TIMEOUT_MS = 3_000;
/** After the main engine fails, everything goes to the second one for this long. */
const COOLDOWN_MS = 2 * 60_000;
/** Together with the check, these stay under the 120 seconds the hosted function may run (vercel.json). */
const MAIN_TIMEOUT_MS = 20_000;
const COLD_START_MS = 90_000;

/** The engine hears Pidgin with its Nigerian English model. */
const engineLang = (lang: Lang) => (lang === "pcm" ? "en" : lang);

export function createVoice({ url, token, fallbackUrl, wake = async () => {}, fetch: f = fetch, now = Date.now }: Options): Voice {
  const main = url.replace(/\/+$/, "");
  const second = fallbackUrl?.replace(/\/+$/, "");
  let mainDownUntil = 0;
  let mainUsedAt = -Infinity;

  const healthy = (base: string, ms: number) =>
    f(`${base}/health`, { signal: AbortSignal.timeout(ms) }).then((r) => r.ok, () => false);

  async function call(base: string, ms: number, path: string, body: BodyInit, type: string): Promise<Response> {
    const res = await f(base + path, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": type },
      body,
      signal: AbortSignal.timeout(ms),
    });
    if (!res.ok) throw new EngineError(path, res.status);
    return res;
  }

  async function post(path: string, body: BodyInit, type: string): Promise<Response> {
    if (!second) return call(main, COLD_START_MS, path, body, type);
    let waking: Promise<void> | undefined;
    if (now() >= mainDownUntil) {
      const sentAt = now();
      if (sentAt - mainUsedAt < CHECK_AFTER_MS || (await healthy(main, CHECK_TIMEOUT_MS))) {
        try {
          const res = await call(main, MAIN_TIMEOUT_MS, path, body, type);
          mainUsedAt = sentAt;
          return res;
        } catch (e) {
          // A 4xx is about the request itself, such as a broken recording. The second engine would refuse it too.
          if (e instanceof EngineError && e.status < 500) throw e;
        }
      }
      mainDownUntil = now() + COOLDOWN_MS;
      waking = wake();
    }
    try {
      return await call(second, COLD_START_MS, path, body, type);
    } finally {
      await waking; // a hosted function may be frozen once it has answered, so don't leave this running
    }
  }

  return {
    async warm() {
      if (!second) return healthy(main, COLD_START_MS);
      if (await healthy(main, CHECK_TIMEOUT_MS)) return true;
      const [ready] = await Promise.all([healthy(second, COLD_START_MS), wake()]);
      return ready;
    },
    async transcribe(audio, lang) {
      const res = await post(`/transcribe?lang=${engineLang(lang)}`, audio, "application/octet-stream");
      return ((await res.json()) as { text: string }).text.trim();
    },
  };
}

/** Starts the main engine's AWS server. The key it uses should be allowed to do only that. */
function awsWaker(instanceId: string, region: string, accessKeyId: string, secretAccessKey: string) {
  return async () => {
    try {
      const { EC2Client, StartInstancesCommand } = await import("@aws-sdk/client-ec2");
      const ec2 = new EC2Client({ region, credentials: { accessKeyId, secretAccessKey } });
      await ec2.send(new StartInstancesCommand({ InstanceIds: [instanceId] }));
    } catch (e) {
      // Most often it is still shutting down from its last quiet spell. The next visitor asks again.
      console.warn("Couldn't start the main voice engine:", e instanceof Error ? e.name : "unknown error");
    }
  };
}

/** Null when no engine is set up. The demo still works: answers are typed. */
export function voiceFromEnv(env: Record<string, string | undefined> = process.env): Voice | null {
  const { ENGINE_URL, ENGINE_FALLBACK_URL, ENGINE_TOKEN, ENGINE_AWS_INSTANCE_ID, ENGINE_AWS_REGION, ENGINE_AWS_ACCESS_KEY_ID, ENGINE_AWS_SECRET_ACCESS_KEY } = env;
  if (!ENGINE_URL || !ENGINE_TOKEN) return null;
  return createVoice({
    url: ENGINE_URL,
    fallbackUrl: ENGINE_FALLBACK_URL || undefined,
    token: ENGINE_TOKEN,
    wake: ENGINE_AWS_INSTANCE_ID && ENGINE_AWS_ACCESS_KEY_ID && ENGINE_AWS_SECRET_ACCESS_KEY
      ? awsWaker(ENGINE_AWS_INSTANCE_ID, ENGINE_AWS_REGION || "us-east-1", ENGINE_AWS_ACCESS_KEY_ID, ENGINE_AWS_SECRET_ACCESS_KEY)
      : undefined,
  });
}
