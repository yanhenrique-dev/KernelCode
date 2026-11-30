// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../model/session";
import type { PendingApprovalNotice } from "../../notifications/model/approvalToast";
import { setTopChromeInset } from "../../../shared/lib/topChromeInset";
import { ApprovalToasts } from "./ApprovalToasts";

let root: Root;
let container: HTMLDivElement;

const session: Session = {
  id: "session-1",
  harness: "opencode",
  model: "opencode:glm-5",
  modelSettings: {},
  runtimeMode: "full-access",
  title: "Review request",
  cwd: "/tmp/kernelcode-e2e",
  blocks: [],
};

const notice: PendingApprovalNotice & { session: Session } = {
  sessionId: session.id,
  requestId: 1,
  label: "Run the command",
  kind: "approval",
  session,
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  setTopChromeInset(0);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setTopChromeInset(0);
  vi.unstubAllGlobals();
});

describe("ApprovalToasts", () => {
  it("starts below the measured fullscreen chrome", () => {
    setTopChromeInset(40);
    act(() =>
      root.render(
        <ApprovalToasts
          notices={[notice]}
          onFocusSession={vi.fn()}
          onApproval={vi.fn()}
        />,
      ),
    );

    const stack = document.querySelector<HTMLElement>(
      '[aria-live="polite"]',
    );
    expect(stack).not.toBeNull();
    expect(stack!.style.top).toBe("52px");
  });

  it("keeps the 12 px gap outside fullscreen", () => {
    act(() =>
      root.render(
        <ApprovalToasts
          notices={[notice]}
          onFocusSession={vi.fn()}
          onApproval={vi.fn()}
        />,
      ),
    );

    const stack = document.querySelector<HTMLElement>(
      '[aria-live="polite"]',
    );
    expect(stack!.style.top).toBe("12px");
  });

  function renderToast(
    overrides: Partial<typeof notice> & { session?: Session } = {},
    onApproval = vi.fn(),
    onFocusSession = vi.fn(),
  ) {
    const value = { ...notice, ...overrides };
    act(() =>
      root.render(
        <ApprovalToasts
          notices={[value]}
          onFocusSession={onFocusSession}
          onApproval={onApproval}
        />,
      ),
    );
    return { onApproval, onFocusSession };
  }

  function decisionButton(label: string): HTMLButtonElement | undefined {
    return [
      ...document.querySelectorAll<HTMLButtonElement>(".approval-toast button"),
    ].find((button) => button.textContent?.trim() === label);
  }

  it("reports the decision the user picks", () => {
    const { onApproval } = renderToast();
    expect(document.querySelector(".approval-toast")).not.toBeNull();

    act(() => decisionButton("Allow")!.click());
    act(() => decisionButton("Always allow")!.click());
    act(() => decisionButton("Deny")!.click());

    expect(onApproval.mock.calls).toEqual([
      ["session-1", 1, "allow"],
      ["session-1", 1, "always"],
      ["session-1", 1, "deny"],
    ]);
  });

  it("opens the session from the toast header", () => {
    const { onFocusSession } = renderToast();
    const header = document.querySelector<HTMLButtonElement>(
      ".approval-toast > button",
    )!;
    act(() => header.click());
    expect(onFocusSession).toHaveBeenCalledWith("session-1");
  });

  it("shows no decision buttons for a question notice", () => {
    renderToast({ kind: "question" });
    expect(decisionButton("Allow")).toBeUndefined();
    expect(decisionButton("Deny")).toBeUndefined();
  });
});

