// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  saveComposerAutocorrect,
  saveEditDiffCounts,
  saveHtmlPreview,
  saveMaskEmails,
  saveMessageOutline,
  useComposerAutocorrect,
  useEditDiffCounts,
  useHtmlPreview,
  useMaskEmails,
  useMessageOutline,
} from "./displayPrefs";

const prefs = [
  {
    name: "mask emails",
    key: "kernelcode.maskEmails",
    defaultValue: true,
    use: useMaskEmails,
    save: saveMaskEmails,
  },
  {
    name: "composer autocorrect",
    key: "kernelcode.composerAutocorrect",
    defaultValue: true,
    use: useComposerAutocorrect,
    save: saveComposerAutocorrect,
  },
  {
    name: "message outline",
    key: "kernelcode.messageOutline",
    defaultValue: true,
    use: useMessageOutline,
    save: saveMessageOutline,
  },
  {
    name: "edit diff counts",
    key: "kernelcode.editDiffCounts",
    defaultValue: true,
    use: useEditDiffCounts,
    save: saveEditDiffCounts,
  },
  {
    name: "HTML preview",
    key: "kernelcode.htmlPreview",
    defaultValue: true,
    use: useHtmlPreview,
    save: saveHtmlPreview,
  },
];

let mounted: { root: Root; container: HTMLElement } | null = null;

/**
 * Mounts the hook the way the app uses it, so the test covers the wiring and
 * not the store's internals.
 */
function mount(useFlag: () => boolean) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted = { root, container };
  let value = false;
  function Probe() {
    value = useFlag();
    return null;
  }
  return {
    async render() {
      await act(async () => root.render(createElement(Probe)));
    },
    read: () => value,
  };
}

afterEach(async () => {
  const current = mounted;
  if (current) {
    await act(async () => current.root.unmount());
    current.container.remove();
    mounted = null;
  }
  vi.restoreAllMocks();
  prefs.forEach((pref) => pref.save(pref.defaultValue));
  localStorage.clear();
});

describe.each(prefs)("$name preference", (pref) => {
  it("uses its default and follows a save in this window", async () => {
    const probe = mount(pref.use);
    await probe.render();
    expect(probe.read()).toBe(pref.defaultValue);

    const value = !pref.defaultValue;
    await act(async () => pref.save(value));

    expect(probe.read()).toBe(value);
    expect(localStorage.getItem(pref.key)).toBe(value ? "1" : "0");
  });

  it("keeps the saved value in memory when storage rejects the write", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const probe = mount(pref.use);
    await probe.render();

    await act(async () => pref.save(true));

    expect(probe.read()).toBe(true);

    await act(async () => pref.save(false));
    expect(probe.read()).toBe(false);
  });

  it("follows a change saved in another window", async () => {
    const probe = mount(pref.use);
    await probe.render();

    const value = !pref.defaultValue;
    localStorage.setItem(pref.key, value ? "1" : "0");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: pref.key }));
    });
    expect(probe.read()).toBe(value);

    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(probe.read()).toBe(value);

    localStorage.removeItem(pref.key);
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(probe.read()).toBe(pref.defaultValue);
  });
});
