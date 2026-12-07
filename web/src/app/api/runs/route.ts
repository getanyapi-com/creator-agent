import { signInRequired, viewerId } from "@/auth/session";
import { readAsk, refusalResponse } from "@/server/askRequest";
import { startRun } from "@/server/liveRun";

/**
 * Starts a real question for the signed-in account, on the tier the server grants it (`readAsk`); the browser
 * goes to /t/<id> and follows it there.
 */
export async function POST(request: Request) {
  const userId = await viewerId();
  if (userId === null) return signInRequired();
  const ask = await readAsk(request, userId);
  if (ask instanceof Response) return ask;
  const started = await startRun(ask.question, userId, ask.tier);
  return "refused" in started ? refusalResponse(started) : Response.json(started);
}
