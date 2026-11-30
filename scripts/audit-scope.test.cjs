const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const MODULE = pathToFileURL(path.join(ROOT, "scripts/audit-scope.mjs")).href;
const load = () => import(MODULE);

test("globToRegExp matches nested paths only for a double star", async () => {
  const { globToRegExp } = await load();

  assert.equal(globToRegExp("src/**").test("src/a/b/c.ts"), true);
  assert.equal(globToRegExp("src/**").test("lib/a.ts"), false);
  assert.equal(globToRegExp("src/*/*.ts").test("src/a/b.ts"), true);
  assert.equal(globToRegExp("src/*/*.ts").test("src/a/b/c.ts"), false);
  assert.equal(globToRegExp("*.md").test("README.md"), true);
  assert.equal(globToRegExp("*.md").test("docs/ARCHITECTURE.md"), false);
  assert.equal(globToRegExp("a+(b).ts").test("a+(b).ts"), true);
});

test("unitize splits at the unit size and folds a short tail", async () => {
  const { unitize } = await load();

  assert.deepEqual(unitize(1, 400), [[1, 1]]);
  assert.deepEqual(unitize(400, 400), [[1, 400]]);
  assert.deepEqual(unitize(800, 400), [
    [1, 400],
    [401, 800],
  ]);
  // 401..450 is only 50 lines: folded into the previous unit.
  assert.deepEqual(unitize(450, 400), [[1, 450]]);
  // 401..560 has 160 lines: kept as its own unit.
  assert.deepEqual(unitize(560, 400), [
    [1, 400],
    [401, 560],
  ]);
});

test("assignWaves gives each file to the first matching wave", async () => {
  const { assignWaves } = await load();
  const plan = {
    waves: [
      { id: "S", tier: "S", depth: "lines", globs: ["src/integrations/**"] },
      { id: "A", tier: "A", depth: "lines", globs: ["src/**"], exclude: ["src/legacy/**"] },
      { id: "B", tier: "B", depth: "scan", globs: ["**/*.css"] },
    ],
  };
  const { assignments, unassigned } = assignWaves(plan, [
    "src/integrations/a.ts",
    "src/features/b.ts",
    "src/legacy/c.ts",
    "src/style.css",
    "other/style.css",
    "other/d.md",
  ]);

  // src/** is declared before **/*.css, so the css inside src stays with A.
  assert.deepEqual(assignments.get("S"), ["src/integrations/a.ts"]);
  assert.deepEqual(assignments.get("A"), ["src/features/b.ts", "src/style.css"]);
  assert.deepEqual(assignments.get("B"), ["other/style.css"]);
  // The exclude leaves the legacy file with no owner, which the plan check
  // must surface instead of silently dropping it.
  assert.deepEqual(unassigned, ["src/legacy/c.ts", "other/d.md"]);
});

const MANIFEST = {
  wave: "W",
  tier: "S",
  depth: "lines",
  units: [
    { id: "W-0001", path: "a.ts", start: 1, end: 10, lines: 10, kind: "source" },
    { id: "W-0002", path: "a.ts", start: 11, end: 20, lines: 10, kind: "source" },
  ],
};

const CLEAN = [
  { unit: "W-0001", depth: "lines", status: "clean" },
  { unit: "W-0002", depth: "lines", status: "clean" },
];

test("checkWave needs a verdict for every unit", async () => {
  const { checkWave } = await load();
  const result = checkWave({
    manifest: MANIFEST,
    verdicts: [CLEAN[0]],
    findings: [],
    seed: [],
    required: "lines",
    gate: true,
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ["W-0002"]);
  assert.equal(result.coveredLines, 10);
});

test("checkWave rejects a verdict below the required depth", async () => {
  const { checkWave } = await load();
  const result = checkWave({
    manifest: MANIFEST,
    verdicts: [
      { unit: "W-0001", depth: "scan", status: "clean" },
      { unit: "W-0002", depth: "lines", status: "clean" },
    ],
    findings: [],
    seed: [],
    required: "lines",
    gate: true,
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.shallow, [{ unit: "W-0001", depth: "scan", required: "lines" }]);
});

test("checkWave rejects findings outside the unit ranges and unknown units", async () => {
  const { checkWave } = await load();
  const result = checkWave({
    manifest: MANIFEST,
    verdicts: [...CLEAN, { unit: "W-9999", depth: "lines", status: "clean" }],
    findings: [
      { id: "F1", severity: "P2", file: "a.ts", line: 15, title: "inside" },
      { id: "F2", severity: "P2", file: "a.ts", line: 99, title: "outside" },
    ],
    seed: [],
    required: "lines",
    gate: false,
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.unknownVerdicts, ["W-9999"]);
  assert.deepEqual(result.outOfRange, ["F2 a.ts:99"]);
});

test("checkWave gates open P0 and P1 only", async () => {
  const { checkWave } = await load();
  const findings = [
    { id: "F1", severity: "P1", file: "a.ts", line: 5, title: "open", status: "open" },
    { id: "F2", severity: "P0", file: "a.ts", line: 6, title: "fixed", status: "fixed" },
    { id: "F3", severity: "P3", file: "a.ts", line: 7, title: "nit", status: "open" },
  ];
  const strict = checkWave({
    manifest: MANIFEST,
    verdicts: CLEAN,
    findings,
    seed: [],
    required: "lines",
    gate: true,
  });
  const soft = checkWave({
    manifest: MANIFEST,
    verdicts: CLEAN,
    findings,
    seed: [],
    required: "lines",
    gate: false,
  });

  assert.equal(strict.ok, false);
  assert.deepEqual(strict.blockers.map((finding) => finding.id), ["F1"]);
  assert.equal(soft.ok, true);
});

test("checkWave wants the seed of its own files classified", async () => {
  const { checkWave } = await load();
  const seed = [
    { id: "S1", severity: "P1", file: "a.ts", line: 3, title: "seed", status: "unverified" },
    { id: "S2", severity: "P2", file: "b.ts", line: 3, title: "other wave", status: "unverified" },
  ];
  const result = checkWave({
    manifest: MANIFEST,
    verdicts: CLEAN,
    findings: [],
    seed,
    required: "lines",
    gate: true,
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.unverifiedSeed, ["S1"]);
});

test("the committed plan assigns every tracked code file", () => {
  const output = execFileSync(
    process.execPath,
    [path.join(ROOT, "scripts/audit-scope.mjs"), "plan", "--json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const plan = JSON.parse(output);
  const declared = JSON.parse(
    require("node:fs").readFileSync(path.join(ROOT, "scripts/audit-plan.json"), "utf8"),
  );

  assert.deepEqual(
    plan.waves.map((wave) => wave.wave),
    declared.waves.map((wave) => wave.id),
  );
  assert.deepEqual(plan.unassigned, []);
  for (const wave of plan.waves) {
    assert.ok(wave.files > 0, wave.wave + " must own at least one file");
    assert.ok(wave.lines > 0, wave.wave + " must own at least one line");
  }
  const totalLines = plan.waves.reduce((sum, wave) => sum + wave.lines, 0);
  assert.ok(totalLines > 300000, "the plan must cover the whole codebase");
});

test("trackedFiles skips a staged deletion that is gone from disk", async () => {
  const { trackedFiles } = await load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "audit-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    fs.writeFileSync(path.join(root, "kept.ts"), "export const kept = 1;\n");
    fs.writeFileSync(path.join(root, "removed.ts"), "export const gone = 1;\n");
    execFileSync("git", ["add", "kept.ts", "removed.ts"], { cwd: root });
    fs.unlinkSync(path.join(root, "removed.ts"));

    const files = trackedFiles(root);
    assert.ok(files.includes("kept.ts"));
    assert.ok(!files.includes("removed.ts"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
