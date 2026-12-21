// Weekly digest, rendered as styled HTML (structured fields, not the raw markdown string).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { buildDigest } from "@/lib/digest";
import { describeChange, saleDateLabel, streetTown } from "@/lib/format";
import { GEOGRAPHY_LABEL } from "@/lib/geography";
import type { LeadRow } from "@/lib/types";

export const metadata = { title: "Weekly digest — Distressed Property Leads" };

function money(v: string | null): string {
  return v === null ? "—" : `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function Unavailable() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-8">
      <h1 className="text-xl font-bold break-words">Leads are temporarily unavailable</h1>
      <p className="mt-2 text-slate-600">Please try again shortly.</p>
    </main>
  );
}

function NewLeadsTable({ rows }: { rows: LeadRow[] }) {
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-100 text-slate-700">
          <tr>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Address</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Sale date</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Status</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Type</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Deposit</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Registry</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Confidence</th>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Source</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((l) => (
            <tr key={l.id} className="align-top hover:bg-slate-50">
              <td className="px-3 py-2 min-w-[14rem]">{streetTown(l.address)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{saleDateLabel(l.sale_date)}</td>
              <td className="px-3 py-2">{l.status}</td>
              <td className="px-3 py-2 text-xs">{l.lead_type}</td>
              <td className="px-3 py-2 whitespace-nowrap">{money(l.deposit_usd)}</td>
              <td className="px-3 py-2 text-xs break-words min-w-[7rem]">{l.registry_ref ?? "—"}</td>
              <td className="px-3 py-2">{l.confidence}</td>
              <td className="px-3 py-2 text-xs">
                <a href={l.source_url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                  {l.source_name}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="mx-auto w-full min-w-0 max-w-3xl p-8 text-sm text-slate-500">Loading digest…</main>}>
      <DigestView />
    </Suspense>
  );
}

async function DigestView() {
  await connection();

  let digest: Awaited<ReturnType<typeof buildDigest>> | null = null;
  try {
    digest = await buildDigest();
  } catch (err) {
    console.error("[digest] failed to build digest", err);
  }

  if (!digest) return <Unavailable />;

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl space-y-6 p-8">
      <header className="min-w-0 break-words">
        <h1 className="text-xl font-bold">Weekly digest — {GEOGRAPHY_LABEL}</h1>
        <p className="mt-1 text-xs text-slate-500">
          Generated {new Date(digest.generatedAt).toLocaleString("en-US", { timeZone: "America/New_York" })} ET ·
          changes since {new Date(digest.since).toLocaleString("en-US", { timeZone: "America/New_York" })} ET
        </p>
      </header>

      {digest.newLeads.length === 0 && digest.changes.length === 0 ? (
        <p className="text-sm text-slate-600">No changes this week.</p>
      ) : (
        <>
          {digest.newLeads.length > 0 && (
            <section className="min-w-0 space-y-2">
              <h2 className="text-lg font-semibold">New leads ({digest.newLeads.length})</h2>
              <NewLeadsTable rows={digest.newLeads} />
            </section>
          )}
          {digest.changes.length > 0 && (
            <section className="min-w-0 space-y-2">
              <h2 className="text-lg font-semibold">Status changes ({digest.changes.length})</h2>
              <ul className="space-y-1.5 text-sm break-words [overflow-wrap:anywhere]">
                {digest.changes.map((c) => (
                  <li key={c.id} className="leading-snug">{describeChange(c)}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {digest.unverifiedCount > 0 && (
        <p className="text-xs text-slate-600">
          {digest.unverifiedCount} unverified lead(s) held separately — not confirmed by a primary source.
        </p>
      )}

      {digest.sourceProblems.length > 0 && (
        <section className="min-w-0 space-y-2">
          <h2 className="text-lg font-semibold">Source problems</h2>
          <ul className="space-y-1 text-sm text-slate-600 break-words [overflow-wrap:anywhere]">
            {digest.sourceProblems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </section>
      )}

      <footer className="space-y-2 pb-6 text-xs text-slate-500">
        <p>Leads only — not title or legal clearance. Confirm at the registry before bidding.</p>
        <p className="flex flex-wrap gap-x-3">
          <Link href="/" className="text-sky-700 hover:underline">← Back to dashboard</Link>
          <a href="/api/digest" className="text-sky-700 hover:underline">Raw markdown</a>
        </p>
      </footer>
    </main>
  );
}
