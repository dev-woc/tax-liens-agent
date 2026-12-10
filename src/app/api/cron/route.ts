// GET /api/cron — the weekly Vercel Cron entry point (see vercel.json).
//
// Schedule: "0 13 * * 1" = 13:00 UTC every Monday = 8:00 AM EST (9:00 AM during EDT; Vercel
// cron is UTC-only, so it drifts an hour in summer; intentional). Weekly matches the PRD's cadence for Melrose ("the same mechanism as the
// existing weekly Melrose monitor") and is gentle on small auctioneer sites (PRD risk: rate
// limits / blocking). Monday morning gives a fresh view of that week's sales.
//
// Vercel Cron issues a GET with `Authorization: Bearer $CRON_SECRET`. Runs the pipeline, then
// renders the digest for that run and returns both.
import { connection } from "next/server";
import { authorize } from "@/lib/auth";
import { buildDigest } from "@/lib/digest";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 60;

export async function GET(request: Request) {
  // cacheComponents prerenders GET handlers at build time unless they touch request data.
  // Never let `next build` run the pipeline: wait for a real request first.
  await connection();
  const auth = authorize(request);
  if (!auth.ok) return auth.response;

  try {
    const summary = await runPipeline();
    const digest = await buildDigest();
    console.log(digest.markdown);
    return Response.json({ summary, digest: digest.markdown });
  } catch (err) {
    console.error("Cron run failed:", err);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
