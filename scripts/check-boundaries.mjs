#!/usr/bin/env node
// Architecture ratchet for docs/ARCHITECTURE.md and the UI layer scale.
//
// The rules are review-only today, but a number in a report does not stop a
// regression tomorrow. This script measures the same numbers the audit
// measured and fails when one of them grows past the recorded budget. Lowering
// a number after a refactor is the point; raising one needs a deliberate edit
// of architecture-budget.json in the same commit.
//
//   pnpm run check:boundaries                     # compare against the budget
//   node scripts/check-boundaries.mjs --update    # record the current numbers
//   node scripts/check-boundaries.mjs --report    # worklist for the next refactor
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "src");
const BUDGET_FILE = path.join(ROOT, "architecture-budget.json");

/** Every module under src/, tests included: a test that imports upward still
 *  couples the layer it is supposed to watch from the outside. */
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
      out.push(full);
  }
  return out;
}

const files = walk(SRC);
const fileSet = new Set(files);

function resolveImport(from, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), specifier);
  for (const suffix of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (fileSet.has(base + suffix)) return base + suffix;
  }
  return null;
}

const IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([\s\S]*?)\bfrom\s*["']([^"']+)["']/g;

/** A statement is type-only when it starts with `type` or every named
 *  specifier carries the `type` modifier. A default or namespace import is a
 *  value even next to type-only siblings. */
function namedSpecifiersAreTypes(specifiers) {
  const match = /\{([\s\S]*)\}/.exec(specifiers);
  if (!match) return false;
  if (/\*\s+as\s/.test(specifiers.slice(0, match.index))) return false;
  const before = specifiers.slice(0, match.index).replace(/[,\s]/g, "");
  if (before) return false;
  const entries = match[1]
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length > 0 && entries.every((entry) => /^type\s/.test(entry));
}

const edges = [];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  let match;
  while ((match = IMPORT_RE.exec(source))) {
    const target = resolveImport(file, match[3]);
    if (!target) continue;
    const typeOnly = Boolean(match[1]) || namedSpecifiersAreTypes(match[2]);
    edges.push({ from: file, to: target, typeOnly });
  }
}

const rel = (file) => path.relative(ROOT, file).split(path.sep).join("/");
const featureOf = (file) => {
  const parts = rel(file).split("/");
  return parts[0] === "src" && parts[1] === "features" ? parts[2] : null;
};
const isBridge = (file) => rel(file).startsWith("src/platform/tauri/");
const under = (file, segment) => `/${rel(file)}/`.includes(`/${segment}/`);

const importers = new Map();
for (const edge of edges) {
  if (edge.from === edge.to) continue;
  importers.set(edge.to, (importers.get(edge.to) ?? 0) + 1);
}

const metrics = {};

metrics["shared-upward"] = edges.filter(
  (edge) => rel(edge.from).startsWith("src/shared/") && !rel(edge.to).startsWith("src/shared/"),
).length;

metrics["model-to-bridge"] = edges.filter(
  (edge) => under(edge.from, "model") && isBridge(edge.to) && !edge.typeOnly,
).length;

// Tests are counted in the total on purpose, but they are not production
// coupling: a test that mocks the bridge is doing the right thing. Keeping
// the split visible stops the total from hiding which half is left.
metrics["model-to-bridge-tests"] = edges.filter(
  (edge) =>
    under(edge.from, "model") &&
    isBridge(edge.to) &&
    !edge.typeOnly &&
    /\.test\.tsx?$/.test(edge.from),
).length;

// Edge counts alone miss fan-out growth: a single adapter can double its
// consumers without moving `model-to-bridge`. Track the widest blast radius so
// the ratchet catches a module becoming harder to split, not just more coupled.
const bridgeSources = new Set(
  edges
    .filter(
      (edge) => under(edge.from, "model") && isBridge(edge.to) && !edge.typeOnly,
    )
    .map((edge) => edge.from),
);
metrics["max-model-bridge-fanout"] = Math.max(
  0,
  ...[...bridgeSources].map((file) => importers.get(file) ?? 0),
);

metrics["ui-to-bridge"] = edges.filter(
  (edge) => under(edge.from, "ui") && isBridge(edge.to) && !edge.typeOnly,
).length;

metrics["integrations-to-features"] = edges.filter(
  (edge) =>
    rel(edge.from).startsWith("src/integrations/") &&
    rel(edge.to).startsWith("src/features/") &&
    !edge.typeOnly,
).length;

// A pair `a -> b` and `b -> a` is a cycle between two features. The metric
// counts pairs, not statements, so moving one import does not move the needle
// until the pair is actually broken.
const pairEdges = new Map();
for (const edge of edges) {
  const from = featureOf(edge.from);
  const to = featureOf(edge.to);
  if (!from || !to || from === to) continue;
  const key = `${from}|${to}`;
  pairEdges.set(key, (pairEdges.get(key) ?? 0) + 1);
}
const seen = new Set();
let cycles = 0;
for (const [key] of pairEdges) {
  const [from, to] = key.split("|");
  const pair = [from, to].sort().join("~");
  if (seen.has(pair)) continue;
  seen.add(pair);
  if (pairEdges.has(`${to}|${from}`)) cycles += 1;
}
metrics["feature-cycles"] = cycles;

// The UI scale in src/shared/lib/layers.ts owns every value above 50. A raw
// `z-[60]`/`zIndex: 90` outside that file is an escape hatch that bypasses the
// scale, and it is exactly how a floating panel ends up over the title bar.
const Z_INDEX_RE = /(?:\bz-(\d+)\b|\bz-\[(\d+)\]|zIndex:\s*(\d+))/g;
const layersFile = path.join(SRC, "shared/lib/layers.ts");
let rawZIndex = 0;
for (const file of files) {
  if (file === layersFile || file.endsWith(".test.ts") || file.endsWith(".test.tsx"))
    continue;
  const source = fs.readFileSync(file, "utf8");
  let match;
  while ((match = Z_INDEX_RE.exec(source))) {
    const value = Number(match[1] ?? match[2] ?? match[3]);
    if (value > 50) rawZIndex += 1;
  }
}
metrics["raw-z-index-above-50"] = rawZIndex;

// Diagnostics belong to shared/lib/log.ts so the prefix and the future sink
// stay in one place. A raw console call in app code bypasses both.
const logFile = path.join(SRC, "shared/lib/log.ts");
const CONSOLE_RE = /\bconsole\.(?:debug|info|log|warn|error)\b/g;
let rawConsole = 0;
for (const file of files) {
  if (file === logFile || file.endsWith(".test.ts") || file.endsWith(".test.tsx"))
    continue;
  rawConsole += (fs.readFileSync(file, "utf8").match(CONSOLE_RE) ?? []).length;
}
metrics["raw-console-calls"] = rawConsole;

const report = process.argv.includes("--report");
if (report) {
  // A worklist, not a gate: per file, how many bridge edges it still has and
  // how many files import it. The importer count is what decides whether the
  // module can move or has to be split.
  const bridgeByFile = new Map();
  for (const edge of edges) {
    if (!under(edge.from, "model") || !isBridge(edge.to) || edge.typeOnly) continue;
    bridgeByFile.set(edge.from, (bridgeByFile.get(edge.from) ?? 0) + 1);
  }
  const rows = [...bridgeByFile]
    .map(([file, count]) => ({
      file: rel(file),
      count,
      importers: importers.get(file) ?? 0,
    }))
    .sort((a, b) => a.importers - b.importers || b.count - a.count);
  console.log(`model-to-bridge worklist (${rows.length} files)`);
  for (const row of rows) {
    const flag = row.file.endsWith(".test.ts") ? " (test)" : "";
    console.log(
      `  ${String(row.importers).padStart(2)} importers  ${row.count} edge(s)  ${row.file}${flag}`,
    );
  }
  process.exit(0);
}

const update = process.argv.includes("--update");
if (update) {
  fs.writeFileSync(BUDGET_FILE, `${JSON.stringify(metrics, null, 2)}\n`);
  console.log("architecture-budget.json updated");
  for (const [name, value] of Object.entries(metrics)) console.log(`  ${name} ${value}`);
  process.exit(0);
}

const budget = JSON.parse(fs.readFileSync(BUDGET_FILE, "utf8"));
let failed = false;
console.log("Architecture budget");
for (const [name, value] of Object.entries(metrics)) {
  const limit = budget[name];
  const unknown = limit === undefined;
  const over = !unknown && value > limit;
  if (over) failed = true;
  const status = unknown ? "no budget" : over ? `over by ${value - limit}` : "ok";
  console.log(
    `  ${name.padEnd(26)} ${String(value).padStart(4)} / ${String(limit ?? "-").padStart(4)}  ${status}`,
  );
}
for (const name of Object.keys(budget)) {
  if (metrics[name] === undefined) {
    failed = true;
    console.log(`  ${name.padEnd(26)} missing  (budget has no measurement)`);
  }
}
process.exit(failed ? 1 : 0);
