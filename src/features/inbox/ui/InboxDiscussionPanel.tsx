import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { PanelLeft, RotateCcw } from "../../../shared/ui/icons";
import { IconButton } from "../../../shared/ui/IconButton";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { inboxItemRef, type InboxItem } from "../model/githubTasks";
import { inboxAskKey } from "../model/inboxAsk";

export type InboxSessionPortal = { sessionId: string; host: HTMLElement };
let rememberedWidth = 440;

/** Only a destination for the regular session pane; it owns no chat state. */
export function InboxDiscussionPanel({
  item,
  onClose,
  onOpen,
  onRestart,
  onMount,
}: {
  item: InboxItem;
  onClose: () => void;
  onOpen: (item: InboxItem) => Promise<string>;
  onRestart: (item: InboxItem) => Promise<string>;
  onMount: (portal: InboxSessionPortal | null) => void;
}) {
  const { t } = useLocale();
  const host = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const resize = useDragResize({
    min: 360,
    max: () => Math.max(360, window.innerWidth - 650),
    initial: rememberedWidth,
    defaultWidth: 440,
    direction: "left",
    onCommit: (width) => {
      rememberedWidth = width;
    },
  });
  const key = inboxAskKey(item);
  useEffect(() => {
    let active = true;
    const currentRun = ++run.current;
    setError(null);
    setLoading(true);
    void onOpen(item)
      .then((sessionId) => {
        if (active && currentRun === run.current && host.current) {
          onMount({ sessionId, host: host.current });
        }
      })
      .catch((reason) => {
        if (active && currentRun === run.current) setError(String(reason));
      })
      .finally(() => {
        if (active && currentRun === run.current) setLoading(false);
      });
    return () => {
      active = false;
      run.current++;
      onMount(null);
    };
    // Metadata refreshes for the same item must not remount its composer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, onOpen, onMount]);

  return (
    <aside
      ref={resize.setPaneRef}
      aria-label={t("inbox.discuss.ask_label", { ref: inboxItemRef(item) })}
      className="relative flex min-h-0 shrink-0 flex-col border-l border-stroke max-[1100px]:absolute max-[1100px]:inset-0 max-[1100px]:z-10 max-[1100px]:!w-auto"
    >
      <div
        role="separator"
        aria-label={t("inbox.discuss.resize")}
        aria-orientation="vertical"
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
        className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize max-[1100px]:hidden"
      />
      <header className="flex h-11 shrink-0 items-center border-b border-stroke px-3">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {t("inbox.discuss.ask_title", { ref: inboxItemRef(item) })}
        </span>
        <IconButton
          label={t("inbox.discuss.restart")}
          disabled={loading}
          onClick={() => {
            const currentRun = ++run.current;
            setLoading(true);
            setError(null);
            void onRestart(item)
              .then((sessionId) => {
                if (currentRun === run.current && host.current) {
                  onMount({ sessionId, host: host.current });
                }
              })
              .catch((reason) => {
                if (currentRun === run.current) setError(String(reason));
              })
              .finally(() => {
                if (currentRun === run.current) setLoading(false);
              });
          }}
        >
          <RotateCcw className="size-3.5" />
        </IconButton>
        <IconButton label={t("inbox.discuss.close")} onClick={onClose}>
          <PanelLeft className="size-3.5" />
        </IconButton>
      </header>
      {error ? (
        <p role="alert" className="p-3 text-xs text-red-400">
          {error}
        </p>
      ) : null}
      <div ref={host} className="flex min-h-0 min-w-0 flex-1 flex-col" />
    </aside>
  );
}
