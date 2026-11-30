#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
const path =
  process.argv[2] ??
  join(dataHome, "com.kernelcode.desktop", "perf.jsonl");

let text;
try {
  text = readFileSync(path, "utf8");
} catch {
  console.error(`No perf log at ${path}`);
  console.error(
    "Run the app with KERNELCODE_PERF=1, use it, then run this command again.",
  );
  process.exit(1);
}

const byName = new Map();
for (const line of text.split("\n")) {
  if (!line.trim()) continue;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    continue;
  }
  if (typeof entry.name !== "string" || typeof entry.durationMs !== "number")
    continue;
  const samples = byName.get(entry.name) ?? [];
  samples.push(entry.durationMs);
  byName.set(entry.name, samples);
}

if (byName.size === 0) {
  console.error(`No measurements in ${path}`);
  process.exit(1);
}

const percentile = (sorted, fraction) =>
  sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];

console.log(`Perf log: ${path}`);
console.log(
  "  name".padEnd(34) +
    "count".padStart(7) +
    "p50".padStart(10) +
    "p95".padStart(10) +
    "max".padStart(10),
);
for (const [name, samples] of [...byName].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  const sorted = [...samples].sort((a, b) => a - b);
  console.log(
    `  ${name}`.padEnd(34) +
      String(sorted.length).padStart(7) +
      `${percentile(sorted, 0.5).toFixed(1)}`.padStart(10) +
      `${percentile(sorted, 0.95).toFixed(1)}`.padStart(10) +
      `${sorted[sorted.length - 1].toFixed(1)}`.padStart(10),
  );
}
