import { expect, it } from "vitest";
import {
  mcpPickerServers,
  mcpTagParts,
  newMcpTag,
  taggedMcpServers,
} from "./mcpPicker";
import type { McpConnection } from "../../settings/model/mcp";

const servers: McpConnection[] = [
  {
    provider: "opencode",
    name: "docs",
    scope: "project",
    configPath: "/repo/.mcp.json",
    transport: "stdio",
  },
  {
    provider: "opencode",
    name: "search",
    scope: "user",
    configPath: "/home/.opencode/search.json",
    transport: "http",
  },
];

it("filters by the search query and ranks names alphabetically", () => {
  expect(mcpPickerServers(servers, "").map((server) => server.name)).toEqual([
    "docs",
    "search",
  ]);
  expect(
    mcpPickerServers(servers, "docs").map((server) => server.name),
  ).toEqual(["docs"]);
});

it("makes disabled entries unselectable even when the CLI reports them", () => {
  const [server] = mcpPickerServers(
    [{ ...servers[0], enabled: false }],
    "",
  );
  expect(server.availability).toBe("unavailable");
  expect(server.detail).toBe("Disabled in provider configuration");
  const [enabledAgain] = mcpPickerServers([{ ...servers[0] }], "");
  expect(enabledAgain.availability).toBe("available");
  expect(enabledAgain.detail).toBe("Configured for this provider");
});

it("keeps MCP references inline and only uses tags still in the draft", () => {
  const docs = newMcpTag(servers[0], []);
  const searchTag = newMcpTag(servers[1], [docs]);
  expect(docs.token).toBe("@mcp/docs");
  expect(searchTag.token).toBe("@mcp/search");
  const text = `Ask ${docs.token} about this, then ${searchTag.token}.`;
  expect(
    mcpTagParts(text, [docs, searchTag]).filter((part) => part.tag),
  ).toHaveLength(2);
  expect(taggedMcpServers(text, [docs, searchTag])).toHaveLength(2);
  expect(taggedMcpServers(`Ask ${docs.token}2 about this`, [docs])).toEqual([]);
  expect(taggedMcpServers("Ask about this", [docs])).toEqual([]);
});
