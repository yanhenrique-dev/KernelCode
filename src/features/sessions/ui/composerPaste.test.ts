import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClipboardEvent } from "react";
import type { Attachment } from "../model/session";

const attachments = vi.hoisted(() => ({ fromFiles: vi.fn() }));

vi.mock("../model/attachments", async (original) => ({
  ...(await original<typeof import("../model/attachments")>()),
  attachmentsFromFiles: attachments.fromFiles,
}));

import { createComposerPaste } from "./composerPaste";

function clipboard(text: string): ClipboardEvent<HTMLTextAreaElement> {
  return {
    clipboardData: {
      getData: (type: string) => (type === "text/plain" ? text : ""),
      files: [],
      items: [],
    },
    preventDefault: vi.fn(),
    currentTarget: null,
  } as unknown as ClipboardEvent<HTMLTextAreaElement>;
}

function harness(existing: Attachment[] = []) {
  const addAttachments = vi.fn();
  const paste = createComposerPaste({
    attachmentsSupported: true,
    setPasteError: vi.fn(),
    pasteGenerationRef: { current: 0 },
    rememberAttachmentRead: (work) => void work,
    addAttachments,
    attachmentsRef: { current: existing },
  });
  return { paste, addAttachments };
}

describe("composer paste", () => {
  beforeEach(() => {
    attachments.fromFiles.mockReset();
  });

  it("turns pasted prose into a named .txt attachment", async () => {
    attachments.fromFiles.mockImplementation(async (files: File[]) => [
      { id: "pasted", name: files[0]!.name, kind: "file", size: files[0]!.size },
    ]);
    const { paste, addAttachments } = harness();
    const event = clipboard("hello from the clipboard");

    paste(event);

    expect(event.preventDefault).toHaveBeenCalled();
    await vi.waitFor(() => expect(addAttachments).toHaveBeenCalled());
    const files = attachments.fromFiles.mock.calls[0]![0] as File[];
    expect(files[0]!.name).toBe("pasted-text.txt");
    await expect(files[0]!.text()).resolves.toBe("hello from the clipboard");
    expect(addAttachments).toHaveBeenCalledWith([
      expect.objectContaining({ name: "pasted-text.txt" }),
    ]);
  });

  it("numbers a second pasted text after the existing chip", async () => {
    attachments.fromFiles.mockImplementation(async (files: File[]) => [
      { id: "pasted", name: files[0]!.name, kind: "file", size: files[0]!.size },
    ]);
    const { paste } = harness([
      { id: "old", name: "pasted-text.txt", kind: "file", mimeType: "text/plain", size: 1 },
    ]);

    paste(clipboard("again"));

    await vi.waitFor(() => expect(attachments.fromFiles).toHaveBeenCalled());
    const files = attachments.fromFiles.mock.calls[0]![0] as File[];
    expect(files[0]!.name).toBe("pasted-text-2.txt");
  });
});
