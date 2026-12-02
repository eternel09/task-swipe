import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import type { Repository } from "../src/data/repository";
import { ActionSchema, DataSetSchema, ItemSchema, JournalSchema, RefListsSchema, ReviewSchema, SavedViewSchema, SettingsSchema } from "../src/domain/schema";

export interface ServerOptions {
  repo: Repository;
  /** The single-file front end, served at "/". */
  html: string;
  password: string;
  secret: string;
  sessionHours?: number;
}

const COOKIE = "cih_session";
const MAX_BODY = 25 * 1024 * 1024;
const ids = z.array(z.string().min(1)).max(5000);

/** One entry per Repository method: argument validation, then the call. */
const METHODS: Record<string, { args: z.ZodTypeAny; run: (repo: Repository, args: never[]) => Promise<unknown> }> = {
  loadAll: { args: z.tuple([]), run: (r) => r.loadAll() },
  replaceAll: { args: z.tuple([DataSetSchema]), run: (r, a) => r.replaceAll(a[0]) },
  putItems: { args: z.tuple([z.array(ItemSchema)]), run: (r, a) => r.putItems(a[0]) },
  deleteItems: { args: z.tuple([ids]), run: (r, a) => r.deleteItems(a[0]) },
  addJournal: { args: z.tuple([z.array(JournalSchema)]), run: (r, a) => r.addJournal(a[0]) },
  putActions: { args: z.tuple([z.array(ActionSchema)]), run: (r, a) => r.putActions(a[0]) },
  deleteActions: { args: z.tuple([ids]), run: (r, a) => r.deleteActions(a[0]) },
  putReview: { args: z.tuple([ReviewSchema]), run: (r, a) => r.putReview(a[0]) },
  deleteReview: { args: z.tuple([z.string().min(1)]), run: (r, a) => r.deleteReview(a[0]) },
  saveRefs: { args: z.tuple([RefListsSchema]), run: (r, a) => r.saveRefs(a[0]) },
  saveSettings: { args: z.tuple([SettingsSchema]), run: (r, a) => r.saveSettings(a[0]) },
  putView: { args: z.tuple([SavedViewSchema]), run: (r, a) => r.putView(a[0]) },
  deleteView: { args: z.tuple([z.string().min(1)]), run: (r, a) => r.deleteView(a[0]) },
};

const sha = (s: string) => createHash("sha256").update(s).digest();

export function createApp(opts: ServerOptions): Server {
  const ttl = (opts.sessionHours ?? 12) * 3600_000;
  const sign = (payload: string) => createHmac("sha256", opts.secret).update(payload).digest("base64url");
  const newToken = () => {
    const payload = `${Date.now() + ttl}.${randomBytes(9).toString("base64url")}`;
    return `${payload}.${sign(payload)}`;
  };
  const validToken = (token: string | undefined): boolean => {
    if (!token) return false;
    const i = token.lastIndexOf(".");
    if (i < 0) return false;
    const payload = token.slice(0, i), mac = Buffer.from(token.slice(i + 1)), good = Buffer.from(sign(payload));
    if (mac.length !== good.length || !timingSafeEqual(mac, good)) return false;
    return Number(payload.split(".")[0]) > Date.now();
  };
  const cookieOf = (req: IncomingMessage) =>
    (req.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const secure = (req: IncomingMessage) => req.headers["x-forwarded-proto"] === "https";
  const setCookie = (req: IncomingMessage, res: ServerResponse, value: string, maxAge: number) =>
    res.setHeader("Set-Cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure(req) ? "; Secure" : ""}`);

  // Basic brute-force protection: 8 wrong passwords per address per 10 minutes.
  const failures = new Map<string, { n: number; until: number }>();
  const ipOf = (req: IncomingMessage) => String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();
  const blocked = (ip: string) => {
    const f = failures.get(ip);
    if (f && f.until < Date.now()) failures.delete(ip);
    return (failures.get(ip)?.n ?? 0) >= 8;
  };

  const json = (res: ServerResponse, status: number, body: unknown) => {
    const text = JSON.stringify(body ?? null);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(text);
  };
  const readJson = (req: IncomingMessage): Promise<unknown> =>
    new Promise((resolve, reject) => {
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return reject(Object.assign(new Error("Send JSON."), { status: 415 }));
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(Object.assign(new Error("The request is too large (25 MB at most)."), { status: 413 }));
          req.destroy();
        } else chunks.push(c);
      });
      req.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"));
        } catch {
          reject(Object.assign(new Error("Invalid JSON."), { status: 400 }));
        }
      });
      req.on("error", reject);
    });

  const htmlHeaders = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-cache",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  };

  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const path = (req.url ?? "/").split("?")[0];
    try {
      if (req.method === "GET" && (path === "/" || path === "/index.html")) {
        res.writeHead(200, htmlHeaders);
        return res.end(opts.html);
      }
      if (req.method === "GET" && path === "/api/health") return json(res, 200, { app: "client-impact-hub", ok: true });
      if (req.method === "GET" && path === "/api/session") return json(res, 200, { authenticated: validToken(cookieOf(req)) });

      if (req.method === "POST" && path === "/api/login") {
        const ip = ipOf(req);
        if (blocked(ip)) return json(res, 429, { error: "Too many attempts. Wait ten minutes and try again." });
        const body = (await readJson(req)) as { password?: unknown };
        const given = typeof body?.password === "string" ? body.password : "";
        if (!timingSafeEqual(sha(given), sha(opts.password))) {
          const f = failures.get(ip) ?? { n: 0, until: 0 };
          failures.set(ip, { n: f.n + 1, until: Date.now() + 600_000 });
          return json(res, 401, { error: "Wrong password." });
        }
        failures.delete(ip);
        setCookie(req, res, newToken(), Math.floor(ttl / 1000));
        return json(res, 200, { authenticated: true });
      }
      if (req.method === "POST" && path === "/api/logout") {
        setCookie(req, res, "", 0);
        return json(res, 200, { authenticated: false });
      }

      if (req.method === "POST" && path === "/api/rpc") {
        if (!validToken(cookieOf(req))) return json(res, 401, { error: "Sign in to continue." });
        const body = (await readJson(req)) as { method?: string; args?: unknown };
        const m = METHODS[String(body?.method)];
        if (!m || !Object.hasOwn(METHODS, String(body?.method))) return json(res, 400, { error: "Unknown operation." });
        const parsed = m.args.safeParse(body.args ?? []);
        if (!parsed.success) {
          const first = parsed.error.issues[0];
          return json(res, 422, { error: `The server refused invalid data (${first.path.slice(1).join(".") || "request"}: ${first.message}). Nothing was saved.` });
        }
        return json(res, 200, { result: (await m.run(opts.repo, parsed.data as never[])) ?? null });
      }
      return json(res, 404, { error: "Not found." });
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, status, { error: status === 500 ? "The server failed to process the request. Nothing was saved." : (e as Error).message });
    }
  });
}
