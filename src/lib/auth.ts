// Bearer-token guard. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the
// CRON_SECRET env var is set on the project. If CRON_SECRET is unset (local dev), requests
// are allowed — EXCEPT in production, where an unset secret fails closed.

export function authorize(request: Request): { ok: true } | { ok: false; response: Response } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    if (process.env.VERCEL_ENV === "production") {
      return {
        ok: false,
        response: Response.json({ error: "CRON_SECRET is not configured" }, { status: 500 }),
      };
    }
    return { ok: true };
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { ok: true };
}
