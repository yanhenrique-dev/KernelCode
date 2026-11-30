import { describe, expect, it } from "vitest";
import type { Attachment } from "../../../features/sessions/model/session";
import {
  ATTACHMENT_ONLY_PROMPT,
  attachmentPathText,
  promptText,
} from "../../../features/sessions/model/attachments";
import { toOpenCodePromptParts } from "../providers/opencode/opencodeProtocol";

const document: Attachment = {
  id: "document",
  name: "report.pdf",
  mimeType: "application/pdf",
  kind: "file",
  size: 100,
  path: "/tmp/report.pdf",
};

const image: Attachment = {
  id: "image",
  name: "screenshot.png",
  mimeType: "image/png",
  kind: "image",
  size: 3,
  data: "YWJj",
  path: "/tmp/screenshot.png",
};

const folder: Attachment = {
  id: "folder",
  name: "reports",
  mimeType: "inode/directory",
  kind: "file",
  size: 4096,
  path: "/tmp/reports",
};

describe("file attachment delivery", () => {
  it("stands in for a turn that arrived with files but no words", () => {
    expect(promptText("", [document])).toBe(ATTACHMENT_ONLY_PROMPT);
    expect(promptText("  ", [document])).toBe(ATTACHMENT_ONLY_PROMPT);
    expect(promptText("Review", [document])).toBe("Review");
    // No attachment means no stand-in, so a bare turn stays bare.
    expect(promptText("")).toBe("");
    expect(promptText("   ")).toBe("");
  });

  it("sends a folder as its path, never as a file part", () => {
    const expected =
      'Attached folder (list or read the files inside from this path): "/tmp/reports"';
    expect(attachmentPathText(folder)).toBe(expected);
    // OpenCode joins the prompt and the path into one text part.
    expect(toOpenCodePromptParts("look", [folder])).toEqual([
      { type: "text", text: `look\n\n${expected}` },
    ]);
  });

  it("keeps OpenCode's native file parts for supported text and images", () => {
    const text = {
      ...document,
      name: "notes.md",
      mimeType: "text/markdown",
      path: "/tmp/notes.md",
    };
    expect(
      toOpenCodePromptParts("", [text, { ...image, path: undefined }]),
    ).toEqual([
      { type: "text", text: ATTACHMENT_ONLY_PROMPT },
      {
        type: "file",
        mime: "text/markdown",
        filename: "notes.md",
        url: "file:///tmp/notes.md",
      },
      {
        type: "file",
        mime: "image/png",
        filename: "screenshot.png",
        url: "data:image/png;base64,YWJj",
      },
    ]);
  });

  it("gives OpenCode unsupported files as local paths", () => {
    const plist = {
      ...document,
      name: "Info.plist",
      mimeType: "application/octet-stream",
      path: "/tmp/Info.plist",
    };
    expect(toOpenCodePromptParts("Inspect these", [plist, document])).toEqual([
      {
        type: "text",
        text: [
          "Inspect these",
          'Attached file (read from disk): "/tmp/Info.plist"',
          'Attached file (read from disk): "/tmp/report.pdf"',
        ].join("\n\n"),
      },
    ]);
  });

  it("delivers documents as paths the CLI can read from disk", () => {
    expect(attachmentPathText(document)).toBe(
      'Attached file (read from disk): "/tmp/report.pdf"',
    );
    expect(toOpenCodePromptParts("", [document])).toEqual([
      {
        type: "text",
        text: `${ATTACHMENT_ONLY_PROMPT}\n\nAttached file (read from disk): "/tmp/report.pdf"`,
      },
    ]);
  });

  it.each([
    '/tmp/Quarterly "report" #1.pdf',
    "C:\\Users\\User Name\\report.pdf",
    "/tmp/東京\nreport.pdf",
  ])("quotes the exact path including special characters: %s", (path) => {
    const text = attachmentPathText({ ...document, path });
    expect(JSON.parse(text.slice(text.indexOf(": ") + 2))).toBe(path);
  });

  it("reports a missing source instead of silently dropping an attachment", () => {
    const files = [{ ...document, path: undefined }];
    expect(() =>
      toOpenCodePromptParts("Review", files),
    ).toThrow(/report\.pdf.*no local file path/);

  });
});
