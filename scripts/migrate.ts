// Applies db/schema.sql to DATABASE_URL / POSTGRES_URL. Usage: npm run db:migrate
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { closePool, getPool } from "../src/lib/db";

async function main() {
  const sql = readFileSync(join(__dirname, "..", "db", "schema.sql"), "utf8");
  await getPool().query(sql);
  console.log("Migration applied (db/schema.sql).");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exitCode = 1;
  })
  .finally(closePool);
