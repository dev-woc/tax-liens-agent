// GET /api/digest — render the digest for the most recent run as markdown.
// Optional ?since=ISO-8601 overrides the window. ?format=json returns structured data.
import { connection } from "next/server";
import { buildDigest } from "@/lib/digest";

export async function GET(request: Request) {
  await connection(); // always render at request time (never prerender DB reads at build)
  const url = new URL(request.url);
  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  if (since && Number.isNaN(since.getTime())) {
    return Response.json({ error: "Invalid ?since date" }, { status: 400 });
  }
  try {
    const digest = await buildDigest({ since });
    if (url.searchParams.get("format") === "json") return Response.json(digest);
    return new Response(digest.markdown, {
      headers: { "Content-Type": "text/markdown; charset=utf-8" },
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
