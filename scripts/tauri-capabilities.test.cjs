const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

test("a webview that restores a hidden window has the show permission", () => {
  const shortcuts = read("src/app/hooks/useWorkspaceShortcuts.ts");
  if (!/\.show\(\)/.test(shortcuts)) return;
  const capabilities = JSON.parse(
    read("src-tauri/capabilities/default.json"),
  );
  assert.ok(
    capabilities.permissions.includes("core:window:allow-show"),
    "win.show() needs core:window:allow-show in the default capability",
  );
});
