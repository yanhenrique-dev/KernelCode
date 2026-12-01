// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../../shared/lib/locale";
import * as fs from "../../../platform/tauri/fs";
import * as clipboard from "../../../platform/tauri/clipboard";
import { BinaryFileView } from "./BinaryFileView";

const watch = vi.hoisted(() => ({ watchFile: vi.fn() }));

vi.mock("../../../platform/tauri/fs", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../platform/tauri/fs")>();
  return {
    ...actual,
    readBinaryFile: vi.fn(),
    openPathWithDefaultApp: vi.fn(async () => {}),
    revealPath: vi.fn(async () => {}),
    statFiles: vi.fn(async () => []),
  };
});
vi.mock("../../../platform/tauri/clipboard", () => ({
  copyText: vi.fn(async () => {}),
}));
vi.mock("../model/fileWatch", () => ({ watchFile: watch.watchFile }));

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02,
]);
const UNKNOWN = new Uint8Array([0x01, 0x02, 0x03]);
const URL_OBJECT = "blob:binary-preview";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  vi.mocked(fs.readBinaryFile).mockReset().mockResolvedValue(PNG);
  vi.mocked(fs.openPathWithDefaultApp).mockClear();
  vi.mocked(fs.revealPath).mockClear();
  vi.mocked(clipboard.copyText).mockClear();
  watch.watchFile.mockReset().mockReturnValue(() => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue(URL_OBJECT);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function render(path = "/repo/logo.png", visible = true) {
  await act(async () => {
    root.render(createElement(BinaryFileView, { path, cwd: "/repo", visible }));
  });
}

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (candidate) =>
      candidate.getAttribute("aria-label") === label ||
      candidate.getAttribute("title") === label ||
      candidate.textContent?.trim() === label,
  );
  if (!found) throw new Error(`button not found: ${label}`);
  return found;
}

function imageSize(width: number, height: number) {
  const image = container.querySelector("img")!;
  Object.defineProperty(image, "naturalWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(image, "naturalHeight", {
    configurable: true,
    value: height,
  });
  act(() => image.dispatchEvent(new Event("load")));
  return image;
}

describe("BinaryFileView loading states", () => {
  it("names the file while its bytes are being read", async () => {
    vi.mocked(fs.readBinaryFile).mockReturnValue(new Promise(() => {}));
    await render("/repo/logo.png");

    expect(container.textContent).toContain(
      t("en", "preview.image.opening", { name: "logo.png" }),
    );
  });

  it("delegates data that is neither image nor video to the unavailable card", async () => {
    vi.mocked(fs.readBinaryFile).mockResolvedValue(UNKNOWN);
    await render("/repo/archive.bin");

    expect(container.textContent).toContain(
      t("en", "preview.unsupported.detail"),
    );
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("offers retry, reveal and copy when the read fails", async () => {
    vi.mocked(fs.readBinaryFile)
      .mockRejectedValueOnce(new Error("permission denied"))
      .mockResolvedValue(PNG);
    await render("/repo/logo.png");

    expect(container.textContent).toContain(
      t("en", "preview.image.unopenable", { name: "logo.png" }),
    );
    expect(container.textContent).toContain("permission denied");
    expect(container.textContent).toContain("logo.png");
    expect(container.textContent).not.toContain(
      t("en", "preview.card.open_external"),
    );

    act(() => button(t("en", "preview.card.reveal")).click());
    expect(fs.revealPath).toHaveBeenCalledWith("/repo/logo.png");
    act(() => button(t("en", "menu.file.copy_path")).click());
    expect(clipboard.copyText).toHaveBeenCalledWith("/repo/logo.png");

    await act(async () => button(t("en", "queue.retry")).click());
    expect(fs.readBinaryFile).toHaveBeenCalledTimes(2);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(URL_OBJECT);
  });

  it("hides the external open action for a remote video failure", async () => {
    vi.mocked(fs.readBinaryFile).mockRejectedValue(new Error("gone"));
    await render("remote://env/home/clip.mp4");

    expect(container.textContent).toContain(
      t("en", "preview.image.unopenable", { name: "clip.mp4" }),
    );
    expect(container.textContent).not.toContain(
      t("en", "preview.card.open_external"),
    );
    expect(container.textContent).toContain(t("en", "preview.card.reveal"));
  });
});

describe("BinaryFileView images", () => {
  it("sniffs bytes into a blob and reports dimensions, size and type", async () => {
    await render("/repo/logo.png");

    const image = imageSize(320, 240);
    expect(image.getAttribute("src")).toBe(URL_OBJECT);
    expect(image.getAttribute("alt")).toBe("logo.png");
    expect(container.textContent).toContain("320 × 240");
    expect(container.textContent).toContain("10 B");
    expect(container.textContent).toContain("png");
  });

  it("zooms from fit to a percentage and returns to fit", async () => {
    await render("/repo/logo.png");
    const image = imageSize(320, 240);
    vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 240,
      left: 0,
      top: 0,
      right: 320,
      bottom: 240,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 320,
      height: 240,
      left: 0,
      top: 0,
      right: 320,
      bottom: 240,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    expect(
      button(t("en", "menu.image.zoom_in")).getAttribute("aria-label"),
    ).toBe(t("en", "menu.image.zoom_in"));
    act(() => button(t("en", "menu.image.zoom_in")).click());
    expect(container.textContent).toContain("150%");

    act(() => button(t("en", "menu.image.fit_window")).click());
    expect(container.textContent).toContain(t("en", "menu.image.fit"));
  });

  it("revokes the blob URL when the view unmounts", async () => {
    await render("/repo/logo.png");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(URL_OBJECT);
    root = createRoot(container);
  });

  it("reloads shortly after the watcher reports a change", async () => {
    await render("/repo/logo.png");
    expect(fs.readBinaryFile).toHaveBeenCalledTimes(1);
    const onChange = watch.watchFile.mock.calls[0][1] as () => void;

    vi.useFakeTimers();
    act(() => onChange());
    await act(async () => {
      vi.advanceTimersByTime(50);
      await Promise.resolve();
    });

    expect(fs.readBinaryFile).toHaveBeenCalledTimes(2);
  });
});

describe("BinaryFileView videos", () => {
  it("routes an explicit video extension to the player and shows metadata", async () => {
    vi.mocked(fs.readBinaryFile).mockResolvedValue(UNKNOWN);
    await render("/repo/clip.mp4");

    const video = container.querySelector("video")!;
    expect(video.getAttribute("src")).toBe(URL_OBJECT);
    expect(video.getAttribute("aria-label")).toBe(
      t("en", "preview.video.label", { name: "clip.mp4" }),
    );
    expect(video.controls).toBe(true);
    expect(container.textContent).toContain("—");

    Object.defineProperty(video, "videoWidth", { value: 1920 });
    Object.defineProperty(video, "videoHeight", { value: 1080 });
    Object.defineProperty(video, "duration", { value: 65 });
    act(() => video.dispatchEvent(new Event("loadedmetadata")));

    expect(container.textContent).toContain("1920 × 1080");
    expect(container.textContent).toContain("1:05");
    expect(container.textContent).toContain("3 B");
    expect(container.textContent).toContain("mp4");
  });

  it("pauses a visible video when the pane becomes hidden", async () => {
    vi.mocked(fs.readBinaryFile).mockResolvedValue(UNKNOWN);
    const pause = vi
      .spyOn(HTMLMediaElement.prototype, "pause")
      .mockImplementation(() => {});
    await render("/repo/clip.mp4");
    expect(pause).not.toHaveBeenCalled();

    await render("/repo/clip.mp4", false);
    expect(pause).toHaveBeenCalled();
  });

  it("turns a decoder failure into the media card with external open", async () => {
    vi.mocked(fs.readBinaryFile).mockResolvedValue(UNKNOWN);
    await render("/repo/clip.mp4");

    act(() =>
      container.querySelector("video")!.dispatchEvent(new Event("error")),
    );

    expect(container.textContent).toContain(
      t("en", "preview.video.unplayable", { name: "clip.mp4" }),
    );
    expect(container.textContent).toContain(
      t("en", "preview.video.unsupported"),
    );
    act(() => button(t("en", "preview.card.open_external")).click());
    expect(fs.openPathWithDefaultApp).toHaveBeenCalledWith("/repo/clip.mp4");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
