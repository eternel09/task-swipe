// Renames the single-file build and copies it to release/ (the deliverable).
import { copyFileSync, mkdirSync, readFileSync, renameSync } from "node:fs";
const out = "dist/client-impact-hub.html";
renameSync("dist/index.html", out);
const html = readFileSync(out, "utf8");
const external = html.match(/(?:src|href)=["']https?:\/\/[^"']+/g) ?? [];
if (external.length) {
  console.error("External references found in build:", external);
  process.exit(1);
}
mkdirSync("release", { recursive: true });
copyFileSync(out, "release/client-impact-hub.html");
console.log(`✓ ${out} (${(html.length / 1024).toFixed(0)} kB) → release/client-impact-hub.html`);

// Server bundle (shared database mode): dist/server.mjs serves dist/client-impact-hub.html.
const { build } = await import("esbuild");
await build({ entryPoints: ["server/index.ts"], outfile: "dist/server.mjs", bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning" });
console.log("✓ dist/server.mjs");
