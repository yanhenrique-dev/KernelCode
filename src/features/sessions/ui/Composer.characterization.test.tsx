// @vitest-environment happy-dom
import type { ComponentProps } from "react";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocale } from "../../../shared/lib/locale";
import { Composer } from "./Composer";

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(async (command: string) => {
    if (command === "write_attachment") return "/tmp/pasted-attachment.txt";
    return [];
  }),
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => path,
  invoke: invokeMock,
  isTauri: true,
}));

vi.mock("../../../platform/tauri/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: () => Promise.resolve(() => undefined),
  }),
  getCurrentWebviewWindow: () => ({}),
}));

type ComposerProps = ComponentProps<typeof Composer>;

let container: HTMLDivElement;
let dropRoot: HTMLDivElement;
let root: Root;
let props: ComposerProps;

async function render(overrides: Partial<ComposerProps> = {}) {
  props = { ...props, ...overrides };
  await act(async () => root.render(createElement(Composer, props)));
}

function textarea(): HTMLTextAreaElement {
  const el = container.querySelector<HTMLTextAreaElement>(".composer-field");
  expect(el).not.toBeNull();
  return el!;
}

function setValue(el: HTMLTextAreaElement, value: string) {
  const setValueDescriptor = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )!.set!;
  setValueDescriptor.call(el, value);
}

async function type(value: string) {
  await act(async () => {
    const el = textarea();
    setValue(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(
  target: EventTarget,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => target.dispatchEvent(event));
  return event;
}

function sendButton(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(".composer-send");
  expect(button).not.toBeNull();
  return button!;
}

function click(element: Element) {
  act(() => (element as HTMLElement).click());
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  saveLocale("en");
  container = document.createElement("div");
  dropRoot = document.createElement("div");
  dropRoot.setAttribute("data-session-drop", "");
  container.append(dropRoot);
  document.body.append(container);
  root = createRoot(dropRoot);
  props = {
    focused: false,
    harness: "opencode",
    model: "opencode:test",
    runtimeMode: "supervised",
    executionCwd: "",
    cwd: "~",
    hideTopBar: true,
    onFocus: vi.fn(),
    onCwdChange: vi.fn(),
    onModelChange: vi.fn(),
    onRuntimeModeChange: vi.fn(),
    onSubmit: vi.fn(() => true),
    onDraftChange: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Composer characterization", () => {
  it("submits on Enter and keeps Shift+Enter for a newline", async () => {
    await render();
    await type("build the thing");

    const event = press(textarea(), "Enter");
    expect(event.defaultPrevented).toBe(true);
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    const [text, attachments, options] = vi.mocked(props.onSubmit).mock.calls[0]!;
    expect(text).toBe("build the thing");
    expect(attachments).toEqual([]);
    expect(options).toMatchObject({ intent: "default" });
    expect(textarea().value).toBe("");

    await type("comment only");
    press(textarea(), "Enter", { shiftKey: true });
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    expect(textarea().value).toBe("comment only");
  });

  it("clears the draft and disables send when the reset token changes", async () => {
    const onDraftChange = vi.fn();
    await render({ initialDraft: "unsent draft", onDraftChange });
    expect(textarea().value).toBe("unsent draft");
    expect(sendButton().disabled).toBe(false);
    await type("/");
    expect(container.querySelector("[data-skill-picker]")).not.toBeNull();

    await render({ draftResetToken: 1 });
    expect(textarea().value).toBe("");
    expect(onDraftChange).toHaveBeenLastCalledWith("");
    expect(container.querySelector("[data-skill-picker]")).toBeNull();
    expect(sendButton().disabled).toBe(true);
  });

  it("consumes a quote request once and calls the consumed callback", async () => {
    const onQuoteRequestConsumed = vi.fn();
    const quoteRequest = { id: 7, text: "quoted lines" };
    await render({ quoteRequest, onQuoteRequestConsumed });

    expect(textarea().value).toBe("> quoted lines\n\n");
    expect(onQuoteRequestConsumed).toHaveBeenCalledWith(7);

    await render({ quoteRequest });
    expect(textarea().value).toBe("> quoted lines\n\n");
  });

  it("tracks slash and mention tokens as the overlays open", async () => {
    await render();
    await type("/");
    expect(container.querySelector("[data-skill-picker]")).not.toBeNull();
    expect(container.querySelector("[data-mention-picker]")).toBeNull();

    await type("@");
    expect(container.querySelector("[data-skill-picker]")).toBeNull();
    expect(container.querySelector("[data-mention-picker]")).not.toBeNull();

    await type("plain");
    expect(container.querySelector("[data-skill-picker]")).toBeNull();
    expect(container.querySelector("[data-mention-picker]")).toBeNull();
  });

  it("opens and closes the plus menu", async () => {
    await render();
    const add = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add files or choose a mode"]',
    )!;
    click(add);
    expect(document.querySelector("[data-composer-plus]")).not.toBeNull();
    click(add);
    expect(document.querySelector("[data-composer-plus]")).toBeNull();
  });

  it("focuses the field when the pane is focused", async () => {
    await render({ focused: true });
    expect(document.activeElement).toBe(textarea());
  });

  it("clears a typed mode command from its pill", async () => {
    await render();
    await type("/plan ");
    const pill = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Turn off Plan mode"]',
    );
    expect(pill).not.toBeNull();

    click(pill!);
    expect(textarea().value).toBe("");
    expect(document.activeElement).toBe(textarea());
  });

  it("turns pasted prose into an attachment chip", async () => {
    await render();
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        files: [],
        items: [],
        types: ["text/plain"],
        getData: (type: string) => (type === "text/plain" ? "hello paste" : ""),
      },
    });

    await act(async () => {
      textarea().dispatchEvent(event);
    });
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(
      container.querySelector("[data-composer-attachments]"),
    ).not.toBeNull();
    expect(invokeMock).toHaveBeenCalledWith(
      "write_attachment",
      expect.objectContaining({ name: "pasted-text.txt" }),
    );
  });

  it("accepts a dropped file and shows its attachment chip", async () => {
    await render();
    const file = new File(["dropped"], "dropped.txt", { type: "text/plain" });
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", {
      value: {
        files: [file],
        items: [],
        types: ["Files"],
        dropEffect: "none",
      },
    });

    await act(async () => {
      dropRoot.dispatchEvent(event);
    });
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(
      container.querySelector("[data-composer-attachments]"),
    ).not.toBeNull();
    expect(invokeMock).toHaveBeenCalledWith(
      "write_attachment",
      expect.objectContaining({ name: "dropped.txt" }),
    );
  });
});
