// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../data/linkPreview", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/linkPreview")>();
  return {
    ...actual,
    parseUserMessageLink: vi.fn(actual.parseUserMessageLink),
    // The preview's metadata fetch is irrelevant here; a pending promise keeps
    // its async state update from landing outside `act`.
    fetchLinkPreviewMetadata: vi.fn(() => new Promise<never>(() => undefined)),
  };
});

import { parseUserMessageLink } from "../data/linkPreview";
import type { Block } from "../model/session";
import { UserMessageBlock } from "./UserMessageBlock";

const parse = vi.mocked(parseUserMessageLink);
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const block: Block = {
  id: "u1",
  role: "user",
  text: "Please review the diff.",
};

function render(text: string, visible = true) {
  act(() =>
    root.render(
      createElement(UserMessageBlock, {
        block: { ...block, text },
        layout: "full",
        visible,
        stickyIndex: 0,
      }),
    ),
  );
}

it("parses the message link only when its text changes", () => {
  render(block.text);
  expect(parse).toHaveBeenCalledTimes(1);

  // Layout, hover and delivery updates re-render the block; the parse must not
  // run again while the text is unchanged.
  render(block.text, false);
  expect(parse).toHaveBeenCalledTimes(1);

  render("Please review the tests.");
  expect(parse).toHaveBeenCalledTimes(2);
});

it("renders a long unmatched closing run without dropping the link", () => {
  const text = `https://example.com/x${")".repeat(50_000)}`;
  render(text);

  const link = host.querySelector<HTMLAnchorElement>(
    "[data-user-link-preview]",
  );
  expect(link?.getAttribute("href")).toBe("https://example.com/x");
  expect(host.textContent?.endsWith(")".repeat(50_000))).toBe(true);
});
