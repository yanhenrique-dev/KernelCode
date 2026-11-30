#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const OUT_ROOT = ".review";
const MAX_LINE_TEXT = 220;

const USAGE = [
  "Usage:",
  "  node scripts/review-scope.mjs start [options]",
  "  node scripts/review-scope.mjs verify [options]",
  "  node scripts/review-scope.mjs audit plan|start|verify|summary|seed [options]",
  "",
  "start   writes .review/<id>/scope.json, one brief per file and the report skeleton.",
  "verify  checks that every changed line has a verdict and that no P0/P1 is open.",
  "",
  "Options for start:",
  "  --base <ref>      review <ref>...HEAD instead of the working tree",
  "  --staged          review the index instead of the working tree",
  "  --worktree        with --base, also include uncommitted changes",
  "  --from-file <p>   read a unified diff from a file (no git needed)",
  "  --out <dir>       output directory (default: .review/<id>)",
  "  --json            print the scope as JSON",
  "",
  "Options for verify:",
  "  --dir <dir>       review directory (default: newest under .review)",
  "  --gate            also fail when a P0/P1 finding is still open",
  "  --json            print the machine-readable result",
  "",
  "Exit codes: 0 ok, 1 review incomplete or blocked, 2 usage or IO error.",
].join("\n");

function fail(message) {
  console.error(message);
  process.exit(2);
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function repoRootFor(cwd) {
  try {
    return git(["rev-parse", "--show-toplevel"], cwd).trim();
  } catch {
    return cwd;
  }
}

function parseArgs(argv) {
  const options = {
    command: null,
    base: null,
    staged: false,
    worktree: false,
    fromFile: null,
    out: null,
    dir: null,
    json: false,
    gate: false,
    help: false,
  };
  const rest = [...argv];
  const command = rest.shift();
  if (!command || command === "--help" || command === "-h") {
    options.help = true;
    return options;
  }
  if (command !== "start" && command !== "verify") {
    fail("Unknown command: " + command + "\n\n" + USAGE);
  }
  options.command = command;

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--staged") {
      options.staged = true;
    } else if (arg === "--worktree") {
      options.worktree = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--gate") {
      options.gate = true;
    } else if (arg === "--base") {
      options.base = rest[++i] || null;
      if (!options.base) fail("--base needs a git ref");
    } else if (arg === "--from-file") {
      options.fromFile = rest[++i] || null;
      if (!options.fromFile) fail("--from-file needs a path");
    } else if (arg === "--out") {
      options.out = rest[++i] || null;
      if (!options.out) fail("--out needs a directory");
    } else if (arg === "--dir") {
      options.dir = rest[++i] || null;
      if (!options.dir) fail("--dir needs a directory");
    } else {
      fail("Unknown option: " + arg + "\n\n" + USAGE);
    }
  }
  return options;
}

function stripDiffPrefix(raw) {
  if (raw === "/dev/null") return null;
  const unquoted =
    raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  return unquoted.replace(/^[ab]\//, "");
}

/*
 * Parse "git diff -U0" output into files with the new-side line number of every
 * added line, so coverage can be checked line by line instead of by feel.
 */
export function parseUnifiedDiff(text) {
  const files = [];
  const lines = text.split("\n");
  let current = null;

  const startFile = () => {
    current = {
      path: null,
      oldPath: null,
      status: "modified",
      binary: false,
      hunks: [],
      added: [],
      removed: [],
    };
    files.push(current);
    return current;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith("diff --git ")) {
      startFile();
      const match = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
      if (match) {
        current.oldPath = match[1];
        current.path = match[2];
      }
      continue;
    }
    if (!current) continue;

    if (line.startsWith("new file mode")) {
      current.status = "added";
      continue;
    }
    if (line.startsWith("deleted file mode")) {
      current.status = "deleted";
      continue;
    }
    if (line.startsWith("rename from ")) {
      current.oldPath = line.slice("rename from ".length);
      current.status = "renamed";
      continue;
    }
    if (line.startsWith("rename to ")) {
      current.path = line.slice("rename to ".length);
      current.status = "renamed";
      continue;
    }
    if (
      line.startsWith("Binary files ") ||
      line.startsWith("GIT binary patch")
    ) {
      current.binary = true;
      continue;
    }
    if (line.startsWith("--- ")) {
      const from = stripDiffPrefix(line.slice(4).trim());
      if (from) current.oldPath = from;
      continue;
    }
    if (line.startsWith("+++ ")) {
      const to = stripDiffPrefix(line.slice(4).trim());
      if (to) current.path = to;
      continue;
    }
    if (!line.startsWith("@@")) continue;

    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!header) continue;
    const hunk = {
      header: line,
      oldStart: Number(header[1]),
      oldLines: header[2] === undefined ? 1 : Number(header[2]),
      newStart: Number(header[3]),
      newLines: header[4] === undefined ? 1 : Number(header[4]),
      added: [],
      removed: [],
    };
    current.hunks.push(hunk);

    let oldNo = hunk.oldStart;
    let newNo = hunk.newStart;
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const body = lines[j];
      if (body.startsWith("diff --git ") || body.startsWith("@@ ")) break;
      if (body.startsWith("+")) {
        hunk.added.push({ line: newNo, text: body.slice(1) });
        current.added.push({ line: newNo, text: body.slice(1) });
        newNo += 1;
      } else if (body.startsWith("-")) {
        hunk.removed.push({ line: oldNo, text: body.slice(1) });
        current.removed.push({ line: oldNo, text: body.slice(1) });
        oldNo += 1;
      } else if (body.startsWith(" ")) {
        oldNo += 1;
        newNo += 1;
      }
    }
    i = j - 1;
  }

  return files
    .filter((file) => file.path)
    .map((file) => ({
      ...file,
      added: file.added.sort((a, b) => a.line - b.line),
      removed: file.removed.sort((a, b) => a.line - b.line),
    }));
}

function shortHead(cwd) {
  try {
    return git(["rev-parse", "--short", "HEAD"], cwd).trim();
  } catch {
    return "nogit";
  }
}

function timestamp(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join("");
}

export function buildScope({ files, base, mode, commit, id, source }) {
  return {
    version: 1,
    id,
    createdAt: new Date().toISOString(),
    base: base || null,
    mode,
    commit: commit || null,
    source: source || null,
    stats: {
      files: files.length,
      addedLines: files.reduce((total, file) => total + file.added.length, 0),
      removedLines: files.reduce(
        (total, file) => total + file.removed.length,
        0,
      ),
      binaryFiles: files.filter((file) => file.binary).length,
    },
    files,
  };
}

export function briefName(path) {
  return path.replace(/[\/]/g, "__") + ".md";
}

function clip(text) {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > MAX_LINE_TEXT
    ? oneLine.slice(0, MAX_LINE_TEXT) + " ..."
    : oneLine;
}

export function toBriefMarkdown(file) {
  const rows = [];
  rows.push("# " + file.path);
  rows.push("");
  rows.push(
    "status: **" +
      file.status +
      "** - +" +
      file.added.length +
      " / -" +
      file.removed.length +
      " - hunks: " +
      file.hunks.length +
      (file.binary ? " - binary" : ""),
  );
  if (file.oldPath && file.oldPath !== file.path) {
    rows.push("moved from: " + file.oldPath);
  }
  rows.push("");
  for (let index = 0; index < file.hunks.length; index += 1) {
    const hunk = file.hunks[index];
    rows.push("## Hunk " + (index + 1) + " - " + hunk.header);
    rows.push("");
    if (hunk.added.length > 0) {
      rows.push("Added (new-side line numbers):");
      rows.push("");
      rows.push("| line | code |");
      rows.push("| --- | --- |");
      for (const added of hunk.added) {
        rows.push(
          "| " + added.line + " | " + clip(added.text).replace(/\|/g, "\\|") + " |",
        );
      }
      rows.push("");
    }
    if (hunk.removed.length > 0) {
      rows.push("Removed (old-side line numbers):");
      rows.push("");
      rows.push("| line | code |");
      rows.push("| --- | --- |");
      for (const removed of hunk.removed) {
        rows.push(
          "| " +
            removed.line +
            " | " +
            clip(removed.text).replace(/\|/g, "\\|") +
            " |",
        );
      }
      rows.push("");
    }
  }
  if (file.hunks.length === 0) {
    rows.push(file.binary ? "Binary file: review by hand." : "Mode change only.");
    rows.push("");
  }
  return rows.join("\n");
}

export function toReport(scope) {
  const lines = [];
  lines.push("# Review " + scope.id);
  lines.push("");
  lines.push(
    scope.files.length +
      " files - +" +
      scope.stats.addedLines +
      " / -" +
      scope.stats.removedLines +
      " - base: " +
      (scope.base || scope.mode) +
      " - commit: " +
      (scope.commit || "uncommitted"),
  );
  lines.push("");
  lines.push("## Gate 0 - machine");
  lines.push("");
  lines.push("- [ ] pnpm run lint");
  lines.push("- [ ] pnpm run check:web (vitest + tsc)");
  lines.push("- [ ] pnpm run check:rust (fmt + clippy + cargo test)");
  lines.push("- [ ] pnpm run check:boundaries");
  lines.push("- [ ] pnpm run check:docs (version consistency)");
  lines.push(
    "- [ ] pnpm run test:browser when the change touches transcript, layout or motion",
  );
  lines.push("");
  lines.push("## Per-file passes");
  lines.push("");
  lines.push(
    "| file | +lines | brief | architecture | clean code | performance | tests | ui & copy |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const file of scope.files) {
    lines.push(
      "| " +
        file.path +
        " | " +
        file.added.length +
        " | " +
        briefName(file.path) +
        " | open | open | open | open | open |",
    );
  }
  lines.push("");
  lines.push("## Findings");
  lines.push("");
  lines.push("| id | severity | file:line | rule | title | status |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  lines.push("");
  lines.push("## Coverage");
  lines.push("");
  lines.push("node scripts/review-scope.mjs verify must report ok.");
  lines.push("");
  return lines.join("\n");
}

function loadJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(path + " is not valid JSON: " + error.message);
  }
}

function normalizeList(value, key) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value[key])) return value[key];
  return [];
}

function verdictRows(list) {
  return normalizeList(list, "verdicts").map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      fail("verdicts[" + index + "] must be an object");
    }
    const path = entry.path || entry.file;
    if (!path) fail("verdicts[" + index + "] has no path");
    const range = Array.isArray(entry.lines) ? entry.lines : null;
    const start = entry.start !== undefined ? entry.start : (range ? range[0] : null);
    const end =
      entry.end !== undefined
        ? entry.end
        : start === null
          ? null
          : (range ? range[1] : start);
    const status = entry.status || "clean";
    if (["clean", "finding", "deferred"].indexOf(status) === -1) {
      fail("verdicts[" + index + "] has an unknown status: " + status);
    }
    return {
      path,
      start: start === null ? null : Number(start),
      end: end === null ? null : Number(end),
      status,
      scope: entry.scope || (start === null ? "file" : "lines"),
      removals: Boolean(entry.removals),
      note: entry.note || null,
    };
  });
}

function findingRows(list) {
  return normalizeList(list, "findings").map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      fail("findings[" + index + "] must be an object");
    }
    const path = entry.file || entry.path;
    if (!path) fail("findings[" + index + "] has no file");
    const range = Array.isArray(entry.lines) ? entry.lines : null;
    const line = entry.line !== undefined ? entry.line : (range ? range[0] : null);
    const severity = entry.severity || "P2";
    if (!/^P[0-3]$/.test(severity)) {
      fail("findings[" + index + "] has an unknown severity: " + severity);
    }
    return {
      id: entry.id || "F" + (index + 1),
      path,
      line: line === null ? null : Number(line),
      endLine: range ? Number(range[1]) : null,
      severity,
      rule: entry.rule || "GEN",
      title: entry.title || "",
      status: entry.status || "open",
    };
  });
}

function rangesFor(rows, path) {
  return rows
    .filter((row) => row.path === path && row.scope === "lines")
    .map((row) => [Math.min(row.start, row.end), Math.max(row.start, row.end)])
    .sort((a, b) => a[0] - b[0]);
}

function mergeRanges(ranges) {
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1] + 1) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  return merged;
}

function uncoveredLines(addedLines, ranges) {
  const missing = [];
  for (const added of addedLines) {
    const hit = ranges.some(
      (range) => added.line >= range[0] && added.line <= range[1],
    );
    if (!hit) missing.push(added.line);
  }
  return missing;
}

function toRanges(lines) {
  const ranges = [];
  for (const line of lines) {
    const last = ranges[ranges.length - 1];
    if (last && line === last[1] + 1) last[1] = line;
    else ranges.push([line, line]);
  }
  return ranges;
}

export function checkCoverage(scope, verdicts, findings) {
  const verdictList = verdictRows(verdicts);
  const findingList = findingRows(findings);
  const scopePaths = new Set(scope.files.map((file) => file.path));
  const unknownVerdictPaths = [
    ...new Set(
      verdictList.map((row) => row.path).filter((path) => !scopePaths.has(path)),
    ),
  ];

  const uncovered = [];
  const missingRemovals = [];
  const missingFileVerdicts = [];

  for (const file of scope.files) {
    const fileVerdicts = verdictList.filter((row) => row.path === file.path);
    const fileFindings = findingList
      .filter((row) => row.path === file.path)
      .map((row) => ({
        path: file.path,
        start: Math.min(row.line, row.endLine === null ? row.line : row.endLine),
        end: Math.max(row.line, row.endLine === null ? row.line : row.endLine),
        scope: "lines",
      }));

    if (file.added.length === 0) {
      const hasFileVerdict = fileVerdicts.some((row) => row.scope === "file");
      if (!hasFileVerdict) missingFileVerdicts.push(file.path);
    }

    if (file.removed.length > 0 && !fileVerdicts.some((row) => row.removals)) {
      missingRemovals.push(file.path);
    }

    if (file.added.length === 0) continue;
    const ranges = mergeRanges(
      rangesFor(fileVerdicts.concat(fileFindings), file.path),
    );
    const missing = uncoveredLines(file.added, ranges);
    if (missing.length > 0) {
      uncovered.push({
        path: file.path,
        lines: toRanges(missing),
        count: missing.length,
      });
    }
  }

  const outsideScopeFindings = findingList.filter(
    (row) => !scopePaths.has(row.path),
  );
  const blockers = findingList.filter(
    (row) =>
      row.status === "open" &&
      (row.severity === "P0" || row.severity === "P1") &&
      scopePaths.has(row.path),
  );

  const ok =
    uncovered.length === 0 &&
    missingRemovals.length === 0 &&
    missingFileVerdicts.length === 0 &&
    unknownVerdictPaths.length === 0;

  return {
    ok,
    files: scope.files.length,
    addedLines: scope.stats.addedLines,
    coveredLines:
      scope.stats.addedLines -
      uncovered.reduce((total, row) => total + row.count, 0),
    uncovered,
    missingRemovals,
    missingFileVerdicts,
    unknownVerdictPaths,
    findings: findingList.length,
    blockers,
    outsideScopeFindings,
  };
}

function latestReviewDir(root) {
  const base = join(root, OUT_ROOT);
  if (!existsSync(base)) return null;
  const candidates = readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(base, entry.name))
    .filter((dir) => existsSync(join(dir, "scope.json")))
    .sort();
  return candidates.length > 0 ? candidates[candidates.length - 1] : null;
}

function formatRanges(ranges) {
  return ranges
    .map((range) => (range[0] === range[1] ? String(range[0]) : range[0] + "-" + range[1]))
    .join(", ");
}

function printCoverage(result) {
  console.log(
    "coverage " +
      (result.ok ? "ok" : "INCOMPLETE") +
      ": " +
      result.coveredLines +
      "/" +
      result.addedLines +
      " changed lines - " +
      result.files +
      " files",
  );
  for (const row of result.uncovered) {
    console.log("  uncovered  " + row.path + "  lines " + formatRanges(row.lines));
  }
  for (const path of result.missingRemovals) {
    console.log(
      '  removals   ' + path + '  (add { "path": "' + path + '", "removals": true })',
    );
  }
  for (const path of result.missingFileVerdicts) {
    console.log(
      '  file       ' +
        path +
        '  (add { "path": "' +
        path +
        '", "scope": "file", "status": "clean" })',
    );
  }
  for (const path of result.unknownVerdictPaths) {
    console.log("  unknown    " + path + "  is not part of this review");
  }
  if (result.blockers.length > 0) {
    console.log("open blockers: " + result.blockers.length);
    for (const row of result.blockers) {
      console.log(
        "  " +
          row.severity +
          " " +
          row.path +
          ":" +
          (row.line === null ? "?" : row.line) +
          "  " +
          row.rule +
          "  " +
          row.title,
      );
    }
  }
  if (result.outsideScopeFindings.length > 0) {
    console.log(
      "note: " +
        result.outsideScopeFindings.length +
        " finding(s) point outside the diff (reported, not gated)",
    );
  }
}

function startCommand(options) {
  const root = options.fromFile ? process.cwd() : repoRootFor(process.cwd());
  const mode = options.fromFile
    ? "patch"
    : options.staged
      ? "staged"
      : options.base
        ? "range"
        : "worktree";

  let diffText;
  if (options.fromFile) {
    diffText = readFileSync(resolve(options.fromFile), "utf8");
  } else if (mode === "staged") {
    diffText = git(["diff", "--no-color", "--no-ext-diff", "-U0", "--cached"], root);
  } else if (mode === "range") {
    diffText = git(
      ["diff", "--no-color", "--no-ext-diff", "-U0", options.base + "...HEAD"],
      root,
    );
    if (options.worktree) {
      diffText += git(["diff", "--no-color", "--no-ext-diff", "-U0", "HEAD"], root);
    }
  } else {
    diffText = git(["diff", "--no-color", "--no-ext-diff", "-U0", "HEAD"], root);
  }

  const files = parseUnifiedDiff(diffText);
  if (files.length === 0) {
    console.log("nothing to review: the diff is empty");
    return;
  }

  const id = timestamp(new Date()) + "-" + shortHead(root);
  const outDir = options.out ? resolve(options.out) : join(root, OUT_ROOT, id);
  const scope = buildScope({
    files,
    base: options.base,
    mode,
    commit: mode === "range" ? shortHead(root) : null,
    id,
    source: options.fromFile ? resolve(options.fromFile) : null,
  });

  mkdirSync(join(outDir, "briefs"), { recursive: true });
  writeFileSync(join(outDir, "scope.json"), JSON.stringify(scope, null, 2) + "\n");
  writeFileSync(join(outDir, "report.md"), toReport(scope));
  writeFileSync(join(outDir, "verdicts.json"), "[]\n");
  writeFileSync(join(outDir, "findings.json"), "[]\n");
  for (const file of files) {
    writeFileSync(join(outDir, "briefs", briefName(file.path)), toBriefMarkdown(file));
  }

  const gitignore = join(root, ".gitignore");
  if (!existsSync(gitignore) || readFileSync(gitignore, "utf8").indexOf(".review/") === -1) {
    console.warn("warning: add '.review/' to .gitignore so reviews stay local");
  }

  if (options.json) {
    console.log(JSON.stringify({ dir: outDir, scope }, null, 2));
    return;
  }

  console.log("review " + id);
  console.log(
    scope.stats.files +
      " files - +" +
      scope.stats.addedLines +
      " / -" +
      scope.stats.removedLines +
      " - mode: " +
      mode,
  );
  for (const file of files.slice(0, 20)) {
    console.log(
      "  " + file.path + "  +" + file.added.length + " / -" + file.removed.length,
    );
  }
  if (files.length > 20) console.log("  ... and " + (files.length - 20) + " more");
  console.log("");
  console.log("briefs: " + join(outDir, "briefs"));
  console.log("report: " + join(outDir, "report.md"));
  console.log("next: fill verdicts.json + findings.json, then run verify");
}

function verifyCommand(options) {
  const root = repoRootFor(process.cwd());
  const dir = options.dir ? resolve(options.dir) : latestReviewDir(root);
  if (!dir || !existsSync(join(dir, "scope.json"))) {
    fail("no review found: run 'node scripts/review-scope.mjs start' first");
  }
  const scope = loadJson(join(dir, "scope.json"), null);
  const verdicts = loadJson(join(dir, "verdicts.json"), []);
  const findings = loadJson(join(dir, "findings.json"), []);
  const result = checkCoverage(scope, verdicts, findings);
  const gateFail = options.gate && result.blockers.length > 0;
  const ok = result.ok && !gateFail;

  if (options.json) {
    const payload = { dir, gate: Boolean(options.gate), ok };
    for (const key of Object.keys(result)) payload[key] = result[key];
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log("review " + scope.id + " - " + dir);
    printCoverage(result);
  }
  process.exit(ok ? 0 : 1);
}

function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(USAGE);
    return;
  }
  if (options.command === "start") startCommand(options);
  else verifyCommand(options);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "audit") {
    const { auditMain } = await import("./audit-scope.mjs");
    auditMain(args.slice(1));
  } else {
    main(args);
  }
}
