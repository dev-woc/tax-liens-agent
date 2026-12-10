import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { authorize } from "./auth";

const KEYS = ["CRON_SECRET", "VERCEL_ENV"] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const req = (auth?: string) =>
  new Request("http://localhost/api/cron", auth ? { headers: { authorization: auth } } : {});

function status(r: ReturnType<typeof authorize>): number | "ok" {
  return r.ok ? "ok" : r.response.status;
}

describe("authorize", () => {
  it("a. valid bearer token is ok", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req("Bearer s3cret"))), "ok");
  });
  it("b. no header -> 401", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req())), 401);
  });
  it("c. wrong token -> 401", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req("Bearer wrong!"))), 401);
  });
  it("d. Basic scheme -> 401", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req("Basic s3cret"))), 401);
  });
  it("e. longer/shorter token -> 401 without throwing", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req("Bearer s3cret-and-more"))), 401);
    assert.equal(status(authorize(req("Bearer s3"))), 401);
  });
  it("f. secret with trailing newline still matches", () => {
    process.env.CRON_SECRET = "s3cret\n";
    assert.equal(status(authorize(req("Bearer s3cret"))), "ok");
  });
  it("g. lower-case bearer scheme is ok", () => {
    process.env.CRON_SECRET = "s3cret";
    assert.equal(status(authorize(req("bearer s3cret"))), "ok");
  });
  it("h. unset secret in production -> 500", () => {
    process.env.VERCEL_ENV = "production";
    assert.equal(status(authorize(req())), 500);
  });
  it("i. unset secret in preview, no header -> 401", () => {
    process.env.VERCEL_ENV = "preview";
    assert.equal(status(authorize(req())), 401);
  });
  it("j. unset secret and VERCEL_ENV -> ok (local dev)", () => {
    assert.equal(status(authorize(req())), "ok");
  });
});

// k. The cron route's GET calls next/server's connection(), which only works inside a Next
// request scope, so it can't be invoked cleanly here. The 401-without-header path is covered
// through authorize() (case b), which is the first check the handler makes after connection().
