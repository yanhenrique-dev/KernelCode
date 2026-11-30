// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Attachment } from "../model/session";
import { AttachmentTile } from "./AttachmentTile";

const image: Attachment = {
  id: "image-1",
  name: "diagram.png",
  mimeType: "image/png",
  kind: "image",
  size: 2048,
  previewUrl: "blob:image-preview",
};

const pdf: Attachment = {
  id: "pdf-1",
  name: "relatorio-q3.pdf",
  mimeType: "application/pdf",
  kind: "file",
  size: 1_800_000,
};

const code: Attachment = {
  id: "code-1",
  name: "src/app.rs",
  mimeType: "text/plain",
  kind: "file",
  size: 42,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function render(
  attachment: Attachment,
  onRemove?: () => void,
  variant?: "compact" | "gallery",
) {
  act(() =>
    root.render(
      createElement(AttachmentTile, { attachment, onRemove, variant }),
    ),
  );
}

describe("AttachmentTile", () => {
  it("shows the name, the size and the type", () => {
    render(pdf);

    expect(container.textContent).toContain("relatorio-q3.pdf");
    expect(container.textContent).toContain("1.7 MB");
    expect(container.textContent).toContain("PDF");
  });

  it("marks a source file as code instead of a generic file", () => {
    render(code);

    expect(container.textContent).toContain("</>");
    expect(container.textContent).toContain("42 B");
    expect(container.textContent).toContain("RS");
  });

  it("removes the attachment without opening a preview", () => {
    const onRemove = vi.fn();
    render(pdf, onRemove);

    const button = container.querySelector<HTMLButtonElement>(
      '[aria-label="Remove relatorio-q3.pdf"]',
    )!;
    act(() => button.click());

    expect(onRemove).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("previews an image thumbnail full screen", () => {
    render(image);

    const trigger = container.querySelector<HTMLButtonElement>(
      '[aria-label="Open diagram.png full screen"]',
    )!;
    act(() => trigger.click());

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog?.querySelector("img")?.getAttribute("src")).toBe(
      image.previewUrl,
    );
  });

  it("crops the thumbnail to a square, leaving the full frame to the lightbox", () => {
    render(image);

    const img = container.querySelector("img")!;
    expect(img.className).toContain("object-cover");
  });

  it("pulses a repeat against the tile it duplicates", () => {
    act(() =>
      root.render(
        createElement(AttachmentTile, {
          attachment: image,
          flagged: true,
          flagToken: 1,
        }),
      ),
    );
    expect(container.querySelector("[data-attachment-flagged]")).not.toBeNull();
  });

  it("shows no pulse while the attachment is clean", () => {
    render(image);

    expect(container.querySelector("[data-attachment-flagged]")).toBeNull();
  });

  it("renders the gallery variant at the screenshot size", () => {
    render(image, undefined, "gallery");

    const tile = container.querySelector('[data-attachment-variant="gallery"]');
    expect(tile?.className).toContain("w-[84px]");
    expect(tile?.className).toContain("h-[60px]");
    expect(tile?.getAttribute("title")).toBe("diagram.png · 2.0 KB");
    expect(container.textContent).toContain("diagram.png");
  });

  it("keeps the type badge in a gallery tile for a non-image", () => {
    render(pdf, undefined, "gallery");

    expect(container.textContent).toContain("PDF");
    expect(container.querySelector("img")).toBeNull();
  });
});
