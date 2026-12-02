// Writes the demo data set as JSON, used by the back-end tests (php artisan test).
import { mkdirSync, writeFileSync } from "node:fs";
import { buildDemo } from "../src/domain/demo";

mkdirSync("backend/tests/Fixtures", { recursive: true });
writeFileSync("backend/tests/Fixtures/demo.json", JSON.stringify(buildDemo("2026-11-17"), null, 1));
console.log("✓ backend/tests/Fixtures/demo.json");
