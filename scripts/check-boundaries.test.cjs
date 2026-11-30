const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

test("check-boundaries reports and enforces the fan-out ratchet", () => {
  const output = execFileSync(
    process.execPath,
    [path.join(ROOT, "scripts/check-boundaries.mjs")],
    { cwd: ROOT, encoding: "utf8" },
  );

  const match = /max-model-bridge-fanout\s+(\d+)\s*\/\s*(\d+)\s+ok/.exec(output);
  assert.ok(
    match,
    "the fan-out metric must be part of the architecture budget report",
  );
  assert.ok(
    Number(match[1]) <= Number(match[2]),
    "the measured fan-out must not exceed its budget",
  );
});
