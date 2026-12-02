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

// The Laravel back end serves this same file at "/".
mkdirSync("backend/resources/spa", { recursive: true });
copyFileSync(out, "backend/resources/spa/index.html");
console.log("✓ backend/resources/spa/index.html");
