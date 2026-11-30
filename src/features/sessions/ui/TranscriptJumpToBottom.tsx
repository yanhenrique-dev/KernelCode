import { useState, useSyncExternalStore } from "react";
import { ChevronDown } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

/** Scroll events update the button without rerendering the session pane. */
export function useTranscriptJumpVisibility() {
  const [visibility] = useState(() => {
    let visible = false;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => visible,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setVisible: (next: boolean) => {
        if (visible === next) return;
        visible = next;
        for (const listener of listeners) listener();
      },
    };
  });
  return visibility;
}

export function TranscriptJumpToBottom({
  visibility,
  onJump,
}: {
  visibility: ReturnType<typeof useTranscriptJumpVisibility>;
  onJump: () => void;
}) {
  const { t } = useLocale();
  const visible = useSyncExternalStore(
    visibility.subscribe,
    visibility.getSnapshot,
    visibility.getSnapshot,
  );
  if (!visible) return null;
  return (
    // Below the layers the composer stacks over the transcript (z-30): the task
    // list opens right here and this button used to draw over it.
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center">
      <button
        type="button"
        title={t("session.pane.jump_latest")}
        aria-label={t("session.pane.jump_latest")}
        data-jump-to-bottom
        onClick={onJump}
        className="pointer-events-auto grid size-7 place-items-center rounded-md border border-content/15 bg-content/10 text-content shadow-md backdrop-blur-md hover:bg-content/5 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <ChevronDown aria-hidden className="size-4" strokeWidth={2} />
      </button>
    </div>
  );
}
