import { describe, expect, it } from "vitest";
import {
  contentFingerprint,
  displayAttachments,
  duplicatedAttachments,
  filesFromClipboard,
  MAX_ATTACHMENTS,
  mergeAttachments,
  pastedTextFile,
  uniquePastedFiles,
} from "./attachments";
import type { Attachment } from "./session";

function file(name: string, type: string, body = "x") {
  return new File([body], name, { type });
}

function item(next: File): {
  kind: string;
  type: string;
  getAsFile: () => File | null;
} {
  return {
    kind: "file",
    type: next.type,
    getAsFile: () => next,
  };
}

function attachment(
  partial: Partial<Attachment> & Pick<Attachment, "id" | "name">,
): Attachment {
  return {
    mimeType: "image/png",
    kind: "image",
    size: 4,
    ...partial,
  };
}

describe("displayAttachments", () => {
  it("keeps only durable data when a path is available", () => {
    const pasted = attachment({
      id: "a",
      name: "shot.png",
      path: "/data/attachments/shot.png",
      data: "YWJj",
      previewUrl: "blob:live",
    });
    expect(displayAttachments([pasted])).toEqual([
      {
        id: "a",
        name: "shot.png",
        mimeType: "image/png",
        kind: "image",
        size: 4,
        path: "/data/attachments/shot.png",
        copyFromPath: true,
      },
    ]);
  });

  it("keeps the embedded payload for legacy attachments without a path", () => {
    const pasted = attachment({ id: "b", name: "legacy.png", data: "YWJj" });
    expect(displayAttachments([pasted])[0]?.data).toBe("YWJj");
  });
});

describe("mergeAttachments", () => {
  it("keeps previously attached images when adding more", () => {
    const first = attachment({ id: "a", name: "one.png" });
    const second = attachment({ id: "b", name: "two.png" });
    expect(mergeAttachments([first], [second]).map((file) => file.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("skips the same path twice", () => {
    const first = attachment({
      id: "a",
      name: "shot.png",
      path: "/tmp/shot.png",
    });
    const again = attachment({
      id: "b",
      name: "shot.png",
      path: "/tmp/shot.png",
    });
    expect(mergeAttachments([first], [again])).toEqual([first]);
  });

  it("skips the same content pasted twice under a new id", () => {
    const first = attachment({
      id: "a",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    const again = attachment({
      id: "b",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    expect(mergeAttachments([first], [again])).toEqual([first]);
  });

  it("keeps files that only share a name", () => {
    const first = attachment({
      id: "a",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    const other = attachment({
      id: "b",
      name: "image.png",
      contentHash: "cccc3333dddd4444",
    });
    expect(mergeAttachments([first], [other]).map((file) => file.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("never grows past the cap, even when the batch is already full", () => {
    const full = Array.from({ length: MAX_ATTACHMENTS }, (_, index) =>
      attachment({ id: `a${index}`, name: `file-${index}.png` }),
    );
    const extra = attachment({ id: "extra", name: "extra.png" });
    const duplicate = attachment({ id: "a0", name: "file-0.png" });

    expect(mergeAttachments(full, [extra])).toEqual(full);
    expect(mergeAttachments(full, [duplicate])).toEqual(full);
    expect(
      mergeAttachments(full.slice(0, MAX_ATTACHMENTS - 1), [extra]),
    ).toHaveLength(MAX_ATTACHMENTS);
  });
});

describe("duplicatedAttachments", () => {
  it("reports the attachment that was already attached", () => {
    const first = attachment({
      id: "a",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    const again = attachment({
      id: "b",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    const fresh = attachment({
      id: "c",
      name: "other.png",
      contentHash: "cccc3333dddd4444",
    });

    expect(
      duplicatedAttachments([first], [again, fresh]).map((f) => f.id),
    ).toEqual(["a"]);
  });

  it("reports the hit inside the same batch", () => {
    const one = attachment({
      id: "a",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });
    const two = attachment({
      id: "b",
      name: "image.png",
      contentHash: "aaaa1111bbbb2222",
    });

    expect(duplicatedAttachments([], [one, two]).map((f) => f.id)).toEqual([
      "a",
    ]);
  });
});

describe("contentFingerprint", () => {
  it("answers the same for the same bytes", () => {
    expect(contentFingerprint("aGVsbG8=")).toBe(contentFingerprint("aGVsbG8="));
  });

  it("tells different bytes apart", () => {
    expect(contentFingerprint("aGVsbG8=")).not.toBe(
      contentFingerprint("aGVsbG9="),
    );
  });
});

describe("filesFromClipboard", () => {
  it("returns every file item when the files list is truncated", () => {
    const a = file("a.png", "image/png", "a");
    const b = file("b.png", "image/png", "b");
    expect(
      filesFromClipboard({
        files: [a],
        items: [item(a), item(b)],
      }),
    ).toEqual([a, b]);
  });
});

describe("pasted attachment names", () => {
  it("numbers pasted text and generic clipboard images", () => {
    const existing = [
      attachment({ id: "text", name: "pasted-text.txt" }),
      attachment({ id: "image", name: "image.png" }),
    ];
    expect(pastedTextFile("hello", existing).name).toBe("pasted-text-2.txt");
    const pasted = uniquePastedFiles(
      [file("image.png", "image/png"), file("", "image/png")],
      existing,
    );
    expect(pasted.map((entry) => entry.name)).toEqual([
      "image-2.png",
      "image-3.png",
    ]);
  });
});
