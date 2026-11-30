import React, { useLayoutEffect } from "react";
import ReactDOM from "react-dom/client";
import { listen } from "./platform/tauri/events";
import { getCurrentWebviewWindow } from "./platform/tauri/webview";
import {
  activateWindowAppearance,
  initAppearance,
} from "./features/settings/model/appearance";
import { primeVisualEffects } from "./features/settings/data/visualEffects";
import { initSounds } from "./features/settings/model/sounds";
import { initLocale, loadLocale, t as translate } from "./shared/lib/locale";
import { AppErrorBoundary } from "./shared/ui/AppErrorBoundary";
import {
  abortQuit,
  askQuitConfirmation,
  closeCurrentWindow,
  commitQuit,
  loadBootWorkspace,
  reportQuitPoll,
} from "./app/data/appLifecycle";
import {
  dismissBootSplash,
  failBoot,
  showBootCatalogLoading,
  showBootIntegrations,
  showBootOpening,
} from "./app/model/bootScreen";
import { prepareBootCatalogs } from "./app/model/bootCatalogs";
import { HARNESSES } from "./features/sessions/model/harness";
import { homeDir } from "./platform/tauri/fs";
import { setHomeDir } from "./shared/lib/paths";
import { installNativeContextMenuGuard } from "./shared/lib/nativeContextMenu";
import { consumeInstalledUpdate } from "./shared/lib/updateNotice";
import { initializeProviderBinaryPaths } from "./features/providers/data/providerBinaryPaths";
import { startPerfLog } from "./platform/tauri/perfLog";
// Lets file commands reach a connected machine for `remote://` paths.
import "./features/connections/data/remoteCommands";
import "./styles/index.css";

performance.mark("kernelcode:bootstrap");
// Let local boot IPC overlap loading/evaluating the workspace UI.
const appLoaded = timed("app-eval", import("./app/App"));

initAppearance();
primeVisualEffects();
initLocale();
initSounds();
installNativeContextMenuGuard();
// Prime the real home directory before the first render so every `~/` file
// reference resolves consistently. The IPC call is local and failures remain
// best-effort, falling back to inference from a session's cwd.
const homeDirPrimed = timed(
  "home-dir",
  homeDir()
    .then(setHomeDir)
    .catch(() => {}),
);
const providerBinaryPathsPrimed = timed(
  "provider-paths",
  initializeProviderBinaryPaths().catch(() => undefined),
);
const bootWorkspace = timed("boot-workspace", loadBootWorkspace());

/** Time one boot promise without changing what it resolves to. */
function timed<T>(name: string, promise: Promise<T>): Promise<T> {
  const startMark = `kernelcode:${name}-start`;
  const endMark = `kernelcode:${name}-end`;
  performance.mark(startMark);
  return promise.then((value) => {
    performance.mark(endMark);
    performance.measure(`kernelcode:${name}`, {
      start: startMark,
      end: endMark,
    });
    return value;
  });
}

function BootGate({ children }: { children: React.ReactNode }) {
  useLayoutEffect(() => {
    // The window exists now. Applying the native background while the splash
    // still covers it keeps the first frame from showing an empty pane.
    performance.mark("kernelcode:app-commit");
    performance.measure("kernelcode:app-commit-wait", {
      start: "kernelcode:app-mount-start",
      end: "kernelcode:app-commit",
    });
    activateWindowAppearance();
    dismissBootSplash();
  }, []);
  return children;
}

void listen<number>("quit_poll", (event) => {
  void reportQuitPoll(event.payload);
});
// Scoped to this window on purpose: a global `listen` is registered as `Any`,
// which Tauri matches for every event regardless of the emitter's target, so
// one dialog would become one per window.
void getCurrentWebviewWindow().listen<{ id: number; inFlight: number }>(
  "quit_confirm",
  (event) => {
    void askQuitConfirmation(event.payload.id, event.payload.inFlight);
  },
);
void listen<number>("quit_commit", (event) => {
  void commitQuit(event.payload);
});
void listen("quit_aborted", () => {
  abortQuit();
});

let bootSettled = false;
let bootTimedOut = false;
// The webview ignores `window.close()` for a window it did not open, so the
// failure card's quit button goes through the Tauri lifecycle command.
const quitAfterBootFailure = () => {
  void closeCurrentWindow().catch(() => {});
};
// A locked IPC or database must not leave the loader spinning forever.
const bootWatchdog = window.setTimeout(() => {
  if (bootSettled) return;
  bootTimedOut = true;
  performance.mark("kernelcode:boot-timeout");
  failBoot(
    new Error(translate(loadLocale(), "boot.failed.timeout")),
    quitAfterBootFailure,
  );
}, 60_000);

/** One terminal transition shared by the success and both failure paths. */
function settleBoot(): void {
  bootSettled = true;
  window.clearTimeout(bootWatchdog);
}

/**
 * Load the model catalogs while the splash is still up, before React mounts.
 * The window must open with the live picker, not with an empty list that fills
 * in after the first paint.
 */
async function reconcileBootIntegrations(): Promise<void> {
  showBootIntegrations(loadLocale());
  if (HARNESSES.length > 0) {
    showBootCatalogLoading(loadLocale());
    performance.mark("kernelcode:catalogs-wait-start");
  }
  await prepareBootCatalogs();
  if (HARNESSES.length === 0) return;
  performance.mark("kernelcode:catalogs-ready");
  performance.measure("kernelcode:catalogs-wait", {
    start: "kernelcode:catalogs-wait-start",
    end: "kernelcode:catalogs-ready",
  });
}

void Promise.all([
  homeDirPrimed,
  providerBinaryPathsPrimed,
  bootWorkspace,
  appLoaded,
])
  .then(
    async ([
      ,
      ,
      { windowTransfer, resumed, history, historyCwd },
      { default: App },
    ]) => {
      if (bootTimedOut) return;
      performance.mark("kernelcode:workspace-ready");
      performance.measure("kernelcode:workspace-ready", {
        start: 0,
        end: "kernelcode:workspace-ready",
      });
      await reconcileBootIntegrations();
      if (bootTimedOut) return;
      showBootOpening(loadLocale());
      settleBoot();
      void startPerfLog();
      const installedUpdate = windowTransfer ? null : consumeInstalledUpdate();
      performance.mark("kernelcode:app-mount-start");
      const root = document.getElementById("root");
      if (!(root instanceof HTMLElement)) {
        throw new Error("Boot root element #root is missing");
      }
      ReactDOM.createRoot(root).render(
        <React.StrictMode>
          <AppErrorBoundary
            onError={() => dismissBootSplash({ immediate: true })}
          >
            <BootGate>
              <App
                windowTransfer={windowTransfer}
                resumed={resumed}
                installedUpdate={installedUpdate}
                history={history}
                historyCwd={historyCwd}
              />
            </BootGate>
          </AppErrorBoundary>
        </React.StrictMode>,
      );
      performance.mark("kernelcode:app-mount-end");
      performance.measure("kernelcode:app-mount", {
        start: "kernelcode:app-mount-start",
        end: "kernelcode:app-mount-end",
      });
    },
    (error: unknown) => {
      settleBoot();
      // A failed boot must never leave the loader spinning with no way out.
      if (!bootTimedOut) failBoot(error, quitAfterBootFailure);
    },
  )
  .catch((error: unknown) => {
    // Failures after the initial workspace read (plugin setup, rendering) must
    // reach the same failure screen instead of leaving the splash up.
    if (bootTimedOut) return;
    settleBoot();
    failBoot(error, quitAfterBootFailure);
  });
