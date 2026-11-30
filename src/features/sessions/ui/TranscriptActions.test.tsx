// @vitest-environment happy-dom
import { save } from "@tauri-apps/plugin-dialog";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { copyMessage } from "../../../platform/tauri/clipboard";
import { savePngImage } from "../../../platform/tauri/fs";
import { t } from "../../../shared/lib/locale";
import {
  exportMessageAsPng,
  splitPngDataUrl,
} from "./messageImageExport";
import {
  CopyTurnButton,
  SaveImageButton,
  SaveNoteButton,
} from "./TranscriptActions";

vi.mock("../../../platform/tauri/clipboard", () => ({ copyMessage: vi.fn() }));
vi.mock("../../../platform/tauri/fs", () => ({ savePngImage: vi.fn() }));
vi.mock("./messageImageExport", () => ({
  exportMessageAsPng: vi.fn(),
  splitPngDataUrl: vi.fn((dataUrl: string) =>
    dataUrl.replace(/^data:image\/png;base64,/, ""),
  ),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("../../settings/model/sounds", () => ({ playCue: vi.fn() }));

const copy = vi.mocked(copyMessage);
const saveDialog = vi.mocked(save);
const savePng = vi.mocked(savePngImage);
const exportPng = vi.mocked(exportMessageAsPng);

// The catalog, not a hand-copied English string, is the expected label.
const copyLabel = t("en", "transcript.copy_response");
const copiedLabel = t("en", "transcript.copied");
const saveImageLabel = t("en", "transcript.save_image");
const savingImageLabel = t("en", "transcript.save_image.saving");
const imageSavedLabel = t("en", "transcript.image_saved");
const saveNoteLabel = t("en", "transcript.save_note");
const savedNoteLabel = t("en", "transcript.saved_note");
const copyFailed = t("en", "transcript.copy_failed");
const saveNoteFailed = t("en", "transcript.save_note_failed");

let container: HTMLDivElement;
let root: Root;
let turn: HTMLDivElement | null = null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  // resetAllMocks clears the factory's implementation too; restore the one
  // helper every image-save test relies on.
  vi.mocked(splitPngDataUrl).mockImplementation((dataUrl: string) =>
    dataUrl.replace(/^data:image\/png;base64,/, ""),
  );
  localStorage.clear();
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  turn?.remove();
  turn = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function button(): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>("button")!;
}

it("confirms a copy, resets when the text changes, and clears after two seconds", async () => {
  copy.mockResolvedValue(undefined);
  act(() =>
    root.render(<CopyTurnButton text="hello" label="Copy message" />),
  );

  expect(button().getAttribute("aria-label")).toBe("Copy message");
  await act(async () => button().click());

  expect(copy).toHaveBeenCalledWith("hello", undefined);
  expect(button().getAttribute("aria-label")).toBe(copiedLabel);
  expect(button().title).toBe(copiedLabel);

  act(() =>
    root.render(<CopyTurnButton text="changed" label="Copy message" />),
  );
  expect(button().getAttribute("aria-label")).toBe("Copy message");

  await act(async () => button().click());
  expect(button().getAttribute("aria-label")).toBe(copiedLabel);

  act(() => vi.advanceTimersByTime(2000));
  expect(button().getAttribute("aria-label")).toBe("Copy message");
  expect(button().title).toBe("Copy message");
});

it("shows the copy error until the copied text changes", async () => {
  copy.mockRejectedValue(new Error("Clipboard unavailable"));
  act(() => root.render(<CopyTurnButton text="hello" />));

  await act(async () => button().click());

  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    `${copyFailed} Clipboard unavailable`,
  );
  expect(button().getAttribute("aria-label")).toBe(copyLabel);

  act(() => root.render(<CopyTurnButton text="changed" />));

  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(button().getAttribute("aria-label")).toBe(copyLabel);
});

it("shows the pending label while saving an image, then the saved label", async () => {
  turn = document.createElement("div");
  turn.setAttribute("data-transcript-turn", "turn-1");
  document.body.append(turn);

  let resolveExport!: (
    value: Awaited<ReturnType<typeof exportMessageAsPng>>,
  ) => void;
  exportPng.mockReturnValue(
    new Promise((resolve) => {
      resolveExport = resolve;
    }),
  );
  saveDialog.mockResolvedValue("/tmp/message.png");
  savePng.mockResolvedValue(undefined);
  const cleanup = vi.fn();

  act(() => root.render(<SaveImageButton turnId="turn-1" />));
  expect(button().getAttribute("aria-label")).toBe(saveImageLabel);

  await act(async () => button().click());
  expect(button().disabled).toBe(true);
  expect(button().getAttribute("aria-label")).toBe(savingImageLabel);
  expect(button().title).toBe(saveImageLabel);

  await act(async () => {
    resolveExport({
      dataUrl: "data:image/png;base64,abc",
      background: "#000",
      cleanup,
    });
  });

  expect(button().disabled).toBe(false);
  expect(button().getAttribute("aria-label")).toBe(imageSavedLabel);
  expect(button().title).toBe(imageSavedLabel);
  expect(savePng).toHaveBeenCalledWith("/tmp/message.png", "abc");
  expect(cleanup).toHaveBeenCalledOnce();

  act(() => vi.advanceTimersByTime(2000));
  expect(button().getAttribute("aria-label")).toBe(saveImageLabel);
});

it("confirms a saved note and recovers from a failure", async () => {
  const onSave = vi
    .fn<(text: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error("Disk full"))
    .mockResolvedValueOnce(undefined);

  act(() => root.render(<SaveNoteButton text="note" onSave={onSave} />));

  await act(async () => button().click());
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    `${saveNoteFailed} Disk full`,
  );
  expect(button().getAttribute("aria-label")).toBe(saveNoteLabel);

  await act(async () => button().click());
  expect(onSave).toHaveBeenLastCalledWith("note");
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(button().getAttribute("aria-label")).toBe(savedNoteLabel);

  act(() => vi.advanceTimersByTime(2000));
  expect(button().getAttribute("aria-label")).toBe(saveNoteLabel);
});
