// Run the v0.5 pipeline once from the command line. Usage: npm run pipeline
import { closePool } from "../src/lib/db";
import { runPipeline } from "../src/lib/pipeline";

runPipeline()
  .then((summary) => {
    console.log("\nSummary:");
    console.table(
      summary.sources.map((s) => ({
        source: s.source,
        ok: s.ok,
        rowsOnPage: s.totalRows,
        fetched: s.fetched,
        new: s.new,
        updated: s.updated,
        changed: s.changed,
        errors: s.errors.length,
      })),
    );
  })
  .catch((err) => {
    console.error("Pipeline failed:", err);
    process.exitCode = 1;
  })
  .finally(closePool);
