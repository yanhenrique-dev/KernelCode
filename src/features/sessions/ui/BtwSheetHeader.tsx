import { ChevronDown, Plus, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

import type { BtwThread } from "../model/session";
import type { BtwTab } from "./BtwThreadTabs";

function compactQuestion(text: string | undefined, fallback: string): string {
  const compact = text?.replace(/\s+/g, " ").trim() || fallback;
  return compact.length > 48 ? `${compact.slice(0, 45)}…` : compact;
}

function statusClass(status: BtwThread["status"]): string {
  if (status === "running") return "bg-amber-300";
  if (status === "error") return "bg-red-300";
  return "bg-emerald-300";
}

type Props = {
  tabs: BtwTab[];
  activeTabId: string | null;
  canStartDraft: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (tab: BtwTab) => void;
  onStartDraft: () => void;
  onClose: () => void;
};

/** The tab strip, new-question control and close control of the sheet. */
export function BtwSheetHeader({
  tabs,
  activeTabId,
  canStartDraft,
  onSelectTab,
  onCloseTab,
  onStartDraft,
  onClose,
}: Props) {
  const { t } = useLocale();

  return (
    <div className="btw-sheet-body flex h-11 shrink-0 items-center gap-1 border-b border-content/8 pr-2 pl-2.5">
      <div
        role="tablist"
        aria-label={t("btw.tabs")}
        className="scrollbar-none flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const selected = tab.id === activeTabId;
          const label = compactQuestion(tab.question, t("btw.new_question"));
          return (
            <div
              key={tab.id}
              className={`group flex h-7 max-w-[15rem] shrink-0 items-center rounded-md transition-colors ${
                selected
                  ? "bg-content/10 text-content"
                  : "text-content/50 hover:bg-content/5 hover:text-content/80"
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                title={tab.question}
                onClick={() => onSelectTab(tab.id)}
                className="flex h-full min-w-0 items-center gap-1.5 rounded-md pr-1 pl-2.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              >
                {tab.status ? (
                  <span
                    aria-hidden
                    className={`size-1.5 shrink-0 rounded-full ${statusClass(tab.status)}`}
                  />
                ) : null}
                <span className="truncate">{label}</span>
              </button>
              <button
                type="button"
                aria-label={
                  tab.thread
                    ? t("btw.delete_tab", { label })
                    : t("btw.discard_draft")
                }
                title={
                  tab.thread ? t("menu.file.delete") : t("btw.discard_title")
                }
                onClick={() => onCloseTab(tab)}
                className={`mr-1 grid size-5 shrink-0 place-items-center rounded text-content/40 transition-opacity hover:bg-content/10 hover:text-content focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent ${
                  selected ? "" : "opacity-0 group-hover:opacity-100"
                }`}
              >
                <X aria-hidden className="size-3" strokeWidth={1.75} />
              </button>
            </div>
          );
        })}
      </div>
      {canStartDraft ? (
        <button
          type="button"
          aria-label={t("btw.new_question_aria")}
          title={t("btw.new_question_aria")}
          onClick={onStartDraft}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/45 transition-colors hover:bg-content/8 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          <Plus aria-hidden className="size-3.5" strokeWidth={1.75} />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={t("btw.back")}
        title={t("conversation.back_esc")}
        onClick={onClose}
        className="grid size-7 shrink-0 place-items-center rounded-md text-content/45 transition-colors hover:bg-content/8 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      >
        <ChevronDown aria-hidden className="size-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}
