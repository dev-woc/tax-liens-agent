// Parse-only check against live pages (or saved HTML files). No database needed.
// Usage:
//   npm run parse-check                       # fetch live pages
//   npm run parse-check -- bsa.html pesco.html sullivan.html  # parse saved copies instead
import { readFileSync } from "node:fs";
import { parseBayStatePage, SOURCE_PAGE as BSA_PAGE } from "../src/lib/sources/baystateauction";
import { parsePescoPage, SOURCE_PAGE as PESCO_PAGE } from "../src/lib/sources/pesco";
import { parseSullivanPage, SOURCE_PAGE as SULLIVAN_PAGE } from "../src/lib/sources/sullivan";
import { fetchText } from "../src/lib/sources/http";

async function load(fileArg: string | undefined, url: string): Promise<string> {
  if (fileArg) return readFileSync(fileArg, "utf8");
  const r = await fetchText(url);
  if (!r.ok) throw new Error(r.detail);
  return r.text;
}

async function main() {
  const [bsaFile, pescoFile, sullivanFile] =process.argv.slice(2);

  const bsa = parseBayStatePage(await load(bsaFile, BSA_PAGE));
  console.log(`\n== Bay State Auction: ${bsa.totalRows} rows on page, ${bsa.leads.length} in area ==`);
  console.table(bsa.leads.map((l) => ({ address: l.address, date: l.sale_date, time: l.sale_time, status: l.status, registry: l.registry_ref, deposit: l.deposit_usd })));

  const pesco = parsePescoPage(await load(pescoFile, PESCO_PAGE));
  console.log(`\n== pesco.com: ${pesco.totalRows} blocks on page, ${pesco.leads.length} in area ==`);
  console.table(pesco.leads.map((l) => ({ address: l.address, date: l.sale_date, time: l.sale_time, status: l.status, type: l.lead_type, deposit: l.deposit_usd })));

  const sullivan = parseSullivanPage(await load(sullivanFile, SULLIVAN_PAGE));
  console.log(`\n== Sullivan & Sullivan: ${sullivan.totalRows} rows on page, ${sullivan.leads.length} in area ==`);
  console.table(sullivan.leads.map((l) => ({ address: l.address, date: l.sale_date, time: l.sale_time, status: l.status, type: l.lead_type })));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
