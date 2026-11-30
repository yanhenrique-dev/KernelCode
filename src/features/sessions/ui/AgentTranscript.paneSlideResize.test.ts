// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { paneSlideDefersResize } from "./transcriptViewport";

function slidingChild(pinned = true) {
  const tree = document.createElement("div");
  tree.dataset.paneSliding = "";
  const pane = document.createElement("div");
  if (pinned) pane.dataset.paneSlidePinned = "";
  const child = document.createElement("div");
  pane.append(child);
  tree.append(pane);
  return child;
}

afterEach(() => {
  localStorage.removeItem("kernelcode.paneSlideResize");
});

it("defers the scroller sync only for a pinned column inside a slide", () => {
  expect(paneSlideDefersResize(slidingChild())).toBe(true);
  expect(paneSlideDefersResize(slidingChild(false))).toBe(false);
  expect(paneSlideDefersResize(document.createElement("div"))).toBe(false);

  localStorage.setItem("kernelcode.paneSlideResize", "eager");
  expect(paneSlideDefersResize(slidingChild())).toBe(false);
});
