import { describe, expect, it } from "vitest";
import { resolveWorkspaceFileReference } from "../../../shared/lib/paths";
import { remarkWorkspaceFileLinks } from "./markdownFileLinks";

type Node = { type: string; url?: string; children?: Node[] };

function rewrite(url: string, cwd: string): string | undefined {
  const tree: Node = { type: "link", url, children: [] };
  remarkWorkspaceFileLinks({ cwd })(tree);
  return tree.url;
}

describe("remarkWorkspaceFileLinks", () => {
  it("rewrites a local file link to a local href", () => {
    expect(rewrite("src/app.ts", "/work/repo")).toBe("/work/repo/src/app.ts");
  });

  it("keeps a remote reference resolvable against its remote cwd", () => {
    const cwd = "remote://env/home/me/repo";
    const href = rewrite("src/app.ts", cwd);
    expect(href).toBe("src/app.ts");
    expect(resolveWorkspaceFileReference(href!, cwd)?.path).toBe(
      "remote://env/home/me/repo/src/app.ts",
    );
  });

  it("ignores a malformed link url without throwing", () => {
    const malformed = { type: "link", url: 42, children: [] };
    const tree = malformed as unknown as Node;
    expect(() => remarkWorkspaceFileLinks({ cwd: "/work/repo" })(tree)).not.toThrow();
    expect(malformed.url).toBe(42);
  });

  it("keeps an absolute remote reference untouched", () => {
    const cwd = "remote://env/home/me/repo";
    const href = rewrite("/home/me/repo/src/app.ts", cwd);
    expect(href).toBe("/home/me/repo/src/app.ts");
    expect(resolveWorkspaceFileReference(href!, cwd)?.path).toBe(
      "remote://env/home/me/repo/src/app.ts",
    );
  });
});
