import { afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { uploadRemoteAttachments } from "./remoteAttachments";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => vi.mocked(invoke).mockReset());

const sampleFile = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "sample.txt",
  mimeType: "text/plain",
  kind: "file" as const,
  size: 6,
  path: "/laptop/sample.txt",
};

it("uploads local bytes before returning host attachment references", async () => {
  const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
  vi.mocked(invoke).mockImplementation(async (command, input) => {
    if (command === "read_file_base64")
      return Buffer.from("sample").toString("base64");
    if (command === "remote_request") {
      const { method, params } = input as {
        method: string;
        params: Record<string, unknown>;
      };
      calls.push({ method, params });
      return { offset: 6 };
    }
    throw new Error(`Unexpected invoke ${command}`);
  });
  const refs = await uploadRemoteAttachments("machine", [sampleFile]);
  expect(refs).toEqual([
    {
      id: sampleFile.id,
      name: sampleFile.name,
      mimeType: sampleFile.mimeType,
      kind: sampleFile.kind,
      size: 6,
    },
  ]);
  expect(calls).toEqual([
    {
      method: "attachments.upload",
      params: {
        id: sampleFile.id,
        offset: 0,
        size: 6,
        data: Buffer.from("sample").toString("base64"),
      },
    },
  ]);
});

it("rejects more than 20 attachments before touching any file", async () => {
  vi.mocked(invoke).mockImplementation(() => {
    throw new Error("Unexpected invoke");
  });
  await expect(
    uploadRemoteAttachments(
      "machine",
      Array.from({ length: 21 }, () => sampleFile),
    ),
  ).rejects.toThrow("Too many attachments");
  expect(invoke).not.toHaveBeenCalled();
});

it("rejects a file over the 20 MB limit before reading it", async () => {
  vi.mocked(invoke).mockImplementation(() => {
    throw new Error("Unexpected invoke");
  });
  await expect(
    uploadRemoteAttachments("machine", [
      { ...sampleFile, size: 20 * 1024 * 1024 + 1 },
    ]),
  ).rejects.toThrow("is too large to send to a remote machine");
  expect(invoke).not.toHaveBeenCalled();
});

it("advances the upload offset across chunks up to the declared size", async () => {
  const bytes = Buffer.alloc(512 * 1024, 7);
  const data = bytes.toString("base64");
  const offsets: number[] = [];
  vi.mocked(invoke).mockImplementation(async (command, input) => {
    if (command !== "remote_request")
      throw new Error(`Unexpected invoke ${command}`);
    const { params } = input as {
      params: { offset: number; data: string };
    };
    offsets.push(params.offset);
    return {
      offset: params.offset + Buffer.from(params.data, "base64").length,
    };
  });
  const file = {
    id: sampleFile.id,
    name: "large.bin",
    mimeType: "application/octet-stream",
    kind: "file" as const,
    size: bytes.length,
    data,
  };
  const refs = await uploadRemoteAttachments("machine", [file]);
  expect(offsets).toEqual([0, 3 * Math.floor((512 * 1024) / 3)]);
  expect(refs).toEqual([
    {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      kind: file.kind,
      size: file.size,
    },
  ]);
});
