// Bearer-token guard. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the
// CRON_SECRET env var is set on the project. Behaviour when CRON_SECRET is unset:
//   - VERCEL_ENV=production -> 500 (fail closed, misconfiguration)
//   - VERCEL_ENV unset (local dev) -> allowed
//   - any other VERCEL_ENV (preview, development) -> 401
import { timingSafeEqual } from "node:crypto";

type AuthResult = { ok: true } | { ok: false; response: Response };

const unauthorized = (): AuthResult => ({
  ok: false,
  response: Response.json({ error: "Unauthorized" }, { status: 401 }),
});

export function authorize(request: Request): AuthResult {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) {
    const env = process.env.VERCEL_ENV;
    if (env === "production") {
      return {
        ok: false,
        response: Response.json({ error: "CRON_SECRET is not configured" }, { status: 500 }),
      };
    }
    if (!env) return { ok: true };
    return unauthorized();
  }

  const header = request.headers.get("authorization") ?? "";
  const match = /^bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return unauthorized();

  const given = Buffer.from(match[1].trim());
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return unauthorized();
  }
  return { ok: true };
}
