import { signInRequired, viewerId } from "@/auth/session";
import { readAsk, refusalResponse } from "@/server/askRequest";
import { startFollowUp } from "@/server/liveRun";

interface Params {
  params: Promise<{ id: string }>;
}

/**
 * Starts a follow-up in the thread whose first question is `id`, for that question's asker only, on the tier the
 * server grants them (`readAsk`). It answers the follow-up's id and its thread's; the page goes on following the thread.
 */
export async function POST(request: Request, { params }: Params) {
  const userId = await viewerId();
  if (userId === null) return signInRequired();
  const ask = await readAsk(request, userId);
  if (ask instanceof Response) return ask;
  const started = await startFollowUp((await params).id, ask.question, userId, ask.tier);
  return "refused" in started ? refusalResponse(started) : Response.json(started);
}
