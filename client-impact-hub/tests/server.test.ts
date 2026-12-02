import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app";
import { SqliteRepository } from "../server/sqliteRepository";
import { buildDemo } from "../src/domain/demo";

const repo = new SqliteRepository(":memory:");
const server = createApp({ repo, html: "<!doctype html><title>hub</title>", password: "correct horse battery", secret: "s".repeat(40) });
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const post = (path: string, body: unknown, cookie?: string) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const rpc = (cookie: string | undefined, method: string, ...args: unknown[]) => post("/api/rpc", { method, args }, cookie);

describe("server", () => {
  it("serves the app and a public health check, but no data without a session", async () => {
    expect((await fetch(base + "/")).headers.get("content-type")).toMatch(/text\/html/);
    expect(await (await fetch(base + "/api/health")).json()).toEqual({ app: "client-impact-hub", ok: true });
    expect(await (await fetch(base + "/api/session")).json()).toEqual({ authenticated: false });
    expect((await rpc(undefined, "loadAll")).status).toBe(401);
    expect((await rpc("cih_session=forged.value.signature", "loadAll")).status).toBe(401);
  });

  it("rejects a wrong password and opens a session with the right one", async () => {
    expect((await post("/api/login", { password: "nope" })).status).toBe(401);
    const ok = await post("/api/login", { password: "correct horse battery" });
    expect(ok.status).toBe(200);
    const setCookie = ok.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/HttpOnly; SameSite=Strict/);
    const cookie = setCookie.split(";")[0];
    expect(await (await fetch(base + "/api/session", { headers: { Cookie: cookie } })).json()).toEqual({ authenticated: true });

    const demo = buildDemo("2026-11-17");
    expect((await rpc(cookie, "replaceAll", demo)).status).toBe(200);
    const loaded = (await (await rpc(cookie, "loadAll")).json()).result;
    expect(loaded.items).toHaveLength(demo.items.length);
    expect(loaded.reviews).toHaveLength(3);
    expect((await repo.loadAll()).items).toHaveLength(demo.items.length);

    // Invalid data and unknown operations are refused, and nothing is written.
    const bad = await rpc(cookie, "putItems", [{ ...demo.items[0], stage: "Not a stage" }]);
    expect(bad.status).toBe(422);
    expect((await bad.json()).error).toMatch(/Nothing was saved/);
    expect((await rpc(cookie, "constructor")).status).toBe(400);
    expect((await rpc(cookie, "dropEverything")).status).toBe(400);

    expect((await rpc(cookie, "deleteItems", [demo.items[0].id])).status).toBe(200);
    const after = await repo.loadAll();
    expect(after.items).toHaveLength(demo.items.length - 1);
    expect(after.journal.some((j) => j.itemId === demo.items[0].id)).toBe(false);
  });

  it("locks an address out after repeated wrong passwords", async () => {
    const h = { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.9" };
    const attempt = (password: string) => fetch(base + "/api/login", { method: "POST", headers: h, body: JSON.stringify({ password }) });
    for (let i = 0; i < 8; i++) expect((await attempt("wrong")).status).toBe(401);
    expect((await attempt("correct horse battery")).status).toBe(429);
  });
});
