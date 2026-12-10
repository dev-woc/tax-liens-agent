// Print the weekly digest (markdown) for the latest run. Usage:
//   npm run digest
//   npm run digest -- --since 2026-12-01T00:00:00Z
import { closePool } from "../src/lib/db";
import { buildDigest } from "../src/lib/digest";

const i = process.argv.indexOf("--since");
const since = i > 0 ? new Date(process.argv[i + 1]) : undefined;

buildDigest({ since })
  .then((d) => console.log(d.markdown))
  .catch((err) => {
    console.error("Digest failed:", err);
    process.exitCode = 1;
  })
  .finally(closePool);
