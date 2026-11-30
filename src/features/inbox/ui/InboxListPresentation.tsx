import { useLocale } from "../../../shared/lib/locale";
import { projectName } from "../../../shared/lib/paths";
import {
  formatRelativeTime,
  gitlabAttentionLabel,
  inboxItemRef,
  type InboxItem,
} from "../model/githubTasks";
import { INBOX_SOURCE_LABELS, type InboxSource } from "../model/inboxFilters";
import { inboxStatusMark } from "../model/inboxStatusMark";
import { InboxProviderMark } from "./InboxProviderMark";
import { InboxLabel } from "./InboxPresentation";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { MessageMultiple } from "../../../shared/ui/icons";

export function InboxSourceTab({
  source,
  selected,
  unseen,
  error,
  onSelect,
}: {
  source: InboxSource;
  selected: boolean;
  unseen: boolean;
  error?: string;
  onSelect: (source: InboxSource) => void;
}) {
  const { t } = useLocale();
  const label = INBOX_SOURCE_LABELS[source];
  const status = [
    unseen ? t("inbox.list.unseen") : "",
    error ? t("inbox.list.source_error") : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={status ? `${label}, ${status}` : undefined}
      onClick={() => onSelect(source)}
      className={`flex h-6 min-w-0 flex-1 items-center justify-center rounded-md px-2 text-[12px] leading-none ${
        selected
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/5 hover:text-content"
      }`}
    >
      <span className="flex items-center gap-1.5">
        <InboxProviderMark
          provider={source}
          className="block size-3.5 shrink-0"
        />
        <span className="leading-none">{label}</span>
        {error ? (
          <span
            aria-hidden
            title={error}
            className="size-1.5 shrink-0 rounded-full bg-rose-400"
          />
        ) : unseen ? (
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full bg-accent"
          />
        ) : null}
      </span>
    </button>
  );
}

export function InboxDetailTab({
  label,
  count,
  selected,
  onSelect,
}: {
  label: string;
  count?: number;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className={`relative flex h-9 items-center text-[12px] leading-none ${
        selected ? "text-content" : "text-content/50 hover:text-content"
      }`}
    >
      {label}
      {count ? (
        <span className="ml-1.5 rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] tabular-nums text-content/60">
          {count}
        </span>
      ) : null}
      {selected ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-content" />
      ) : null}
    </button>
  );
}

export function InboxCard({
  item,
  active,
  unseen,
  logoPath,
  mascotName,
  mascotColor,
  relatedSessionCount,
  onSelect,
}: {
  item: InboxItem;
  active: boolean;
  unseen: boolean;
  logoPath: string | null;
  mascotName: string | null;
  mascotColor: string;
  relatedSessionCount: number;
  onSelect: () => void;
}) {
  const { t } = useLocale();
  const status = inboxStatusMark(item, t);
  const kindLabel =
    item.kind === "pr"
      ? item.provider === "gitlab"
        ? t("card.inbox.mr")
        : t("card.inbox.pr")
      : t("card.inbox.issue");
  const time = formatRelativeTime(item.updatedAt);
  const name = projectName(item.projectPath);
  const tracker = item.provider === "linear" || item.provider === "jira";
  const source = tracker ? item.teamName || item.repo : item.repo || name;
  const attentionLabel =
    item.provider === "gitlab" || item.provider === "azuredevops"
      ? gitlabAttentionLabel(item.attentionReason ?? "", t)
      : "";
  const unseenSuffix = unseen ? t("inbox.card.new_suffix") : "";
  const relatedAria =
    relatedSessionCount > 0
      ? t(
          relatedSessionCount === 1
            ? "inbox.card.related_aria_one"
            : "inbox.card.related_aria_other",
          { count: relatedSessionCount },
        )
      : "";

  return (
    <button
      type="button"
      title={item.title}
      aria-current={active ? "true" : undefined}
      aria-label={`${status.label} ${kindLabel.toLowerCase()} ${inboxItemRef(
        item,
      )}: ${item.title}${attentionLabel ? `, ${attentionLabel}` : ""}${unseenSuffix}${relatedAria ? `, ${relatedAria}` : ""}`}
      onClick={onSelect}
      className={`flex w-full flex-col rounded-md border px-2.5 py-2 text-left ${
        active
          ? "border-transparent bg-selection text-content"
          : "border-transparent text-content/80 hover:bg-content/5 hover:text-content"
      }`}
    >
      <span className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <InboxProviderMark
            provider={item.provider}
            className="size-3.5 shrink-0"
          />
          <status.Icon
            className={`size-3 shrink-0 ${status.className}`}
            strokeWidth={1.75}
          />
          <span className="min-w-0 truncate text-[11px] text-content/50">
            {kindLabel} · {inboxItemRef(item)}
            {attentionLabel ? ` · ${attentionLabel}` : ""}
          </span>
        </span>
        {relatedSessionCount > 0 || time || unseen ? (
          <span className="flex shrink-0 items-center gap-1.5">
            {relatedSessionCount > 0 ? (
              <span
                title={relatedAria}
                className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-accent"
              >
                <MessageMultiple className="size-3" strokeWidth={1.75} />
                {relatedSessionCount}
              </span>
            ) : null}
            {time ? (
              <span className="text-[11px] tabular-nums text-content/45">
                {time}
              </span>
            ) : null}
            {unseen ? (
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="mt-1 line-clamp-1 text-[13px] font-semibold leading-snug text-content">
        {item.title}
      </span>
      <span className="mt-1 flex min-w-0 items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-content/45">
          {tracker || !item.projectPath ? null : logoPath ? (
            <ProjectLogoIcon
              path={logoPath}
              className="size-3.5 shrink-0 rounded-sm"
              imageClassName="size-3.5"
            />
          ) : (
            <ProjectMascot
              project={name}
              color={mascotColor}
              name={mascotName}
              className="size-4 shrink-0"
            />
          )}
          <span className="min-w-0 truncate">{source}</span>
        </span>
        {item.labels.length > 0 ? (
          <span className="flex min-w-0 shrink-0 items-center gap-1">
            {item.labels.slice(0, 2).map((label) => (
              <InboxLabel key={label.name} label={label} compact />
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}
