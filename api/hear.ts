import { voiceApi } from "../src/voice-api.ts";

export const POST = (request: Request) => voiceApi.hear(request);
