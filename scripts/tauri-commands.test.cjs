const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src-tauri/src");

function rustFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) rustFiles(full, out);
    else if (entry.name.endsWith(".rs")) out.push(full);
  }
  return out;
}

function declaredCommands() {
  const names = new Set();
  for (const file of rustFiles(SRC)) {
    const source = fs.readFileSync(file, "utf8");
    const pattern = /#\[tauri::command[^\]]*\][\s\S]{0,200}?(?:pub\(crate\) |pub )?(?:async )?fn (\w+)/g;
    for (const match of source.matchAll(pattern)) names.add(match[1]);
  }
  return names;
}

function registeredCommands() {
  const lib = fs.readFileSync(path.join(SRC, "lib.rs"), "utf8");
  const start = lib.indexOf("tauri::generate_handler![");
  assert.notEqual(start, -1, "generate_handler! is missing");
  const end = lib.indexOf("])", start);
  const block = lib.slice(start, end);
  return new Set(
    [...block.matchAll(/^\s+[\w:]+::(\w+)|^\s+(\w+),/gm)].map((match) =>
      match[1] ?? match[2],
    ),
  );
}

test("every declared Tauri command is registered, grouped by domain", () => {
  const declared = declaredCommands();
  const registered = registeredCommands();
  assert.deepEqual(
    [...declared].filter((name) => !registered.has(name)).sort(),
    [],
    "declared but not registered",
  );
  assert.deepEqual(
    [...registered].filter((name) => !declared.has(name)).sort(),
    [],
    "registered but not declared",
  );
});
