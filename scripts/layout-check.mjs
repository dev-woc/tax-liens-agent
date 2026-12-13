#!/usr/bin/env node
// WAY-192 headless runtime layout check. See docs/way-192-layout-check.md.
//
//   node scripts/layout-check.mjs [baseUrl=http://localhost:3000] [--shots=/tmp/way-192]
//   node scripts/layout-check.mjs --serve --database-url=postgres://postgres@localhost:54329/postgres [--port=3100]
//
// For each URL x viewport width (height 900) this checks:
//   (a) document.documentElement.scrollWidth <= innerWidth           (all widths)
//   (b) aside.right <= main.right + 1 and aside.right <= innerWidth  (1280, 1440)
//   (c) WAY-193: the table is hidden below md; the `main ul.md:hidden`  (375)
//       card list is visible, has >= 1 li, every li.right <= innerWidth
//       and each li has a status pill, confidence badge and a[href];
//       header, form and aside rect widths are each <= innerWidth
//   (d) WAY-193: first `tbody td` width >= 200px and every `tbody tr` (1440)
//       height <= 130px
// It prints one result line per check:
//   <PASS|FAIL> <width>px <url> <check-id> <measurements>
// followed by a summary line. Exit code: 0 = all pass, 1 = any FAIL, 2 = Playwright/Chromium
// unavailable or the page could not be loaded.
// The browser always runs headless and screenshots are written to disk, never displayed.

const URLS = ["/", "/?sort=town&dir=asc", "/?status=Upcoming", "/?sort=sale_date&dir=desc", "/?sort=confidence&dir=desc"];
const WIDTHS = [375, 768, 1280, 1440];
const HEIGHT = 900;
const TOL = 1;
// WAY-193 desktop table shape: address column >= 200px, no row taller than ~6 lines (20px + padding).
const MIN_ADDR_TD = 200;
const MAX_ROW_H = 130;

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const shotsDir = flag("shots") ?? "/tmp/way-192";
// --serve: start `next start` (an existing `npm run build` is required) on --port (default
// 3100), with DATABASE_URL=--database-url, run the checks against it, then stop it.
const serve = args.includes("--serve");
const port = Number(flag("port") ?? 3100);
const base = serve
  ? `http://localhost:${port}`
  : (args.find((a) => !a.startsWith("--")) ?? "http://localhost:3000").replace(/\/$/, "");

// --simulate-regression: negative control. Injects CSS that restores the pre-fix tracks
// (`grid lg:grid-cols-[1fr_22rem]`: an implicit `auto` column below lg, `1fr` = minmax(auto,1fr)
// at lg+, and min-width:auto on grid items) so the run proves the checks can FAIL.
const simulateRegression = args.includes("--simulate-regression");
const REGRESSION_CSS = `
  main > div.grid { grid-template-columns: none !important; }
  main > div.grid > *, main { min-width: auto !important; }
  @media (min-width: 64rem) { main > div.grid { grid-template-columns: 1fr 22rem !important; } }
`;

async function startServer() {
  const { spawn } = await import("node:child_process");
  const env = { ...process.env };
  const dbUrl = flag("database-url");
  if (dbUrl) env.DATABASE_URL = dbUrl;
  const child = spawn("npx", ["next", "start", "-p", String(port)], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // own process group, so stop() kills next's children too
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  };
  process.on("exit", stop);
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) break;
    try {
      const r = await fetch(base + "/");
      if (r.status < 500) return stop;
    } catch {
      /* not up yet */
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  stop();
  console.error(`next start did not come up on ${base}. Server output:\n${log}`);
  process.exit(2);
}

async function loadChromium() {
  try {
    return (await import("playwright")).chromium;
  } catch {
    /* fall through */
  }
  try {
    const { chromium } = await import("playwright-core");
    const executablePath = process.env.CHROMIUM_PATH;
    if (!executablePath) throw new Error("playwright-core needs CHROMIUM_PATH");
    return { launch: (o) => chromium.launch({ ...o, executablePath }) };
  } catch {
    return null;
  }
}

function slug(u) {
  return u === "/" ? "root" : u.replace(/^\/\?/, "").replace(/[^a-z0-9]+/gi, "-").replace(/-+$/, "");
}

// Runs in the page. It must be self-contained because it is serialized by Playwright.
function measure() {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width) };
  };
  const wrap = document.querySelector("main div.overflow-x-auto");
  const iw = window.innerWidth;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    const b = el.getBoundingClientRect();
    if (b.right > iw + 1 && b.width > 0) {
      // Skip elements that are clipped inside a horizontal scroller (that is intended).
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== document.body) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") {
          const pb = p.getBoundingClientRect();
          if (pb.right <= iw + 1) { clipped = true; break; }
        }
        p = p.parentElement;
      }
      if (!clipped) {
        offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/).join(".")} right=${Math.round(b.right)}`);
      }
    }
  }
  return {
    iw,
    docSW: document.documentElement.scrollWidth,
    main: r(document.querySelector("main")),
    aside: r(document.querySelector("aside")),
    header: r(document.querySelector("main header")),
    form: r(document.querySelector("main form")),
    wrap: wrap ? { ...r(wrap), sw: wrap.scrollWidth, cw: wrap.clientWidth } : null,
    rows: document.querySelectorAll("main table tbody tr").length,
    // WAY-193: mobile card lists (`ul.md:hidden`, one per LeadsTable).
    cards: (() => {
      const lists = [...document.querySelectorAll("main ul.md\\:hidden")];
      const items = lists.flatMap((ul) => [...ul.querySelectorAll(":scope > li")]);
      const visible = lists.some((ul) => getComputedStyle(ul).display !== "none");
      let maxRight = 0;
      const missing = [];
      items.forEach((li, i) => {
        maxRight = Math.max(maxRight, Math.round(li.getBoundingClientRect().right));
        const lacks = [];
        if (!li.querySelector('span[class*="rounded-full"]')) lacks.push("status-pill");
        if (!li.querySelector('span[class*="ring-1"]')) lacks.push("confidence-badge");
        if (!li.querySelector("a[href]")) lacks.push("source-link");
        if (lacks.length) missing.push(`li#${i}:${lacks.join("+")}`);
      });
      return { lists: lists.length, items: items.length, visible, maxRight, missing: missing.slice(0, 5) };
    })(),
    // WAY-193: desktop table shape (first table only).
    table: (() => {
      const td = document.querySelector("main table tbody td");
      const trs = [...document.querySelectorAll("main table tbody tr")];
      return {
        firstTdWidth: td ? Math.round(td.getBoundingClientRect().width) : null,
        maxRowHeight: trs.reduce((m, tr) => Math.max(m, Math.round(tr.getBoundingClientRect().height)), 0),
      };
    })(),
    offenders: offenders.slice(0, 10),
  };
}

function evaluate(width, url, m) {
  const out = [];
  const add = (ok, id, detail) => out.push({ ok, id, detail });
  add(m.docSW <= m.iw, "a:doc-scrollWidth", `scrollWidth=${m.docSW} innerWidth=${m.iw}`);
  if (width >= 1280) {
    if (!m.aside || !m.main) {
      add(false, "b:aside-in-main", `missing ${!m.aside ? "<aside>" : "<main>"}`);
    } else {
      add(
        m.aside.right <= m.main.right + TOL && m.aside.right <= m.iw + TOL,
        "b:aside-in-main",
        `aside=${m.aside.left}->${m.aside.right} main=${m.main.left}->${m.main.right} innerWidth=${m.iw}`,
      );
    }
  }
  if (width === 1440) {
    const t = m.table;
    add(
      t.firstTdWidth !== null && t.firstTdWidth >= MIN_ADDR_TD,
      "d:addr-td-width",
      t.firstTdWidth === null ? "no `main table tbody td` (seed the fixture)" : `width=${t.firstTdWidth} min=${MIN_ADDR_TD}`,
    );
    add(t.maxRowHeight > 0 && t.maxRowHeight <= MAX_ROW_H, "d:row-height", `maxRowHeight=${t.maxRowHeight} max=${MAX_ROW_H}`);
  }
  if (width === 375) {
    // WAY-193: below md the table wrapper is display:none and a card list replaces it, so the
    // old c:table-scrolls / c:wrap-width checks no longer apply.
    const c = m.cards;
    add(
      c.visible && c.items > 0 && c.maxRight <= m.iw + TOL && c.missing.length === 0,
      "c:cards",
      `lists=${c.lists} visible=${c.visible} items=${c.items} maxRight=${c.maxRight} innerWidth=${m.iw}` +
        (c.missing.length ? ` missing=${c.missing.join(",")}` : ""),
    );
    for (const k of ["header", "form", "aside"]) {
      const el = m[k];
      add(!!el && el.width <= m.iw, `c:${k}-width`, el ? `width=${el.width} innerWidth=${m.iw}` : "element missing");
    }
  }
  return out;
}

async function main() {
  const chromium = await loadChromium();
  if (!chromium) {
    console.error(
      "Playwright is not available. To run this check without touching package.json:\n" +
        "  npm i --no-save playwright && npx playwright install chromium-headless-shell\n" +
        "(or install playwright-core and set CHROMIUM_PATH to a Chromium binary)",
    );
    process.exit(2);
  }
  if (simulateRegression) console.log("NOTE --simulate-regression: pre-fix CSS injected; FAILs are expected");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(shotsDir, { recursive: true });

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (e) {
    console.error(`Could not launch headless Chromium: ${e.message}\nTry: npx playwright install chromium-headless-shell`);
    process.exit(2);
  }
  const stopServer = serve ? await startServer() : () => {};

  let fails = 0;
  let total = 0;
  const offenderLog = [];
  try {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: HEIGHT } });
      const page = await ctx.newPage();
      for (const url of URLS) {
        const res = await page.goto(base + url, { waitUntil: "networkidle" });
        if (!res || !res.ok()) {
          console.error(`Could not load ${base + url}: HTTP ${res?.status()}`);
          process.exitCode = 2;
          return;
        }
        // Server component streams under <Suspense>, so wait for the real dashboard, not the fallback.
        await page.waitForSelector("main form", { timeout: 15000 }).catch(() => {});
        if (simulateRegression) await page.addStyleTag({ content: REGRESSION_CSS });
        const m = await page.evaluate(measure);
        const shot = `${shotsDir}/${width}-${slug(url)}.png`;
        await page.screenshot({ path: shot, fullPage: true });
        for (const r of evaluate(width, url, m)) {
          total++;
          if (!r.ok) fails++;
          console.log(`${r.ok ? "PASS" : "FAIL"} ${String(width).padStart(4)}px ${url.padEnd(26)} ${r.id.padEnd(18)} ${r.detail}`);
        }
        if (m.rows === 0) console.log(`WARN ${String(width).padStart(4)}px ${url.padEnd(26)} leads table has 0 rows (check is weak without fixture data)`);
        if (m.offenders.length) offenderLog.push({ width, url, offenders: m.offenders });
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    stopServer();
  }

  for (const o of offenderLog) {
    console.log(`OFFENDERS ${o.width}px ${o.url}:`);
    for (const x of o.offenders) console.log(`  ${x}`);
  }
  console.log(`SUMMARY ${fails === 0 ? "PASS" : "FAIL"} ${total - fails}/${total} checks passed; screenshots in ${shotsDir}`);
  if (fails > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
