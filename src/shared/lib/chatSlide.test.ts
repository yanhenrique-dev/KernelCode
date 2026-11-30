// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { slideChatWidths } from "./chatSlide";

let animate: ReturnType<typeof vi.fn>;
let cancel: ReturnType<typeof vi.fn>;

function row(cap = "none", paneWidth = 1200) {
  const container = document.createElement("div");
  container.innerHTML = `
    <div data-chat-pane></div>
  `;
  const pane = container.querySelector<HTMLElement>("[data-chat-pane]")!;
  Object.defineProperty(pane, "clientWidth", { value: paneWidth });
  const column = document.createElement("div");
  column.dataset.transcriptColumn = "";
  column.style.maxWidth = cap;
  pane.append(column);
  const composer = document.createElement("div");
  composer.dataset.sessionComposer = "";
  composer.style.maxWidth = cap;
  pane.append(composer);
  document.body.append(container);
  return { container, column, composer };
}

beforeEach(() => {
  cancel = vi.fn();
  animate = vi.fn(() => ({ cancel }));
  HTMLElement.prototype.animate = animate as never;
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

it("walks the chat from the wide end to the narrow one while opening", () => {
  const { container } = row("896px", 700);

  slideChatWidths(container, {
    opening: true,
    panelWidth: 288,
    duration: 240,
    easing: "linear",
  });

  expect(animate).toHaveBeenCalledTimes(2);
  const [frames, timing] = animate.mock.calls[0];
  expect(frames).toEqual([{ width: "896px" }, { width: "700px" }]);
  expect(timing).toMatchObject({ duration: 240, easing: "linear" });
});

it("keeps an uncapped column on the pane width and widens it on close", () => {
  const { container } = row();

  slideChatWidths(container, {
    opening: false,
    panelWidth: 288,
    duration: 200,
    easing: "linear",
  });

  const [frames] = animate.mock.calls[0];
  expect(frames).toEqual([{ width: "1200px" }, { width: "1488px" }]);
});

it("leaves a column alone when the slide does not change its width", () => {
  const { container } = row("896px", 2400);

  slideChatWidths(container, {
    opening: true,
    panelWidth: 288,
    duration: 240,
    easing: "linear",
  });

  expect(animate).not.toHaveBeenCalled();
});

it("cancels the width animation and hands the column back", () => {
  const { container, column, composer } = row();

  const slide = slideChatWidths(container, {
    opening: true,
    panelWidth: 288,
    duration: 240,
    easing: "linear",
  });
  expect(column.style.width).toBe("1488px");

  slide.release();

  expect(cancel).toHaveBeenCalledTimes(2);
  expect(column.style.width).toBe("");
  expect(composer.style.width).toBe("");
});
