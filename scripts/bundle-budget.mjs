#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = "dist";
const INITIAL_BUDGET = 350 * 1024;
const LAZY_BUDGET = 1024 * 1024;
const MERMAID_BUDGET = 800 * 1024;

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const gzipSize = (path) => gzipSync(readFileSync(path)).length;

let html;
try {
  html = readFileSync(join(DIST, "index.html"), "utf8");
} catch {
  console.error("dist/index.html not found. Run `pnpm run build` first.");
  process.exit(1);
}

const initial = [...html.matchAll(/assets\/[^"']+\.(?:js|css)/g)].map(
  (match) => match[0],
);
if (initial.length === 0) {
  console.error("No JS or CSS assets referenced by dist/index.html.");
  process.exit(1);
}

const initialBytes = initial.reduce(
  (sum, asset) => sum + gzipSize(join(DIST, asset)),
  0,
);

const chunks = readdirSync(join(DIST, "assets"))
  .filter((name) => name.endsWith(".js"))
  .map((name) => ({ name, bytes: gzipSize(join(DIST, "assets", name)) }))
  .sort((a, b) => b.bytes - a.bytes);
const largest = chunks[0];
const largestBudget = largest.name.startsWith("mermaid-")
  ? MERMAID_BUDGET
  : LAZY_BUDGET;

const rows = [
  {
    metric: "initial (JS + CSS)",
    value: initialBytes,
    budget: INITIAL_BUDGET,
    detail: initial.join(", "),
  },
  {
    metric: "largest lazy chunk",
    value: largest.bytes,
    budget: largestBudget,
    detail: largest.name,
  },
];

let failed = false;
console.log("Bundle budget");
for (const row of rows) {
  const ok = row.value <= row.budget;
  if (!ok) failed = true;
  console.log(
    `  ${row.metric.padEnd(20)} ${kb(row.value).padStart(10)} / ${kb(row.budget).padStart(10)}  ${ok ? "ok" : "OVER"}  ${row.detail}`,
  );
}
console.log(`  ${"js chunks".padEnd(20)} ${String(chunks.length).padStart(10)}`);

if (failed) {
  console.error("Bundle budget exceeded.");
  process.exit(1);
}
