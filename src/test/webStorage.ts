import { Storage } from "happy-dom";

/**
 * Node 26 exposes an experimental `globalThis.localStorage` that is
 * `undefined` unless the process is started with `--localstorage-file`.
 * Happy-dom detects that global and skips installing its own storage on
 * `window`, so browser tests saw both bindings as undefined.
 *
 * Install one DOM storage instance on both bindings when the environment
 * failed to provide it. Tests that stub their own storage keep working.
 */
function ensureStorage(name: "localStorage" | "sessionStorage"): void {
  if (typeof window === "undefined") return;

  const storage = window[name] ?? new Storage();
  if (!window[name]) {
    Object.defineProperty(window, name, {
      configurable: true,
      value: storage,
    });
  }

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  if (descriptor && "value" in descriptor && descriptor.value != null) return;

  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: storage,
  });
}

ensureStorage("localStorage");
ensureStorage("sessionStorage");
