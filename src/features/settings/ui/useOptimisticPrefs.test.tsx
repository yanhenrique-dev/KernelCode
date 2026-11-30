// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useOptimisticPrefs } from "./useOptimisticPrefs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type Prefs = { a: number; b: number };

it("applies every recipe queued before the first load", async () => {
  let resolveLoad!: (value: Prefs) => void;
  const load = vi.fn(
    () => new Promise<Prefs>((resolve) => (resolveLoad = resolve)),
  );
  const save = vi.fn(async (_next: Prefs, _previous: Prefs) => {});
  let update!: (recipe: (previous: Prefs) => Prefs) => void;
  let current: Prefs = { a: 0, b: 0 };

  function Probe() {
    const prefs = useOptimisticPrefs<Prefs>({
      load,
      save,
      fallback: { a: 0, b: 0 },
    });
    update = prefs.update;
    current = prefs.value;
    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<Probe />);
  });
  await act(async () => {
    update((previous) => ({ ...previous, a: 1 }));
    update((previous) => ({ ...previous, b: 2 }));
  });
  await act(async () => {
    resolveLoad({ a: 0, b: 0 });
  });

  expect(current).toEqual({ a: 1, b: 2 });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith({ a: 1, b: 2 }, { a: 0, b: 0 });
  await act(async () => {
    root.unmount();
  });
});
