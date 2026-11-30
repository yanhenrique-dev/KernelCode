// Opt-in production measurements, shared by the real shortcut and tab renderer.
// No text, commands, paths, or session content is recorded.
let enabled: boolean | undefined;

function isEnabled(): boolean {
  if (enabled !== undefined) return enabled;
  // A blocked storage must never reject the dynamic import of App.tsx and turn
  // a measurement flag into a boot failure. Read lazily and fail closed.
  try {
    enabled =
      typeof localStorage !== "undefined" &&
      localStorage.getItem("kernelcode.measureNavigation") === "1";
  } catch {
    enabled = false;
  }
  return enabled;
}

let pending: { id: string; start: number } | undefined;
let frame = 0;

export function beginTabSwitch(id: string) {
  if (!isEnabled()) return;
  pending = { id, start: performance.now() };
  cancelAnimationFrame(frame);
}

export function commitTabSwitch(id: string) {
  if (!isEnabled() || pending?.id !== id) return;
  const sample = pending;
  const commit = performance.now();
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (pending !== sample) return;
      pending = undefined;
      // The second frame is an upper bound on presentation, not a claim that
      // JavaScript can observe the compositor's exact presentation timestamp.
      if (performance.getEntriesByName("kernelcode:tab-switch").length >= 100)
        performance.clearMeasures("kernelcode:tab-switch");
      performance.measure("kernelcode:tab-switch", {
        start: sample.start,
        end: performance.now(),
        detail: { commitMs: commit - sample.start },
      });
    });
  });
}
