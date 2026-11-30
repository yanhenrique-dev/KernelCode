const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");

function tsxFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) tsxFiles(full, out);
    else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test."))
      out.push(full);
  }
  return out;
}

test("every literal settings row has the DOM id search scrolls to", () => {
  const source = tsxFiles(path.join(ROOT, "src"))
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  const rows = new Set(
    [...source.matchAll(/data-setting-id="([^"]+)"/g)].map((match) => match[1]),
  );
  const targets = new Set(
    [
      ...[...source.matchAll(/settingDomId\("([^"]+)"\)/g)].map(
        (match) => match[1],
      ),
      ...[...source.matchAll(/id="setting-([^"]+)"/g)].map((match) => match[1]),
    ],
  );
  assert.deepEqual(
    [...rows].filter((id) => !targets.has(id)).sort(),
    [],
    "a searchable row is missing its setting-<id> target",
  );
});
