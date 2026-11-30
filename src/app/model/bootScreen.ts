import {
  loadLocale,
  t as translate,
  type Locale,
} from "../../shared/lib/locale";

import { logError } from "../../shared/lib/log";

/** Keep in step with the transition in index.html. */
const SPLASH_FADE_MS = 180;

function showBootPhase(
  locale: Locale,
  statusKey:
    "boot.status.integrations" | "boot.status.models" | "boot.status.opening",
): void {
  // Work that continues past the first paint may still emit boot phases.
  // Do not flip the text under a loader that is already leaving.
  const splash = document.getElementById("boot-splash");
  if (!splash || splash.dataset.dismissed === "1") return;
  const status = document.getElementById("boot-status");
  if (status) status.textContent = translate(locale, statusKey);
}

/** The window is restoring plugins and provider settings. */
export function showBootIntegrations(locale: Locale): void {
  showBootPhase(locale, "boot.status.integrations");
}

/** Splash copy while the restored providers' model catalogs are loading. */
export function showBootCatalogLoading(locale: Locale): void {
  showBootPhase(locale, "boot.status.models");
}

/** Everything is ready; the React tree is about to paint. */
export function showBootOpening(locale: Locale): void {
  showBootPhase(locale, "boot.status.opening");
}

/**
 * Lets the workspace show through and removes the loader. The cover stays
 * until React has painted at least one frame, so the first visible frame is
 * never an empty pane; the crossfade itself is only a transition, not a wait.
 */
export function dismissBootSplash(options?: { immediate?: boolean }): void {
  const splash = document.getElementById("boot-splash");
  if (!splash || splash.dataset.dismissed === "1") return;
  splash.dataset.dismissed = "1";

  const fade = () => {
    performance.mark("kernelcode:splash-fade-start");
    performance.measure("kernelcode:splash-fade-start", {
      start: 0,
      end: "kernelcode:splash-fade-start",
    });
    splash.classList.add("boot-splash-out");
    window.setTimeout(() => {
      splash.remove();
      performance.mark("kernelcode:ui-ready");
      performance.measure("kernelcode:navigation-to-ui", {
        start: 0,
        end: "kernelcode:ui-ready",
      });
    }, SPLASH_FADE_MS);
  };

  // An error path must not wait: the failure card replaces the loader now.
  if (options?.immediate) {
    fade();
    return;
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(fade);
  });
}

/**
 * Boot failed before the workspace could mount. Without this the loader
 * would spin forever with no message and no way out, so the splash itself
 * becomes the failure screen.
 *
 * `onQuit` is injected: the webview ignores `window.close()` for a window it
 * did not open, so the caller supplies the Tauri lifecycle command instead.
 */
export function failBoot(error: unknown, onQuit: () => void): void {
  performance.mark("kernelcode:boot-failed");
  logError("boot failed", error);
  const host = document.getElementById("boot-splash");
  if (!host) return;
  host.dataset.dismissed = "1";
  host.classList.add("boot-fail");

  const locale = loadLocale();
  const message = error instanceof Error ? error.message : String(error);

  const card = document.createElement("div");
  card.className = "boot-fail-card";

  const title = document.createElement("h1");
  title.textContent = translate(locale, "boot.failed.title");
  const body = document.createElement("p");
  body.textContent = translate(locale, "boot.failed.description");
  const detail = document.createElement("pre");
  detail.className = "boot-fail-detail";
  detail.textContent = message;

  const actions = document.createElement("div");
  actions.className = "boot-fail-actions";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "boot-fail-primary";
  retry.textContent = translate(locale, "error.boundary.reload");
  retry.addEventListener("click", () => window.location.reload());
  const quit = document.createElement("button");
  quit.type = "button";
  quit.className = "boot-fail-secondary";
  quit.textContent = translate(locale, "boot.failed.quit");
  quit.addEventListener("click", onQuit);
  actions.append(retry, quit);

  card.append(title, body, detail, actions);
  // Replaces the loader and the status text in one go.
  host.replaceChildren(card);
}
