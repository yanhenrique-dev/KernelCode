import { getCurrentWindow } from "./window";
import { Copy, Minus, Square, X } from "../../shared/ui/icons";
import { useEffect, useState } from "react";
import { useLocale } from "../../shared/lib/locale";

export function WindowControls() {
  const { t } = useLocale();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let mounted = true;
    // A resize can fire for every pixel of a drag. Coalesce the probes so a
    // burst costs one IPC read (and one state write) instead of dozens.
    let probing = false;
    let pending = false;

    try {
      const win = getCurrentWindow();
      const syncMaximized = async () => {
        if (probing) {
          pending = true;
          return;
        }
        probing = true;
        try {
          do {
            pending = false;
            const max = await win.isMaximized();
            if (mounted) setIsMaximized(max);
          } while (pending && mounted);
        } catch {
          // Keep the last known maximize state when the compositor is busy.
        } finally {
          probing = false;
        }
      };

      void syncMaximized();

      void win.onResized(() => {
        void syncMaximized();
      }).then((unlistenFn) => {
        if (mounted) {
          unlisten = unlistenFn;
        } else {
          unlistenFn();
        }
      }).catch(() => {});
    } catch {
      // No native window (e.g. a browser preview): keep the initial state.
    }

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  const ignoreWindowCommand = (run: () => Promise<unknown>) => {
    try {
      void run().catch(() => undefined);
    } catch {
      // The window is already gone; there is nothing left to close.
    }
  };

  const handleMinimize = () =>
    ignoreWindowCommand(() => getCurrentWindow().minimize());

  const handleToggleMaximize = () =>
    ignoreWindowCommand(() => getCurrentWindow().toggleMaximize());

  const handleClose = () => ignoreWindowCommand(() => getCurrentWindow().close());

  return (
    <div
      className="flex h-full shrink-0 items-stretch border-l border-stroke"
      data-tauri-drag-region="false"
    >
      <button
        type="button"
        title={t("picker.window.minimize")}
        aria-label={t("picker.window.minimize_window")}
        data-tauri-drag-region="false"
        onClick={handleMinimize}
        className="flex w-10 items-center justify-center text-content/60 transition-colors hover:bg-content/10 hover:text-content"
      >
        <Minus className="size-3.5" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        title={isMaximized ? t("picker.window.restore") : t("picker.window.maximize")}
        aria-label={
          isMaximized
            ? t("picker.window.restore_window")
            : t("picker.window.maximize_window")
        }
        data-tauri-drag-region="false"
        onClick={handleToggleMaximize}
        className="flex w-10 items-center justify-center text-content/60 transition-colors hover:bg-content/10 hover:text-content"
      >
        {isMaximized ? (
          <Copy className="size-3" strokeWidth={1.75} />
        ) : (
          <Square className="size-3" strokeWidth={1.75} />
        )}
      </button>
      <button
        type="button"
        title={t("picker.window.close")}
        aria-label={t("picker.window.close_window")}
        data-tauri-drag-region="false"
        onClick={handleClose}
        className="flex w-10 items-center justify-center text-content/60 transition-colors hover:bg-red-600 hover:text-white"
      >
        <X className="size-3.5" strokeWidth={1.75} />
      </button>
    </div>
  );
}
