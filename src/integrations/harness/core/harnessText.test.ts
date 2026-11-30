import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  staged: {
    branch: "feature/x",
    summary: "src/a.ts | 1 +",
    patch: "STAGED_PATCH",
  },
  range: {
    base: "main",
    head: "feature/x",
    commitSummary: "Add thing\n\nmore detail",
    diffSummary: "1 file changed",
    diffPatch: "RANGE_PATCH",
  },
}));

vi.mock("../../../platform/tauri/fs", () => ({
  gitStagedContext: vi.fn(async () => state.staged),
  gitRangeContext: vi.fn(async () => state.range),
}));

import {
  generateBranchNameWith,
  generateCommitMessageWith,
  generatePrContentWith,
  generateSessionTitleWith,
  type HarnessTextGenerator,
} from "./harnessText";

function responder(
  output: string,
  prompts: string[] = [],
): HarnessTextGenerator {
  return async (input) => {
    prompts.push(input.prompt);
    return output;
  };
}

function failing(error: Error, prompts: string[] = []): HarnessTextGenerator {
  return async (input) => {
    prompts.push(input.prompt);
    throw error;
  };
}

beforeEach(() => {
  state.staged.patch = "STAGED_PATCH";
  state.range.commitSummary = "Add thing\n\nmore detail";
});

it("builds the commit prompt from staged changes and formats the answer", async () => {
  const prompts: string[] = [];
  const message = await generateCommitMessageWith(
    responder('{"subject":"Add feature","body":"Details"}', prompts),
    "/repo",
    undefined,
    ["src/a.ts"],
  );

  expect(message).toBe("Add feature\n\nDetails");
  expect(prompts[0]).toContain("STAGED_PATCH");
  expect(prompts[0]).toContain("feature/x");
});

it("rejects an answer that is not a commit message", async () => {
  await expect(
    generateCommitMessageWith(responder("I cannot do that"), "/repo"),
  ).rejects.toThrow();
});

it("falls back to the range summary when the PR answer fails", async () => {
  const content = await generatePrContentWith(
    failing(new Error("provider down")),
    "/repo",
  );

  expect(content).toEqual({
    title: "Add thing",
    body: "Add thing\n\nmore detail",
    base: "main",
    head: "feature/x",
  });
});

it("parses a branch name from the answer", async () => {
  const prompts: string[] = [];
  const branch = await generateBranchNameWith(
    responder('{"branch":"feat/add-thing"}', prompts),
    "/repo",
    "add a thing",
  );

  expect(branch).toBe("feat/add-thing");
  expect(prompts[0]).toContain("add a thing");
});

it("parses the session title JSON and work item hint", async () => {
  const title = await generateSessionTitleWith(
    responder('{"title":"Ship the fix","workItem":{"kind":"pr","number":42}}'),
    { cwd: "/repo", message: "fixes #42" },
  );

  expect(title).toEqual({
    title: "Ship the fix",
    workItem: { kind: "pr", number: 42 },
  });
});

it("returns no title when the provider fails", async () => {
  await expect(
    generateSessionTitleWith(failing(new Error("provider down")), {
      cwd: "/repo",
      message: "hello",
    }),
  ).resolves.toBeNull();
});
