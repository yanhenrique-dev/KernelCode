// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { t } from "../../../shared/lib/locale";
import { TranscriptLead } from "./TranscriptLead";

let root: Root;
let container: HTMLDivElement;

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
});

function render(props: Partial<Parameters<typeof TranscriptLead>[0]> = {}) {
  act(() =>
    root.render(
      createElement(TranscriptLead, {
        loadEarlierOnScroll: false,
        loadingEarlier: false,
        loadEarlierError: false,
        showEarlier: false,
        onLoadEarlier: () => {},
        ...props,
      }),
    ),
  );
  return container;
}

describe("TranscriptLead", () => {
  it("offers a way back to the live end", () => {
    const onBack = vi.fn();
    const element = render({ onBackToLatest: onBack });
    act(() => {
      element.querySelector("button")!.click();
    });
    expect(onBack).toHaveBeenCalled();
  });

  it("loads earlier turns and prevents duplicate clicks while loading", () => {
    const load = vi.fn();
    const element = render({
      showEarlier: true,
      loadingEarlier: true,
      onLoadEarlier: load,
    });
    const button = element.querySelector("button")!;
    expect(button.disabled).toBe(true);
    act(() => button.click());
    expect(load).not.toHaveBeenCalled();
  });

  it("shows the retry hint when the last load failed", () => {
    const element = render({
      showEarlier: true,
      loadEarlierError: true,
    });
    expect(element.textContent).toContain(
      t("en", "transcript.load_earlier.retry_hint"),
    );
  });
});
