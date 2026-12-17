import { voiceApi } from "../src/voice-api.ts";

export const GET = () => voiceApi.status();
export const POST = (request: Request) => voiceApi.wake(request);
