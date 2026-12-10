// POST /api/run — run the pipeline on demand and return a per-source JSON summary.
// Guarded by CRON_SECRET (Authorization: Bearer <secret>) when that env var is set.
import { authorize } from "@/lib/auth";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) return auth.response;

  const log: string[] = [];
  try {
    const summary = await runPipeline((line) => {
      console.log(line);
      log.push(line);
    });
    return Response.json({
      runId: summary.runId,
      startedAt: summary.startedAt,
      finishedAt: summary.finishedAt,
      sources: summary.sources.map((s) => ({
        source: s.source,
        fetched: s.fetched,
        new: s.new,
        updated: s.updated,
        errors: s.errors,
        ok: s.ok,
        totalRowsOnPage: s.totalRows,
        changed: s.changed,
      })),
      log,
    });
  } catch (err) {
    console.error("Pipeline run failed:", err);
    return Response.json({ error: (err as Error).message, log }, { status: 500 });
  }
}
