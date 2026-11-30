const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");

function eventMap(file, pattern) {
  const source = fs.readFileSync(path.join(ROOT, file), "utf8");
  const entries = [...source.matchAll(pattern)].map((match) => [
    match[1],
    match[2],
  ]);
  assert.equal(new Set(entries.map(([key]) => key)).size, entries.length);
  return new Map(entries);
}

test("the Rust and webview Tauri event registries agree", () => {
  const rust = eventMap(
    "src-tauri/src/events.rs",
    /const ([A-Z0-9_]+): &str = "([^"]+)";/g,
  );
  const webview = eventMap(
    "src/shared/lib/tauriEvents.ts",
    /^  ([A-Z0-9_]+): "([^"]+)",$/gm,
  );

  assert.deepEqual([...webview].sort(), [...rust].sort());
});
