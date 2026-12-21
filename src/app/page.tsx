// Leads dashboard (server component). Sorting and filtering are driven by the URL query
// string (?sort=town&dir=asc&town=Malden&status=Upcoming), so every view is linkable and no
// client JS is needed.
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { databaseUrl } from "@/lib/db";
import { normalizeParams, qs, type SP } from "@/lib/dashboard-params";
import { describeChange, saleDateLabel, shortDate, streetTown } from "@/lib/format";
import { lastRun, listLeads, recentHistory } from "@/lib/queries";
import type { Confidence, LeadRow, LeadStatus, StatusHistoryRow } from "@/lib/types";

const STATUSES: LeadStatus[] = ["Upcoming", "Postponed", "Cancelled", "Closed", "Listed"];
const SORT_KEYS = ["town", "status", "confidence", "sale_date"] as const;
type SortKey = (typeof SORT_KEYS)[number];
const SORT_LABELS: Record<SortKey, string> = {
  town: "Town",
  sale_date: "Sale date",
  status: "Status",
  confidence: "Confidence",
};

const CONF_RANK: Record<Confidence, number> = { High: 0, Medium: 1, Low: 2 };
const STATUS_RANK: Record<LeadStatus, number> = {
  Upcoming: 0, Postponed: 1, Cancelled: 2, Closed: 3, Listed: 4, Unverified: 5,
};

function compare(a: LeadRow, b: LeadRow, key: SortKey): number {
  switch (key) {
    case "town":
      return a.town.localeCompare(b.town) || a.address.localeCompare(b.address);
    case "status":
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "confidence":
      return CONF_RANK[a.confidence] - CONF_RANK[b.confidence];
    case "sale_date":
      // Nulls (no date, e.g. cancelled/sold) sort last in ascending order.
      if (a.sale_date === b.sale_date) return 0;
      if (!a.sale_date) return 1;
      if (!b.sale_date) return -1;
      return a.sale_date.localeCompare(b.sale_date);
  }
}

function ConfidenceBadge({ c }: { c: Confidence }) {
  const cls =
    c === "High"
      ? "bg-emerald-100 text-emerald-800 ring-emerald-300"
      : c === "Medium"
        ? "bg-amber-100 text-amber-800 ring-amber-300"
        : "bg-rose-100 text-rose-800 ring-rose-300";
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ring-1 ${cls}`}>{c}</span>;
}

function StatusPill({ s }: { s: LeadStatus }) {
  const cls: Record<LeadStatus, string> = {
    Upcoming: "bg-sky-100 text-sky-800",
    Postponed: "bg-violet-100 text-violet-800",
    Cancelled: "bg-slate-200 text-slate-700 line-through decoration-slate-400",
    Closed: "bg-slate-200 text-slate-700",
    Listed: "bg-teal-100 text-teal-800",
    Unverified: "bg-rose-100 text-rose-800",
  };
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${cls[s]}`}>{s}</span>;
}

function money(v: string | null): string {
  return v === null ? "—" : `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function LeadsTable({
  rows,
  sp,
  sortable,
  sort,
  dir,
}: {
  rows: LeadRow[];
  sp: SP;
  sortable: boolean;
  sort: SortKey;
  dir: "asc" | "desc";
}) {
  // Shared by the desktop table headers and the mobile "Sort by" row.
  const sortLink = (label: string, key: SortKey) => {
    const active = sort === key;
    const nextDir = active && dir === "asc" ? "desc" : "asc";
    const href = qs(sp, { sort: key, dir: nextDir });
    return (
      <a href={href} className="inline-flex items-center gap-1 min-h-6 py-1 hover:underline">
        {label}{" "}
        {active ? (
          dir === "asc" ? (
            <span aria-hidden="true">▲</span>
          ) : (
            <span aria-hidden="true">▼</span>
          )
        ) : (
          <span aria-hidden="true" className="text-slate-400">↕</span>
        )}
        <span className="sr-only">, sort by {label} {nextDir === "asc" ? "ascending" : "descending"}</span>
      </a>
    );
  };
  const header = (label: string, key?: SortKey) => {
    if (!key || !sortable) return <th scope="col" className="px-3 py-2 text-left font-semibold whitespace-nowrap">{label}</th>;
    return (
      <th
        scope="col"
        aria-sort={sort === key ? (dir === "asc" ? "ascending" : "descending") : "none"}
        className="px-3 py-2 text-left font-semibold whitespace-nowrap"
      >
        {sortLink(label, key)}
      </th>
    );
  };
  return (
    <>
      {sortable && (
        <div className="md:hidden mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Sort by</span>
          {sortLink("Town", "town")}
          {sortLink("Sale date", "sale_date")}
          {sortLink("Status", "status")}
          {sortLink("Confidence", "confidence")}
        </div>
      )}
      <ul className="space-y-3 md:hidden">
        {rows.map((l) => (
          <li
            key={l.id}
            className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm break-words [overflow-wrap:anywhere]"
          >
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{streetTown(l.address).replace(`, ${l.town}`, "")}</span>
              <span className="text-xs text-slate-500">{l.town}</span>
            </div>
            {l.property_type && (
              <div className="line-clamp-2 text-xs text-slate-500" title={l.property_type}>
                {l.property_type}
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusPill s={l.status} />
              <ConfidenceBadge c={l.confidence} />
            </div>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              <dt className="text-slate-500">Sale date</dt>
              <dd>
                {saleDateLabel(l.sale_date)}
                {l.sale_time && <span className="text-slate-500"> · {l.sale_time}</span>}
              </dd>
              <dt className="text-slate-500">Deposit</dt>
              <dd>{money(l.deposit_usd)}</dd>
              <dt className="text-slate-500">Registry</dt>
              <dd>{l.registry_ref ?? "—"}</dd>
              <dt className="text-slate-500">Type</dt>
              <dd>{l.lead_type}</dd>
              <dt className="text-slate-500">Source</dt>
              <dd>
                <a
                  href={l.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-6 items-center py-1 text-sky-700 hover:underline"
                >
                  {l.source_name}
                </a>
              </dd>
              <dt className="text-slate-500">Last checked</dt>
              <dd className="text-slate-500">{shortDate(l.last_checked)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="hidden md:block max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <caption className="sr-only">
            {sortable
              ? `Verified leads, sorted by ${SORT_LABELS[sort]} ${dir === "asc" ? "ascending" : "descending"}`
              : "Unverified leads"}
          </caption>
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              {header("Address")}
              {header("Town", "town")}
              {header("Sale date", "sale_date")}
              {header("Status", "status")}
              {header("Confidence", "confidence")}
              {header("Type")}
              {header("Deposit")}
              {header("Registry")}
              {header("Source")}
              {header("Last checked")}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((l) => (
              <tr key={l.id} className="align-top hover:bg-slate-50">
                <td className="px-3 py-2 min-w-[14rem]">
                  <div className="font-medium">{streetTown(l.address).replace(`, ${l.town}`, "")}</div>
                  {l.property_type && (
                    <div className="line-clamp-2 text-xs text-slate-500" title={l.property_type}>
                      {l.property_type}
                    </div>
                  )}
                  {l.property_type && l.property_type.length > 120 && (
                    <details>
                      <summary className="cursor-pointer text-xs text-sky-700">more</summary>
                      <div className="text-xs text-slate-500">{l.property_type}</div>
                    </details>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{l.town}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {saleDateLabel(l.sale_date)}
                  {l.sale_time && <div className="text-xs text-slate-500">{l.sale_time}</div>}
                </td>
                <td className="px-3 py-2"><StatusPill s={l.status} /></td>
                <td className="px-3 py-2"><ConfidenceBadge c={l.confidence} /></td>
                <td className="px-3 py-2 text-xs">{l.lead_type}</td>
                <td className="px-3 py-2 whitespace-nowrap">{money(l.deposit_usd)}</td>
                <td className="px-3 py-2 text-xs break-words min-w-[7rem]">{l.registry_ref ?? "—"}</td>
                <td className="px-3 py-2 text-xs">
                  <a href={l.source_url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                    {l.source_name}
                  </a>
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-500">{shortDate(l.last_checked)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function WhatChanged({ rows }: { rows: StatusHistoryRow[] }) {
  return (
    <aside className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-2 text-base font-semibold">What changed</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No changes recorded since the last check.</p>
      ) : (
        <ul className="space-y-1.5 text-sm break-words [overflow-wrap:anywhere]">
          {rows.map((h) => (
            <li key={h.id} className="leading-snug">{describeChange(h)}</li>
          ))}
        </ul>
      )}
    </aside>
  );
}

function Unavailable({ retry }: { retry?: boolean }) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-8">
      <h1 className="text-xl font-bold break-words">Leads are temporarily unavailable</h1>
      <p className="mt-2 text-slate-600 [overflow-wrap:anywhere]">Please try again shortly.</p>
      {retry && (
        <p className="mt-4">
          <Link href="/" className="text-sky-700 hover:underline">Retry</Link>
        </p>
      )}
    </main>
  );
}

export default function Page(props: PageProps<"/">) {
  // cacheComponents is on: request-time data (searchParams, DB) must sit under <Suspense>.
  return (
    <Suspense fallback={<main className="mx-auto w-full min-w-0 max-w-7xl p-6 text-sm text-slate-500">Loading leads…</main>}>
      <Dashboard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;

  if (!databaseUrl()) {
    console.error("[dashboard] database URL not configured");
    return <Unavailable />;
  }

  let leads: LeadRow[];
  let history: StatusHistoryRow[];
  let run: Awaited<ReturnType<typeof lastRun>>;
  try {
    [leads, history, run] = await Promise.all([listLeads(), recentHistory(15), lastRun()]);
  } catch (err) {
    console.error("[dashboard] failed to load leads", err);
    return <Unavailable retry />;
  }

  const towns = [...new Set(leads.map((l) => l.town))].sort();

  const normalized = normalizeParams(sp, { towns, statuses: STATUSES, sortKeys: SORT_KEYS });
  if (normalized.needsRedirect) {
    redirect(normalized.cleanedQuery);
  }

  const townFilter = normalized.town;
  const statusFilter = normalized.status;
  const sort = (normalized.sort as SortKey | undefined) ?? "sale_date";
  const dir = normalized.dir ?? "asc";

  // PRD: unverified leads are shown separately, never merged into the main table.
  const isUnverified = (l: LeadRow) => l.status === "Unverified" || l.confidence === "Low";
  const main = leads
    .filter((l) => !isUnverified(l))
    .filter((l) => !townFilter || l.town === townFilter)
    .filter((l) => !statusFilter || l.status === statusFilter)
    .sort((a, b) => (dir === "desc" ? -1 : 1) * compare(a, b, sort));
  const unverified = leads.filter(isUnverified);

  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl space-y-6 p-6">
      <header className="min-w-0 break-words">
        <h1 className="text-2xl font-bold">Distressed Property Leads — Massachusetts</h1>
        <p className="text-sm text-slate-600">
          All Massachusetts cities and towns. Sources: Bay State Auction, Paul E. Saperstein Co. (pesco.com),
          Sullivan &amp; Sullivan Auctioneers.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {run
            ? `Last updated: ${new Date(run.started_at).toLocaleString("en-US", { timeZone: "America/New_York" })} ET${run.finished_at ? "" : " (did not finish)"}`
            : "Not updated yet."}{" "}
          ·{" "}
          <a className="inline-flex min-h-6 items-center py-1 text-sky-700 hover:underline" href="/digest">
            Weekly digest
          </a>
        </p>
      </header>

      <form method="get" className="flex min-w-0 flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm">
        <label className="flex min-w-0 max-w-full flex-col">
          <span className="text-xs text-slate-500">Town</span>
          <select name="town" defaultValue={townFilter ?? ""} className="max-w-full rounded border border-slate-300 px-2 py-1">
            <option value="">All towns</option>
            {towns.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col">
          <span className="text-xs text-slate-500">Status</span>
          <select name="status" defaultValue={statusFilter ?? ""} className="max-w-full rounded border border-slate-300 px-2 py-1">
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        {normalized.sort && <input type="hidden" name="sort" value={normalized.sort} />}
        {normalized.dir && <input type="hidden" name="dir" value={normalized.dir} />}
        <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700">
          Apply
        </button>
        {(townFilter || statusFilter) && (
          <a
            href={qs(sp, { town: undefined, status: undefined })}
            className="inline-flex min-h-6 items-center py-1 text-sky-700 hover:underline"
          >
            Clear filters
          </a>
        )}
        <span className="ml-auto text-xs text-slate-500">
          {main.length} of {leads.length - unverified.length} verified leads
        </span>
      </form>

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0">
          {main.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              {leads.length === 0
                ? "No leads recorded yet. The sources currently list nothing in this area."
                : "No leads match these filters."}
            </p>
          ) : (
            <LeadsTable rows={main} sp={sp} sortable sort={sort} dir={dir} />
          )}
        </section>
        <WhatChanged rows={history} />
      </div>

      {unverified.length > 0 && (
        <section className="min-w-0 space-y-2 border-t-4 border-dashed border-rose-200 pt-4">
          <h2 className="text-lg font-semibold text-rose-900">Unverified leads ({unverified.length})</h2>
          <p className="text-xs text-slate-600">
            Low-confidence leads not yet confirmed by a primary source. Shown for reference only.
          </p>
          <LeadsTable rows={unverified} sp={sp} sortable={false} sort={sort} dir={dir} />
        </section>
      )}

      <footer className="pb-6 text-xs text-slate-500">
        Leads only — not title or legal clearance. Confirm at the registry before bidding.
      </footer>
    </main>
  );
}
