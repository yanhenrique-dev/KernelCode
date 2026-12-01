import { ExternalLink } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { openUrl } from "../../../platform/tauri/opener";
import { inboxItemRef, type InboxItem } from "../model/githubTasks";
import type { InboxStatusMark } from "../model/inboxStatusMark";
import { ACTION_PANEL_HEADER } from "./InboxActionStyles";
import { InboxProviderMark } from "./InboxProviderMark";

export function InboxDetailIdentity({
  item,
  panel,
  gitlab,
  status,
  statusMark,
  attentionLabel,
  source,
  externalActionLabel,
}: {
  item: InboxItem;
  panel: boolean;
  gitlab: boolean;
  status: string;
  statusMark: InboxStatusMark;
  attentionLabel: string;
  source: string;
  externalActionLabel: string;
}) {
  const { t } = useLocale();
  return (
    <div
      data-inbox-detail-identity
      data-inbox-detail-fixed-header={panel ? "" : undefined}
      className={`flex min-w-0 items-center gap-2 text-[12px] text-content/50 ${
        panel ? "h-9 shrink-0 border-b border-stroke px-4 pr-[34px]" : ""
      }`}
    >
      <InboxProviderMark
        provider={item.provider}
        className="size-3.5 shrink-0"
      />
      <span className="shrink-0">
        {item.kind === "pr"
          ? gitlab
            ? t("card.inbox.mr")
            : t("card.inbox.pr")
          : t("card.inbox.issue")}
      </span>
      <span className="shrink-0 tabular-nums">{inboxItemRef(item)}</span>
      <span
        className={`flex shrink-0 items-center gap-1 ${statusMark.className}`}
      >
        <statusMark.Icon className="size-3.5" strokeWidth={1.75} />
        {status}
      </span>
      {attentionLabel ? (
        <span className="shrink-0 text-accent">{attentionLabel}</span>
      ) : null}
      {source ? <span className="min-w-0 truncate">{source}</span> : null}
      {panel ? (
        <button
          type="button"
          title={item.url ? externalActionLabel : t("inbox.detail.no_link")}
          aria-label={externalActionLabel}
          disabled={!item.url}
          onClick={() => void openUrl(item.url)}
          className={`${ACTION_PANEL_HEADER} ml-auto shrink-0 disabled:opacity-40`}
        >
          <ExternalLink className="size-3.5" strokeWidth={1.75} />
          <span className="@max-[420px]/linked:hidden">
            {externalActionLabel}
          </span>
        </button>
      ) : null}
    </div>
  );
}
