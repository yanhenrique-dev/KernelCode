// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const toPng = vi.hoisted(() => vi.fn());

vi.mock("html-to-image", () => ({
  toPng,
}));

import {
  cloneMessageExportSource,
  exportMessageAsPng,
  MESSAGE_IMAGE_EXPORT_PIXEL_RATIO,
  prepareMessageExport,
  resolveExportBackground,
  splitPngDataUrl,
} from "./messageImageExport";

beforeEach(() => {
  document.body.innerHTML = "";
  vi.mocked(toPng).mockReset();
});

function sourceElement(): HTMLElement {
  const source = document.createElement("div");
  source.innerHTML = [
    "<p>Rendered answer</p>",
    '<div data-message-image-export-exclude="true">secret</div>',
    '<div data-turn-actions><button>Copy</button></div>',
    '<div class="transcript-turn" style="content-visibility: auto; contain-intrinsic-size: auto 240px;">',
    '<div class="markdown-code-shell" dir="ltr">',
    '<span class="markdown-code-path">src/docs/guide.md</span>',
    '<div data-streamdown="code-block" style="content-visibility: auto; contain-intrinsic-size: auto 200px;">',
    '<div data-streamdown="code-block-body"><pre><code>## Section 7</code></pre></div>',
    "</div></div></div>",
  ].join("");
  document.body.appendChild(source);
  return source;
}

describe("cloneMessageExportSource", () => {
  it("removes excluded nodes and hides action rows", () => {
    const clone = cloneMessageExportSource(sourceElement());
    expect(clone.textContent).toContain("Rendered answer");
    expect(clone.textContent).not.toContain("secret");
    const actions = clone.querySelector(
      "[data-turn-actions]",
    ) as HTMLElement;
    expect(actions.style.display).toBe("none");
  });

  it("removes the user message action row from the capture", () => {
    const source = sourceElement();
    const row = document.createElement("div");
    row.className = "user-message-actions";
    source.appendChild(row);
    const clone = cloneMessageExportSource(source);
    const hidden = clone.querySelector(".user-message-actions") as HTMLElement;
    expect(hidden.style.display).toBe("none");
  });

  it("forces skipped subtrees visible so the rasterizer keeps code bodies", () => {
    const clone = cloneMessageExportSource(sourceElement());
    const scoped = [clone, ...Array.from(clone.querySelectorAll("*"))];
    const skipped = scoped.filter(
      (element) =>
        element instanceof HTMLElement &&
        (element.style.contentVisibility === "auto" ||
          element.classList.contains("transcript-turn")),
    );
    expect(skipped.length).toBeGreaterThan(0);
    for (const element of scoped) {
      if (element instanceof HTMLElement) {
        expect(element.style.contentVisibility).toBe("visible");
      }
    }
    expect(clone.textContent).toContain("## Section 7");
  });
});

describe("resolveExportBackground", () => {
  it("prefers the fork theme token", () => {
    document.documentElement.style.setProperty(
      "--color-background-base",
      "rgb(1, 2, 3)",
    );
    expect(resolveExportBackground(sourceElement())).toBe("rgb(1, 2, 3)");
  });

  it("falls back to the nearest ancestor that has a fill", () => {
    document.documentElement.innerHTML = "";
    const outer = document.createElement("div");
    outer.style.backgroundColor = "rgb(9, 9, 9)";
    const source = document.createElement("div");
    outer.appendChild(source);
    document.body.appendChild(outer);
    expect(resolveExportBackground(source)).toBe("rgb(9, 9, 9)");
  });
});

describe("prepareMessageExport", () => {
  it("wraps the clone with padding and the themed background", () => {
    document.documentElement.style.setProperty(
      "--color-background-base",
      "rgb(1, 2, 3)",
    );
    const { wrapper, background, cleanup } = prepareMessageExport(
      sourceElement(),
    );
    try {
      expect(background).toBe("rgb(1, 2, 3)");
      expect(wrapper.getAttribute("data-message-image-export")).toBe("true");
      expect(wrapper.style.padding).toBe("24px");
      expect(document.body.contains(wrapper)).toBe(true);
    } finally {
      cleanup();
    }
    expect(document.body.contains(wrapper)).toBe(false);
  });
});

describe("exportMessageAsPng", () => {
  it("renders at pixelRatio 2 and cleans up on failure", async () => {
    vi.mocked(toPng).mockResolvedValue("data:image/png;base64,AAA");
    const { dataUrl, cleanup } = await exportMessageAsPng(sourceElement());
    try {
      expect(dataUrl).toBe("data:image/png;base64,AAA");
      expect(vi.mocked(toPng)).toHaveBeenCalledOnce();
      const [, options] = vi.mocked(toPng).mock.calls[0] as [
        unknown,
        { pixelRatio: number; quality: number },
      ];
      expect(options.pixelRatio).toBe(MESSAGE_IMAGE_EXPORT_PIXEL_RATIO);
      expect(options.quality).toBe(1);
    } finally {
      cleanup();
    }
  });

  it("removes the wrapper when rendering throws", async () => {
    vi.mocked(toPng).mockRejectedValue(new Error("canvas too large"));
    await expect(exportMessageAsPng(sourceElement())).rejects.toThrow(
      "canvas too large",
    );
    expect(
      document.body.querySelector("[data-message-image-export]"),
    ).toBeNull();
  });
});

describe("splitPngDataUrl", () => {
  it("strips the data-url prefix for the Rust command", () => {
    expect(splitPngDataUrl("data:image/png;base64,AAA")).toBe("AAA");
    expect(splitPngDataUrl("AAA")).toBe("AAA");
  });
});
