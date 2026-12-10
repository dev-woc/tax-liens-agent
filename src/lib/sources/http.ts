// Shared HTTP fetch with timeout and an honest, generic User-Agent.

export const USER_AGENT =
  "Mozilla/5.0 (compatible; tax-liens-agent/0.5; personal deal-sourcing tool; weekly)";

export type FetchTextResult =
  | { ok: true; status: number; text: string }
  | { ok: false; reason: "unreachable" | "http_error"; detail: string };

export async function fetchText(url: string, timeoutMs = 20_000): Promise<FetchTextResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, reason: "http_error", detail: `HTTP ${res.status} from ${url}` };
    }
    return { ok: true, status: res.status, text: await res.text() };
  } catch (err) {
    const e = err as Error & { cause?: { code?: string; message?: string } };
    const detail =
      e.name === "AbortError"
        ? `timed out after ${timeoutMs}ms fetching ${url}`
        : `${e.message}${e.cause?.code ? ` (${e.cause.code})` : ""} fetching ${url}`;
    return { ok: false, reason: "unreachable", detail };
  } finally {
    clearTimeout(timer);
  }
}
