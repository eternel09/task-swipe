import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { SqliteRepository } from "./sqliteRepository";

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const dbFile = process.env.DATABASE_FILE ?? "/app/data/client-impact-hub.db";
const password = process.env.ADMIN_PASSWORD ?? "";
const secret = process.env.AUTH_SECRET ?? "";

// Refuse to start with missing or placeholder credentials: the data is confidential.
const problems: string[] = [];
if (password.length < 10 || /change-moi|changeme|password/i.test(password)) problems.push("ADMIN_PASSWORD must be set to a real password of at least 10 characters.");
if (secret.length < 32 || /remplace/i.test(secret)) problems.push("AUTH_SECRET must be a random string of at least 32 characters (for example: openssl rand -hex 32).");
if (problems.length) {
  console.error("Client Impact Hub cannot start:\n- " + problems.join("\n- "));
  process.exit(1);
}

mkdirSync(dirname(dbFile), { recursive: true });
const html = readFileSync(process.env.HTML_FILE ?? join(here, "client-impact-hub.html"), "utf8");
const repo = new SqliteRepository(dbFile);
const server = createApp({ repo, html, password, secret });
server.listen(port, "0.0.0.0", () => console.log(`Client Impact Hub listening on port ${port}, database ${dbFile}`));

for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, () => {
    server.close(() => {
      repo.close();
      process.exit(0);
    });
  });
