// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Attachment } from "../model/session";
import { AttachmentGallery } from "./AttachmentGallery";

function imageAt(index: number): Attachment {
  return {
    id: `image-${index}`,
    name: `captura-${index}.png`,
    mimeType: "image/png",
    kind: "image",
    size: 1024 * index,
    previewUrl: `blob:image-${index}`,
  };
}

const pdf: Attachment = {
  id: "pdf-1",
  name: "contrato.pdf",
  mimeType: "application/pdf",
  kind: "file",
  size: 240_000,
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

function render(attachments: Attachment[], onRemove = vi.fn()) {
  act(() =>
    root.render(
      createElement(AttachmentGallery, { attachments, onRemove }),
    ),
  );
}

function tiles() {
  return container.querySelectorAll('[data-attachment-variant="gallery"]');
}

function visibleTiles() {
  return container.querySelectorAll(
    '[data-attachment-variant="gallery"]:not(.hidden)',
  );
}

describe("AttachmentGallery", () => {
  it("shows every attachment when the strip holds four or fewer", () => {
    render([1, 2, 3, 4].map(imageAt));

    expect(visibleTiles().length).toBe(4);
    expect(container.querySelector("[data-attachment-more]")).toBeNull();
  });

  it("keeps three tiles and a +N slot when the fifth would overflow", () => {
    render([1, 2, 3, 4, 5].map(imageAt));

    expect(visibleTiles().length).toBe(3);
    // The clipped tiles stay mounted so a preview never reloads on expand.
    expect(tiles().length).toBe(5);
    const more = container.querySelector<HTMLButtonElement>(
      "[data-attachment-more]",
    )!;
    expect(more.textContent).toBe("+2");
    expect(more.getAttribute("aria-label")).toBe("Show 2 more attachments");
  });

  it("expands the hidden tiles in place when +N is clicked", () => {
    render([1, 2, 3, 4, 5, 6].map(imageAt));

    const more = container.querySelector<HTMLButtonElement>(
      "[data-attachment-more]",
    )!;
    act(() => more.click());

    expect(visibleTiles().length).toBe(6);
    expect(container.querySelector("[data-attachment-more]")).toBeNull();
  });

  it("keeps a non-image on the compact tile with its name visible", () => {
    render([pdf]);

    expect(tiles().length).toBe(0);
    expect(container.textContent).toContain("contrato.pdf");
    expect(container.textContent).toContain("234 KB");
  });

  it("removes the attachment the tile belongs to", () => {
    const onRemove = vi.fn();
    render([imageAt(1), imageAt(2)], onRemove);

    const button = container.querySelector<HTMLButtonElement>(
      '[aria-label="Remove captura-2.png"]',
    )!;
    act(() => button.click());

    expect(onRemove).toHaveBeenCalledWith("image-2");
  });
});
