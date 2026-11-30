const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const MODULE = pathToFileURL(path.resolve(__dirname, "review-scope.mjs")).href;
const load = () => import(MODULE);

const FIXTURE = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -10,0 +11,2 @@",
  "+const a = 1;",
  "+const b = 2;",
  "@@ -20,2 +22,1 @@",
  "-old();",
  "-gone();",
  "+kept();",
  "diff --git a/src/new.ts b/src/new.ts",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/src/new.ts",
  "@@ -0,0 +1,1 @@",
  "+export const x = 1;",
  "diff --git a/src/old.ts b/src/old.ts",
  "deleted file mode 100644",
  "--- a/src/old.ts",
  "+++ /dev/null",
  "@@ -1,1 +0,0 @@",
  "-a();",
  "diff --git a/src/logo.png b/src/logo.png",
  "Binary files a/src/logo.png and b/src/logo.png differ",
  "",
].join("\n");

test("parseUnifiedDiff keeps the new-side line number of every added line", async () => {
  const { parseUnifiedDiff } = await load();
  const files = parseUnifiedDiff(FIXTURE);
  const a = files.find((file) => file.path === "src/a.ts");

  assert.deepEqual(
    a.added.map((row) => row.line),
    [11, 12, 22],
  );
  assert.deepEqual(
    a.removed.map((row) => row.line),
    [20, 21],
  );
  assert.equal(a.hunks.length, 2);
  assert.equal(a.status, "modified");
});

test("parseUnifiedDiff tags added, deleted and binary files", async () => {
  const { parseUnifiedDiff } = await load();
  const files = parseUnifiedDiff(FIXTURE);

  assert.equal(files.find((file) => file.path === "src/new.ts").status, "added");
  assert.equal(files.find((file) => file.path === "src/old.ts").status, "deleted");
  assert.equal(files.find((file) => file.path === "src/logo.png").binary, true);
});

test("parseUnifiedDiff keeps the path of a rename", async () => {
  const { parseUnifiedDiff } = await load();
  const files = parseUnifiedDiff(
    [
      "diff --git a/src/before.ts b/src/after.ts",
      "similarity index 95%",
      "rename from src/before.ts",
      "rename to src/after.ts",
      "@@ -1,0 +1,1 @@",
      "+const moved = true;",
      "",
    ].join("\n"),
  );

  assert.equal(files.length, 1);
  assert.equal(files[0].path, "src/after.ts");
  assert.equal(files[0].oldPath, "src/before.ts");
  assert.equal(files[0].status, "renamed");
});

test("buildScope counts lines and files", async () => {
  const { buildScope, parseUnifiedDiff } = await load();
  const scope = buildScope({
    files: parseUnifiedDiff(FIXTURE),
    mode: "patch",
    id: "test",
  });

  assert.equal(scope.stats.files, 4);
  assert.equal(scope.stats.addedLines, 4);
  assert.equal(scope.stats.removedLines, 3);
  assert.equal(scope.stats.binaryFiles, 1);
});

const SCOPE = {
  id: "test",
  stats: { addedLines: 4, removedLines: 3, files: 3, binaryFiles: 0 },
  files: [
    {
      path: "src/a.ts",
      status: "modified",
      binary: false,
      added: [
        { line: 11, text: "const a = 1;" },
        { line: 12, text: "const b = 2;" },
        { line: 22, text: "kept();" },
      ],
      removed: [
        { line: 20, text: "old();" },
        { line: 21, text: "gone();" },
      ],
      hunks: [],
    },
    {
      path: "src/new.ts",
      status: "added",
      binary: false,
      added: [{ line: 1, text: "export const x = 1;" }],
      removed: [],
      hunks: [],
    },
    {
      path: "src/old.ts",
      status: "deleted",
      binary: false,
      added: [],
      removed: [{ line: 1, text: "a();" }],
      hunks: [],
    },
  ],
};

test("checkCoverage fails when a changed line has no verdict", async () => {
  const { checkCoverage } = await load();
  const result = checkCoverage(
    SCOPE,
    [{ path: "src/a.ts", start: 11, end: 12, status: "clean", removals: true }],
    [],
  );

  assert.equal(result.ok, false);
  assert.deepEqual(result.uncovered, [
    { path: "src/a.ts", lines: [[22, 22]], count: 1 },
    { path: "src/new.ts", lines: [[1, 1]], count: 1 },
  ]);
});

test("checkCoverage accepts a verdict range and per-file verdicts", async () => {
  const { checkCoverage } = await load();
  const result = checkCoverage(
    SCOPE,
    [
      { path: "src/a.ts", lines: [11, 22], status: "clean", removals: true },
      { path: "src/new.ts", start: 1, end: 1, status: "clean" },
      { path: "src/old.ts", scope: "file", status: "clean", removals: true },
    ],
    [],
  );

  assert.equal(result.ok, true);
  assert.equal(result.coveredLines, 4);
});

test("checkCoverage requires an acknowledged removal and a file verdict", async () => {
  const { checkCoverage } = await load();
  const result = checkCoverage(
    SCOPE,
    [{ path: "src/a.ts", lines: [11, 22], status: "clean" }],
    [],
  );

  assert.equal(result.ok, false);
  assert.deepEqual(result.missingRemovals, ["src/a.ts", "src/old.ts"]);
  assert.deepEqual(result.missingFileVerdicts, ["src/old.ts"]);
});

test("checkCoverage gates only open P0 and P1 inside the diff", async () => {
  const { checkCoverage } = await load();
  const verdicts = [
    { path: "src/a.ts", lines: [11, 22], status: "clean", removals: true },
    { path: "src/new.ts", start: 1, end: 1, status: "clean" },
    { path: "src/old.ts", scope: "file", status: "clean", removals: true },
  ];
  const findings = [
    { id: "F1", severity: "P1", file: "src/a.ts", line: 22, title: "swallowed error" },
    { id: "F2", severity: "P0", file: "src/elsewhere.ts", line: 3, title: "pre-existing" },
    { id: "F3", severity: "P3", file: "src/new.ts", line: 1, title: "nit" },
    { id: "F4", severity: "P1", file: "src/new.ts", line: 1, title: "fixed", status: "fixed" },
  ];
  const result = checkCoverage(SCOPE, verdicts, findings);

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.blockers.map((row) => row.id),
    ["F1"],
  );
  assert.deepEqual(
    result.outsideScopeFindings.map((row) => row.id),
    ["F2"],
  );
});

test("checkCoverage rejects a verdict for a file outside the diff", async () => {
  const { checkCoverage } = await load();
  const result = checkCoverage(
    SCOPE,
    [
      { path: "src/a.ts", lines: [11, 22], status: "clean", removals: true },
      { path: "src/new.ts", start: 1, end: 1, status: "clean" },
      { path: "src/old.ts", scope: "file", status: "clean", removals: true },
      { path: "src/typo.ts", start: 1, end: 1, status: "clean" },
    ],
    [],
  );

  assert.equal(result.ok, false);
  assert.deepEqual(result.unknownVerdictPaths, ["src/typo.ts"]);
});

test("findings cover the lines they point at", async () => {
  const { checkCoverage } = await load();
  const result = checkCoverage(
    SCOPE,
    [
      { path: "src/a.ts", lines: [11, 12], status: "clean", removals: true },
      { path: "src/old.ts", scope: "file", status: "clean", removals: true },
    ],
    [
      { id: "F1", severity: "P2", file: "src/a.ts", line: 22, rule: "CC-03", title: "kept() ignores failure" },
      { id: "F2", severity: "P3", file: "src/new.ts", line: 1, title: "export has no test" },
    ],
  );

  assert.equal(result.ok, true);
  assert.equal(result.coveredLines, 4);
  assert.deepEqual(result.uncovered, []);
});
