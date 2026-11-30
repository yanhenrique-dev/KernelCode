// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inboxInvoke } from "./inboxBridge";
import { linearTeamIdsForFetch } from "./linear";

vi.mock("./inboxBridge", () => ({ inboxInvoke: vi.fn() }));

beforeEach(() => {
  vi.mocked(inboxInvoke).mockReset();
});

describe("linearTeamIdsForFetch", () => {
  const teams = [
    { id: "t1", key: "ENG", name: "Engineering" },
    { id: "t2", key: "DES", name: "Design" },
  ];

  it("sends no team filter when nothing is hidden", () => {
    expect(linearTeamIdsForFetch(teams, [])).toBeNull();
  });

  it("keeps visible team ids", () => {
    expect(linearTeamIdsForFetch(teams, ["t2"])).toEqual(["t1"]);
  });

  it("returns empty when every known team is hidden", () => {
    expect(linearTeamIdsForFetch(teams, ["t1", "t2"])).toEqual([]);
  });

  it("sends no team filter when hidden ids match no team", () => {
    expect(linearTeamIdsForFetch(teams, ["gone"])).toBeNull();
  });
});

it("drops cached issue data when the token changes", async () => {
  vi.mocked(inboxInvoke).mockImplementation(async (command) => {
    if (command === "linear_issue_details")
      return { body: "old account", author: "Ada" };
    if (command === "linear_set_token") return { connected: true };
    throw new Error(`Unexpected command: ${command}`);
  });
  const {
    linearIssueDetails,
    peekLinearIssueDetails,
    saveLinearToken,
  } = await import("./linear");

  await linearIssueDetails("lin-1");
  expect(peekLinearIssueDetails("lin-1")).not.toBeNull();

  await saveLinearToken(" new-token ");
  expect(inboxInvoke).toHaveBeenCalledWith("linear_set_token", {
    token: "new-token",
  });
  expect(peekLinearIssueDetails("lin-1")).toBeNull();
});
