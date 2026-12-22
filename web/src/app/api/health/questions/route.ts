import { questionHealth } from "@/server/live/questionHealth";

/** For a monitor: 200 while questions get answers, 503 with what is wrong. Slower to fail than `/api/health`, which the deploy polls. */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = await questionHealth();
    return Response.json({ ok: health.problem === null, ...health }, { status: health.problem === null ? 200 : 503 });
  } catch {
    return Response.json({ ok: false, problem: "the database did not answer", testedAt: null }, { status: 503 });
  }
}
