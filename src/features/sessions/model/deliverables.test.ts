import { describe, expect, it } from "vitest";
import {
  addDeliverable,
  deliverablesOf,
  deliverableFromPath,
  removeDeliverable,
} from "./deliverables";
import type { Block, Session } from "./session";

function sessionWith(blocks: Block[]): Session {
  return { id: "s", blocks } as unknown as Session;
}

const userBlock = (id: string): Block =>
  ({ id, role: "user", text: "" }) as Block;
const replyBlock = (id: string): Block =>
  ({ id, role: "assistant", text: "" }) as Block;

describe("deliverableFromPath", () => {
  it("keeps the file name from either path separator", () => {
    expect(deliverableFromPath("/home/u/Downloads/KernelCode.AppImage").name).toBe(
      "KernelCode.AppImage",
    );
    expect(deliverableFromPath("C:\\out\\setup.deb").name).toBe("setup.deb");
  });
});

describe("addDeliverable", () => {
  it("pins the file on the newest user turn", () => {
    const session = sessionWith([userBlock("u1"), replyBlock("a1")]);
    const next = addDeliverable(session, "/out/app.AppImage");
    expect(next.blocks[0].deliverables).toEqual([
      { path: "/out/app.AppImage", name: "app.AppImage" },
    ]);
  });

  it("ignores a path already pinned", () => {
    const session = addDeliverable(
      sessionWith([userBlock("u1")]),
      "/out/app.AppImage",
    );
    expect(addDeliverable(session, "/out/app.AppImage")).toBe(session);
  });

  it("does nothing when the session has no user turn", () => {
    const session = sessionWith([replyBlock("a1")]);
    expect(addDeliverable(session, "/out/app.AppImage")).toBe(session);
  });
});

describe("removeDeliverable", () => {
  it("drops the file from every block that carries it", () => {
    const pinned = addDeliverable(
      sessionWith([userBlock("u1")]),
      "/out/app.AppImage",
    );
    const next = removeDeliverable(pinned, "/out/app.AppImage");
    expect(next.blocks[0].deliverables).toEqual([]);
  });

  it("returns the same session when nothing matches", () => {
    const session = sessionWith([userBlock("u1")]);
    expect(removeDeliverable(session, "/nope")).toBe(session);
  });
});

describe("deliverablesOf", () => {
  it("collects the files of a turn once each", () => {
    const first = addDeliverable(
      sessionWith([userBlock("u1")]),
      "/out/app.AppImage",
    );
    const both = addDeliverable(first, "/out/setup.deb");
    expect(deliverablesOf(both.blocks).map((file) => file.name)).toEqual([
      "app.AppImage",
      "setup.deb",
    ]);
  });
});
