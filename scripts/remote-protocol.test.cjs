const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

function declared(name) {
  const source = read("src/features/connections/model/protocol.ts");
  const block = source.slice(source.indexOf(`export const ${name} = [`));
  const list = block.slice(0, block.indexOf("] as const;"));
  return [...list.matchAll(/"([\w.]+)"/g)].map((match) => match[1]).sort();
}

function dispatched(file, startMarker, endMarker) {
  const source = read(file);
  const from = source.indexOf(startMarker);
  assert.notEqual(from, -1, `${startMarker} is missing`);
  const to = source.indexOf(endMarker, from);
  const block = source.slice(from, to === -1 ? undefined : to);
  return [...block.matchAll(/case "([\w.]+)":/g)].map((match) => match[1]).sort();
}

test("the Node host dispatches every declared protocol method", () => {
  assert.deepEqual(
    dispatched("host/server.ts", "switch (input.method) {", "default:"),
    declared("HOST_METHODS"),
  );
});

test("the Node host dispatches every shared workspace command", () => {
  assert.deepEqual(
    dispatched(
      "host/workspace-commands.ts",
      "switch (command as WorkspaceCommand) {",
      "private async allowedRoots()",
    ),
    declared("WORKSPACE_COMMANDS"),
  );
});
