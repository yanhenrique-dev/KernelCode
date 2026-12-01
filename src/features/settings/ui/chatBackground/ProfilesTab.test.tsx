// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProfilesTab } from "./ProfilesTab";

const dialogs = vi.hoisted(() => ({
  confirmAction: vi.fn(async () => true),
  collectOrphans: vi.fn(async () => 0),
}));

vi.mock("../../../../shared/lib/dialogs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../shared/lib/dialogs")>()),
  confirmAction: dialogs.confirmAction,
}));

vi.mock("../../../projects/model/chatBackground", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../projects/model/chatBackground")
  >()),
  collectOrphanChatBackgrounds: dialogs.collectOrphans,
}));

const STORE_KEY = "kernelcode.chatBackgroundProfiles";

const PROFILE_A = {
  id: "p1",
  name: "Alpha",
  config: { v: 1, source: { kind: "color", value: "#112233" } },
  createdAt: 1,
};
const PROFILE_B = {
  id: "p2",
  name: "Beta",
  config: { v: 1, source: { kind: "gradient", type: "linear", angle: 0, stops: [] } },
  createdAt: 2,
};

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  dialogs.confirmAction.mockClear().mockResolvedValue(true);
  dialogs.collectOrphans.mockClear().mockResolvedValue(0);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function seed(profiles = [PROFILE_A, PROFILE_B], schedule = {}) {
  localStorage.setItem(
    STORE_KEY,
    JSON.stringify({
      v: 1,
      profiles,
      schedule: {
        mode: "off",
        dayStart: "07:00",
        dayEnd: "19:00",
        ...schedule,
      },
    }),
  );
}

function stored() {
  return JSON.parse(localStorage.getItem(STORE_KEY)!);
}

function render(hasBackground = true) {
  const onApplied = vi.fn();
  act(() =>
    root.render(
      createElement(ProfilesTab, { hasBackground, onApplied }),
    ),
  );
  return { onApplied };
}

function button(text: string, scope: ParentNode = document): HTMLButtonElement {
  const found = [...scope.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent === text,
  );
  if (!found) throw new Error(`button not found: ${text}`);
  return found;
}

function profileRow(name: string): HTMLElement {
  const label = [...document.querySelectorAll<HTMLElement>("p")].find(
    (candidate) => candidate.textContent === name,
  );
  if (!label?.parentElement) throw new Error(`profile row not found: ${name}`);
  return label.parentElement;
}

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("disables the profile actions without a background or saved profiles", () => {
  render(false);

  expect(button("Save profile").disabled).toBe(true);
  expect(button("Manage profiles").disabled).toBe(true);
  expect(button("Off").disabled).toBe(true);
  expect(container.textContent).toContain(
    "Choose a background to save it as a profile.",
  );
  expect(container.textContent).toContain("No profiles saved yet.");
});

it("lists saved profiles and renames one in place", async () => {
  seed();
  render();

  act(() => button("Manage profiles").click());
  expect(document.body.textContent).toContain("Alpha");
  expect(document.body.textContent).toContain("Beta");

  act(() => button("Rename", profileRow("Alpha")).click());
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Rename"]',
  )!;
  expect(document.activeElement).toBe(input);
  setInput(input, "Alpha renamed");
  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await Promise.resolve();
  });

  expect(profileRow("Alpha renamed")).not.toBeNull();
  expect(stored().profiles.map((profile: { name: string }) => profile.name)).toEqual(
    ["Alpha renamed", "Beta"],
  );
});

it("duplicates a profile with the translated copy name", () => {
  seed();
  render();
  act(() => button("Manage profiles").click());

  act(() => button("Duplicate", profileRow("Alpha")).click());

  expect(document.body.textContent).toContain("Alpha (copy)");
  expect(
    stored().profiles.map((profile: { name: string }) => profile.name),
  ).toEqual(["Alpha (copy)", "Alpha", "Beta"]);
});

it("confirms before deleting and cleans up orphaned images", async () => {
  seed();
  render();
  act(() => button("Manage profiles").click());

  await act(async () => {
    button("Delete", profileRow("Alpha")).click();
    await Promise.resolve();
  });

  expect(dialogs.confirmAction).toHaveBeenCalledWith(
    'Delete the profile "Alpha"?',
    { kind: "warning" },
  );
  expect(
    stored().profiles.map((profile: { name: string }) => profile.name),
  ).toEqual(["Beta"]);
  expect(dialogs.collectOrphans).toHaveBeenCalledTimes(1);
});

it("saves the current background as a named profile", async () => {
  seed([]);
  render();

  act(() => button("Save profile").click());
  const save = button("Save", document);
  expect(save.disabled).toBe(true);
  const input = document.querySelector<HTMLInputElement>(
    'input[placeholder="e.g. Night reading"]',
  )!;
  expect(document.activeElement).toBe(input);
  setInput(input, "Night reading");
  expect(save.disabled).toBe(false);

  await act(async () => {
    save.click();
    await Promise.resolve();
  });

  expect(
    stored().profiles.map((profile: { name: string }) => profile.name),
  ).toEqual(["Night reading"]);
  expect(document.querySelector('input[placeholder="e.g. Night reading"]')).toBeNull();
  expect(button("Manage profiles").disabled).toBe(false);
});

it("persists the schedule mode and clock window", async () => {
  seed();
  const { onApplied } = render();

  act(() => button("Time").click());
  expect(button("Time").getAttribute("aria-checked")).toBe("true");
  expect(stored().schedule.mode).toBe("clock");

  const start = document.querySelector<HTMLInputElement>(
    'input[aria-label="Day start"]',
  )!;
  const end = document.querySelector<HTMLInputElement>(
    'input[aria-label="Day end"]',
  )!;
  expect(start.value).toBe("07:00");
  expect(end.value).toBe("19:00");

  setInput(start, "08:30");
  expect(stored().schedule.dayStart).toBe("08:30");

  act(() => button("Theme").click());
  expect(stored().schedule.mode).toBe("theme");
  expect(document.body.textContent).toContain("Light theme");
  expect(document.body.textContent).toContain("Dark theme");
  expect(onApplied).not.toHaveBeenCalled();
});

it("reports a storage failure without pretending the schedule changed", () => {
  seed();
  render();
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });

  act(() => button("Time").click());

  expect(document.body.textContent).toContain(
    "Some preferences could not be saved. Check storage permissions and try again.",
  );
  expect(button("Off").getAttribute("aria-checked")).toBe("true");
  expect(stored().schedule.mode).toBe("off");
});
