#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const AUDIT_DIR = ".review/audit-2026-11b";
export const PLAN_PATH = "scripts/audit-plan.json";
export const DEPTH_RANK = { scan: 1, lines: 2, deep: 3 };
const CODE_EXT =
  /\.(ts|tsx|js|jsx|rs|css|sh|bash|py|mjs|cjs|json|toml|md|yml|yaml|html)$/;
const SKIP = [/^pnpm-lock\.yaml$/, /^Cargo\.lock$/, /^node_modules\//];

export function fail(message) {
  console.error(message);
  process.exit(2);
}

export function globToRegExp(glob) {
  let source = "^";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          source += "(?:.*/)?";
          i += 2;
        } else {
          source += ".*";
          i += 1;
        }
      } else {
        source += "[^/]*";
      }
    } else if (ch === "?") {
      source += "[^/]";
    } else if ("\\^$+.|()[]{}".indexOf(ch) !== -1) {
      source += "\\" + ch;
    } else {
      source += ch;
    }
  }
  return new RegExp(source + "$");
}

export function classifyKind(path) {
  if (/\.test\.|(^|\/)tests?\//.test(path)) return "test";
  if (path.endsWith(".css")) return "style";
  if (path.indexOf("localeStrings") !== -1) return "locale";
  if (
    /\.(json|toml|yml|yaml)$/.test(path) ||
    path.startsWith(".github/") ||
    path.indexOf("capabilities/") !== -1 ||
    path.endsWith(".md") ||
    path.endsWith(".html")
  ) {
    return "config";
  }
  return "source";
}

export function unitize(lineCount, size) {
  const total = Math.max(lineCount, 1);
  const chunk = size || 400;
  if (total <= chunk) return [[1, total]];
  const ranges = [];
  for (let start = 1; start <= total; start += chunk) {
    ranges.push([start, Math.min(total, start + chunk - 1)]);
  }
  const last = ranges[ranges.length - 1];
  if (ranges.length > 1 && last[1] - last[0] + 1 < 100) {
    const previous = ranges[ranges.length - 2];
    previous[1] = last[1];
    ranges.pop();
  }
  return ranges;
}

export function assignWaves(plan, files) {
  const matchers = plan.waves.map((wave) => ({
    id: wave.id,
    include: wave.globs.map(globToRegExp),
    exclude: (wave.exclude || []).map(globToRegExp),
  }));
  const assignments = new Map(plan.waves.map((wave) => [wave.id, []]));
  const unassigned = [];
  for (const file of files) {
    const match = matchers.find(
      (matcher) =>
        matcher.include.some((re) => re.test(file)) &&
        !matcher.exclude.some((re) => re.test(file)),
    );
    if (match) assignments.get(match.id).push(file);
    else unassigned.push(file);
  }
  for (const list of assignments.values()) list.sort();
  return { assignments, unassigned };
}

export function trackedFiles(root) {
  const output = execFileSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return output
    .split("\0")
    .filter(Boolean)
    .filter((path) => CODE_EXT.test(path))
    .filter((path) => !SKIP.some((re) => re.test(path)))
    // A staged deletion is still listed by git ls-files until it is committed;
    // the audit reads every tracked file, so skip paths missing from disk.
    .filter((path) => existsSync(join(root, path)));
}

export function loadPlan(root) {
  const path = join(root, PLAN_PATH);
  if (!existsSync(path)) fail("missing " + PLAN_PATH);
  const plan = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(plan.waves) || plan.waves.length === 0) {
    fail(PLAN_PATH + " has no waves");
  }
  const ids = new Set();
  for (const wave of plan.waves) {
    if (!wave.id || !wave.tier || !wave.depth) fail("a wave is missing id, tier or depth");
    if (!Array.isArray(wave.globs) || wave.globs.length === 0) fail(wave.id + " has no globs");
    if (!DEPTH_RANK[wave.depth]) fail(wave.id + " has an unknown depth: " + wave.depth);
    if (ids.has(wave.id)) fail("duplicate wave id: " + wave.id);
    ids.add(wave.id);
  }
  return plan;
}

function fileLines(root, path) {
  const text = readFileSync(join(root, path), "utf8");
  const count = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  return { text, count: Math.max(count, 1) };
}

export function buildUnits({ root, wave, files, unitSize }) {
  const units = [];
  let index = 0;
  for (const path of files) {
    const { count } = fileLines(root, path);
    for (const range of unitize(count, unitSize)) {
      index += 1;
      units.push({
        id: wave.id + "-" + String(index).padStart(4, "0"),
        path,
        start: range[0],
        end: range[1],
        lines: range[1] - range[0] + 1,
        kind: classifyKind(path),
      });
    }
  }
  return units;
}

function unitBrief({ root, wave, unit }) {
  const { text } = fileLines(root, unit.path);
  const lines = text.split("\n");
  const rows = [];
  rows.push("# " + unit.id);
  rows.push("");
  rows.push("path: " + unit.path);
  rows.push("range: " + unit.start + "-" + unit.end + " (" + unit.lines + " lines)");
  rows.push("kind: " + unit.kind + " - tier " + wave.tier + " - depth required: " + wave.depth);
  rows.push("");
  rows.push("## Code");
  rows.push("");
  for (let number = unit.start; number <= unit.end; number += 1) {
    rows.push(String(number).padStart(5, " ") + "  " + (lines[number - 1] || ""));
  }
  rows.push("");
  rows.push("## Verdict");
  rows.push("");
  rows.push('Write {"unit": "' + unit.id + '", "depth": "' + wave.depth + '", "status": "clean"}');
  rows.push('or {"unit": "' + unit.id + '", "depth": "' + wave.depth + '", "status": "finding"}');
  rows.push("and add every finding to findings.json with a line inside this range.");
  return rows.join("\n") + "\n";
}

function waveReport(manifest, findings) {
  const rows = [];
  rows.push("# Wave " + manifest.wave + " - " + manifest.tier + " - depth " + manifest.depth);
  rows.push("");
  rows.push(
    manifest.stats.files +
      " files - " +
      manifest.stats.units +
      " units - " +
      manifest.stats.lines +
      " lines - commit " +
      manifest.commit,
  );
  rows.push("");
  rows.push("## Units");
  rows.push("");
  rows.push("| unit | path | range | kind | verdict |");
  rows.push("| --- | --- | --- | --- | --- |");
  for (const unit of manifest.units) {
    rows.push(
      "| " +
        unit.id +
        " | " +
        unit.path +
        " | " +
        unit.start +
        "-" +
        unit.end +
        " | " +
        unit.kind +
        " | open |",
    );
  }
  rows.push("");
  rows.push("## Findings");
  rows.push("");
  rows.push("| id | severity | file:line | rule | title | status |");
  rows.push("| --- | --- | --- | --- | --- | --- |");
  for (const finding of findings) {
    rows.push(
      "| " +
        finding.id +
        " | " +
        finding.severity +
        " | " +
        finding.file +
        ":" +
        finding.line +
        " | " +
        finding.rule +
        " | " +
        finding.title +
        " | " +
        finding.status +
        " |",
    );
  }
  rows.push("");
  rows.push("Coverage: node scripts/review-scope.mjs audit verify --wave " + manifest.wave);
  rows.push("");
  return rows.join("\n");
}

function commitOf(root) {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  } catch {
    return "nogit";
  }
}

export function startWave({ root, plan, waveId, dir }) {
  const wave = plan.waves.find((candidate) => candidate.id === waveId);
  if (!wave) fail("unknown wave: " + waveId);
  const files = trackedFiles(root);
  const { assignments, unassigned } = assignWaves(plan, files);
  const waveFiles = assignments.get(waveId);
  if (waveFiles.length === 0) fail("wave " + waveId + " matches no tracked file");
  const units = buildUnits({
    root,
    wave,
    files: waveFiles,
    unitSize: plan.unitSize,
  });
  const manifest = {
    version: 1,
    kind: "audit",
    id: "audit-2026-11b",
    wave: waveId,
    tier: wave.tier,
    depth: wave.depth,
    commit: commitOf(root),
    createdAt: new Date().toISOString(),
    stats: {
      files: waveFiles.length,
      units: units.length,
      lines: units.reduce((total, unit) => total + unit.lines, 0),
    },
    units,
  };
  const outDir = join(dir, waveId);
  mkdirSync(join(outDir, "briefs"), { recursive: true });
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  writeFileSync(join(outDir, "verdicts.json"), "[]\n");
  writeFileSync(join(outDir, "findings.json"), "[]\n");
  writeFileSync(join(outDir, "report.md"), waveReport(manifest, []));
  for (const unit of units) {
    writeFileSync(join(outDir, "briefs", unit.id + ".md"), unitBrief({ root, wave, unit }));
  }
  return { dir: outDir, manifest, unassigned };
}

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

/*
 * Reviewers work in parallel, so a wave owns one file per group instead of a
 * shared one: verdicts-<group>.json and findings-<group>.json. Reading every
 * matching file keeps concurrent writers from overwriting each other.
 */
export function readWaveList(dir, prefix) {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .sort();
  const merged = [];
  for (const name of files) {
    const value = readJson(join(dir, name), []);
    const list = Array.isArray(value) ? value : value[prefix] || [];
    for (const entry of list) merged.push(entry);
  }
  return merged;
}

function unitsById(units) {
  const map = new Map();
  for (const unit of units) map.set(unit.id, unit);
  return map;
}

export function checkWave({ manifest, verdicts, findings, seed, required, gate }) {
  // Reviewers write prose in these files; normalize the two fields the gate
  // reads, so "p1"/"Open" cannot slip past a blocking check.
  const normalized = findings.map((finding) => ({
    ...finding,
    severity: String(finding.severity ?? "P2").toUpperCase(),
    status: String(finding.status ?? "open").toLowerCase(),
  }));
  const units = manifest.units;
  const byId = unitsById(units);
  const depthOf = (unit) => DEPTH_RANK[(unit && unit.depth) || ""] || 0;
  const verdictById = new Map();
  const unknownVerdicts = [];
  const duplicateVerdicts = [];

  for (const verdict of verdicts) {
    if (!verdict || typeof verdict.unit !== "string") {
      fail("a verdict has no unit id");
    }
    if (!byId.has(verdict.unit)) {
      unknownVerdicts.push(verdict.unit);
      continue;
    }
    if (verdictById.has(verdict.unit)) duplicateVerdicts.push(verdict.unit);
    verdictById.set(verdict.unit, verdict);
  }

  const missing = [];
  const shallow = [];
  for (const unit of units) {
    const verdict = verdictById.get(unit.id);
    if (!verdict) {
      missing.push(unit.id);
      continue;
    }
    if (depthOf(verdict) < DEPTH_RANK[required]) {
      shallow.push({ unit: unit.id, depth: verdict.depth || "none", required });
    }
  }

  const outOfRange = [];
  for (const finding of normalized) {
    if (!finding || !finding.file) fail("a finding has no file");
    const line = Number(finding.line);
    const hit = units.some(
      (unit) => unit.path === finding.file && line >= unit.start && line <= unit.end,
    );
    if (!hit) outOfRange.push(finding.id + " " + finding.file + ":" + finding.line);
  }

  const coveredLines = units
    .filter((unit) => depthOf(verdictById.get(unit.id)) >= DEPTH_RANK[required])
    .reduce((total, unit) => total + unit.lines, 0);
  const totalLines = units.reduce((total, unit) => total + unit.lines, 0);

  const blockers = normalized.filter(
    (finding) =>
      finding.status === "open" &&
      (finding.severity === "P0" || finding.severity === "P1"),
  );

  const waveSeed = (seed || []).filter((finding) =>
    units.some((unit) => unit.path === finding.file),
  );
  const unverifiedSeed = waveSeed.filter((finding) => finding.status === "unverified");

  const ok =
    missing.length === 0 &&
    shallow.length === 0 &&
    unknownVerdicts.length === 0 &&
    duplicateVerdicts.length === 0 &&
    outOfRange.length === 0 &&
    unverifiedSeed.length === 0;

  return {
    ok: gate ? ok && blockers.length === 0 : ok,
    wave: manifest.wave,
    units: units.length,
    missing,
    shallow,
    unknownVerdicts,
    duplicateVerdicts,
    outOfRange,
    coveredLines,
    totalLines,
    blockers: gate ? blockers : blockers,
    unverifiedSeed: unverifiedSeed.map((finding) => finding.id),
    findings: findings.length,
  };
}

function printCheck(check) {
  console.log(
    "wave " +
      check.wave +
      " coverage " +
      (check.ok ? "ok" : "INCOMPLETE") +
      ": " +
      check.coveredLines +
      "/" +
      check.totalLines +
      " lines - " +
      check.units +
      " units",
  );
  if (check.missing.length > 0) {
    console.log("  missing verdict: " + check.missing.slice(0, 12).join(", ") + (check.missing.length > 12 ? " ..." : ""));
  }
  for (const row of check.shallow) {
    console.log("  shallow " + row.unit + ": depth " + row.depth + " < " + row.required);
  }
  for (const id of check.unknownVerdicts) console.log("  unknown unit: " + id);
  for (const id of check.duplicateVerdicts) console.log("  duplicate verdict: " + id);
  for (const row of check.outOfRange) console.log("  finding outside units: " + row);
  for (const id of check.unverifiedSeed) console.log("  seed not classified: " + id);
  if (check.blockers.length > 0) {
    console.log("open blockers: " + check.blockers.length);
    for (const finding of check.blockers) {
      console.log(
        "  " + finding.severity + " " + finding.file + ":" + finding.line + " " + finding.id + " " + finding.title,
      );
    }
  }
}

export function verifyWave({ dir, waveId, gate }) {
  const waveDir = join(dir, waveId);
  const manifestPath = join(waveDir, "manifest.json");
  if (!existsSync(manifestPath)) fail("no manifest for wave " + waveId);
  const manifest = readJson(manifestPath, null);
  const verdicts = readWaveList(waveDir, "verdicts");
  const findings = readWaveList(waveDir, "findings");
  const seed = readJson(join(dir, "seed.json"), []);
  const check = checkWave({
    manifest,
    verdicts,
    findings,
    seed: Array.isArray(seed) ? seed.findings || seed : [],
    required: manifest.depth,
    gate,
  });
  return check;
}

export function summaryRow({ dir, waveId }) {
  const waveDir = join(dir, waveId);
  const manifest = readJson(join(waveDir, "manifest.json"), null);
  if (!manifest) return null;
  const verdicts = readWaveList(waveDir, "verdicts");
  const list = readWaveList(waveDir, "findings");
  const check = checkWave({
    manifest,
    verdicts,
    findings: list,
    seed: [],
    required: manifest.depth,
    gate: false,
  });
  const bySeverity = {};
  for (const finding of list) {
    bySeverity[finding.severity] = (bySeverity[finding.severity] || 0) + 1;
  }
  return {
    wave: waveId,
    tier: manifest.tier,
    depth: manifest.depth,
    files: manifest.stats.files,
    lines: check.totalLines,
    covered: check.coveredLines,
    findings: list.length,
    bySeverity,
  };
}

function argValue(args, name) {
  const index = args.indexOf(name);
  if (index === -1) return null;
  return args[index + 1] || null;
}

export function auditMain(args) {
  const root = resolve(argValue(args, "--root") || process.cwd());
  const dir = resolve(argValue(args, "--dir") || join(root, AUDIT_DIR));
  const command = args[0];
  const plan = loadPlan(root);

  if (command === "plan" || command === "start" || command === "verify" || command === "summary") {
    const files = trackedFiles(root);
    const { assignments, unassigned } = assignWaves(plan, files);
    const sizes = new Map();
    for (const file of files) sizes.set(file, fileLines(root, file).count);

    if (command === "plan") {
      const rows = plan.waves.map((wave) => {
        const list = assignments.get(wave.id);
        const lines = list.reduce((total, file) => total + (sizes.get(file) || 0), 0);
        return {
          wave: wave.id,
          tier: wave.tier,
          depth: wave.depth,
          files: list.length,
          lines,
        };
      });
      if (args.indexOf("--json") !== -1) {
        console.log(JSON.stringify({ waves: rows, unassigned }, null, 2));
      } else {
        console.log("wave tier depth files lines");
        for (const row of rows) {
          console.log(
            row.wave.padEnd(4) +
              " " +
              row.tier.padEnd(4) +
              " " +
              row.depth.padEnd(5) +
              " " +
              String(row.files).padStart(5) +
              " " +
              String(row.lines).padStart(8),
          );
        }
        console.log("");
        console.log(
          "assigned " +
            files.filter((file) => plan.waves.some((wave) => assignments.get(wave.id).indexOf(file) !== -1)).length +
            "/" +
            files.length +
            " files - unassigned " +
            unassigned.length,
        );
        for (const file of unassigned.slice(0, 30)) console.log("  unassigned " + file);
      }
      if (unassigned.length > 0) process.exit(1);
      return;
    }

    if (command === "start") {
      const waveId = argValue(args, "--wave");
      if (!waveId) fail("start needs --wave <id>");
      const result = startWave({ root, plan, waveId, dir });
      console.log(
        "wave " +
          waveId +
          ": " +
          result.manifest.stats.files +
          " files, " +
          result.manifest.stats.units +
          " units, " +
          result.manifest.stats.lines +
          " lines",
      );
      console.log("dir: " + result.dir);
      console.log("briefs: " + join(result.dir, "briefs"));
      if (result.unassigned.length > 0) {
        console.log("warning: " + result.unassigned.length + " tracked files are unassigned");
      }
      return;
    }

    if (command === "verify") {
      const waveId = argValue(args, "--wave");
      const gate = args.indexOf("--gate") !== -1;
      const all = args.indexOf("--all") !== -1;
      if (!waveId && !all) fail("verify needs --wave <id> or --all");
      const seed = readJson(join(dir, "seed.json"), []);
      const seedList = Array.isArray(seed) ? seed.findings || seed : [];
      const unverified = seedList.filter((finding) => finding.status === "unverified");

      if (waveId) {
        const check = verifyWave({ dir, waveId, gate });
        if (args.indexOf("--json") !== -1) console.log(JSON.stringify(check, null, 2));
        else printCheck(check);
        process.exit(check.ok ? 0 : 1);
      }

      const dirs = existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .filter((name) => existsSync(join(dir, name, "manifest.json")))
            .sort()
        : [];
      let ok = unverified.length === 0;
      for (const name of dirs) {
        const check = verifyWave({ dir, waveId: name, gate });
        printCheck(check);
        if (!check.ok) ok = false;
      }
      if (unverified.length > 0) {
        console.log("seed not classified: " + unverified.length);
        for (const finding of unverified.slice(0, 20)) console.log("  " + finding.id);
      }
      if (dirs.length === 0) console.log("no wave started yet");
      process.exit(ok ? 0 : 1);
    }

    if (command === "summary") {
      const waves = args.indexOf("--all") !== -1 ? plan.waves.map((wave) => wave.id) : [argValue(args, "--wave")];
      const rows = waves
        .filter(Boolean)
        .map((waveId) => summaryRow({ dir, waveId }))
        .filter(Boolean);
      if (args.indexOf("--json") !== -1) {
        console.log(JSON.stringify(rows, null, 2));
        return;
      }
      console.log("| wave | tier | depth | files | lines | covered | findings | P0 | P1 | P2 | P3 |");
      console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
      for (const row of rows) {
        const s = row.bySeverity;
        console.log(
          "| " +
            row.wave +
            " | " +
            row.tier +
            " | " +
            row.depth +
            " | " +
            row.files +
            " | " +
            row.lines +
            " | " +
            row.covered +
            " | " +
            row.findings +
            " | " +
            (s.P0 || 0) +
            " | " +
            (s.P1 || 0) +
            " | " +
            (s.P2 || 0) +
            " | " +
            (s.P3 || 0) +
            " |",
        );
      }
      return;
    }
  }

  if (command === "seed") {
    const file = argValue(args, "--file");
    if (!file) fail("seed needs --file <json>");
    const entries = JSON.parse(readFileSync(resolve(file), "utf8"));
    const list = Array.isArray(entries) ? entries : entries.findings;
    if (!Array.isArray(list)) fail("seed file must be an array or { findings: [...] }");
    const seen = new Set();
    const normalized = list.map((finding, index) => {
      if (!finding.id || !finding.file || !finding.title) {
        fail("seed[" + index + "] needs id, file and title");
      }
      if (seen.has(finding.id)) fail("duplicate seed id: " + finding.id);
      seen.add(finding.id);
      if (!/^P[0-3]$/.test(String(finding.severity || "").toUpperCase())) {
        fail("seed[" + index + "] has an unknown severity");
      }
      return {
        id: finding.id,
        severity: finding.severity,
        file: finding.file,
        line: finding.line || 1,
        rule: finding.rule || "GEN",
        title: finding.title,
        evidence: finding.evidence || "",
        origin: "seed",
        status: finding.status || "unverified",
      };
    });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "seed.json"), JSON.stringify(normalized, null, 2) + "\n");
    console.log("seed: " + normalized.length + " findings -> " + join(dir, "seed.json"));
    return;
  }

  fail("unknown audit command: " + command);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  auditMain(process.argv.slice(2));
}
