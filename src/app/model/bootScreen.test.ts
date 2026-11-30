// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

import { failBoot } from "./bootScreen";

vi.mock("../../shared/lib/log", () => ({ logError: vi.fn() }));

beforeEach(() => {
  document.body.innerHTML =
    '<div id="boot-splash"><span id="boot-status"></span></div>';
  vi.restoreAllMocks();
});

it("uses the injected lifecycle command instead of window.close()", () => {
  const close = vi.spyOn(window, "close").mockImplementation(() => {});
  const onQuit = vi.fn();

  failBoot(new Error("database locked"), onQuit);

  const buttons = document.querySelectorAll<HTMLButtonElement>(
    "#boot-splash button",
  );
  expect(buttons).toHaveLength(2);
  buttons[1].click();

  expect(onQuit).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
});

it("shows the failure reason in the card", () => {
  failBoot(new Error("database locked"), vi.fn());

  expect(document.querySelector(".boot-fail-detail")?.textContent).toBe(
    "database locked",
  );
});
