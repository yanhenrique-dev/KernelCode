import { useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { ExternalLink, GitCompare } from "../../../shared/ui/icons";
import type { GithubWorkItemLink } from "../data/linkPreview";
import {
  formatRelativeTime,
  type GithubWorkItem,
  type GithubWorkItemDetails,
} from "./UserLinkGithubModel";
import {
  labelColor,
  plainTextSummary,
  workItemStatus,
  type UserLinkGithubLoadState,
} from "./UserLinkHelpers";

export function UserLinkGithubCard({
  parsed,
  item,
  details,
  loadState,
}: {
  parsed: GithubWorkItemLink;
  item: GithubWorkItem | null;
  details: GithubWorkItemDetails | null;
  loadState: UserLinkGithubLoadState;
}) {
  const { t } = useLocale();
  const status = workItemStatus(parsed.kind, item, t);
  const summary = plainTextSummary(details?.body ?? "");
  const updated = item?.updatedAt ? formatRelativeTime(item.updatedAt) : "";
  const assignees = item?.assignees ?? [];
  const labels = item?.labels ?? [];
  const hasBranches =
    parsed.kind === "pr" && details?.baseRefName && details?.headRefName;

  return (
    <div className="min-w-0 text-left">
      <div className="flex min-w-0 items-center gap-2 text-[11px]">
        <status.Icon
          className={`size-4 shrink-0 ${status.className}`}
          aria-hidden="true"
        />
        <span className="min-w-0 truncate font-medium text-content/65">
          {parsed.repo}
        </span>
        <span className="shrink-0 text-content/35">·</span>
        <span className="shrink-0 font-mono tabular-nums text-content/50">
          #{parsed.number}
        </span>
        <span
          className={`ml-auto shrink-0 rounded-full bg-content/[0.07] px-2 py-0.5 font-medium ${status.className}`}
        >
          {status.label}
        </span>
      </div>

      {item ? (
        <>
          <h3 className="mt-2 line-clamp-2 text-[13px] font-semibold leading-[1.35] text-content">
            {item.title}
          </h3>
          {summary ? (
            <p className="mt-1.5 line-clamp-3 text-[11px] leading-[1.45] text-content/55">
              {summary}
            </p>
          ) : null}
        </>
      ) : loadState === "idle" || loadState === "loading" ? (
        <GithubWorkItemCardSkeleton />
      ) : (
        <div className="mt-2">
          <h3 className="text-[13px] font-semibold text-content">
            {parsed.kind === "pr"
              ? t("card.inbox.pr")
              : t("card.inbox.issue")} #{parsed.number}
          </h3>
          {summary ? (
            <p className="mt-1.5 line-clamp-3 text-[11px] leading-[1.45] text-content/55">
              {summary}
            </p>
          ) : (
            <p className="mt-1 text-[11px] leading-relaxed text-content/50">
              {t("card.inbox.details_unavailable")}
            </p>
          )}
        </div>
      )}

      {details?.author || updated ? (
        <div className="mt-2.5 flex min-w-0 items-center gap-1.5 text-[10px] text-content/45">
          {details?.author ? (
            <GithubPerson
              name={details.author}
              avatarUrl={details.authorAvatarUrl}
            />
          ) : null}
          {details?.author && updated ? <span aria-hidden>·</span> : null}
          {updated ? (
            <span className="shrink-0">{t("common.updated")} {updated}</span>
          ) : null}
        </div>
      ) : null}

      {hasBranches ? (
        <div className="mt-2 flex min-w-0 items-center gap-1.5 rounded-md bg-content/[0.045] px-2 py-1.5 text-[10px] text-content/50">
          <GitCompare className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate font-mono">
            {details.baseRefName} ← {details.headRefName}
          </span>
        </div>
      ) : null}

      {labels.length > 0 || assignees.length > 0 ? (
        <div className="mt-2.5 flex min-w-0 items-center gap-1.5">
          <div className="flex min-w-0 flex-1 flex-wrap gap-1">
            {labels.slice(0, 3).map((label) => (
              <span
                key={label.name}
                className="inline-flex max-w-28 items-center gap-1 rounded-full border border-content/10 bg-content/[0.035] px-1.5 py-0.5 text-[9px] text-content/55"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: labelColor(label.color) }}
                />
                <span className="truncate">{label.name}</span>
              </span>
            ))}
            {labels.length > 3 ? (
              <span className="px-1 text-[9px] text-content/35">
                +{labels.length - 3}
              </span>
            ) : null}
          </div>
          {assignees.length > 0 ? (
            <div
              className="flex shrink-0 -space-x-1"
              aria-label={t("card.inbox.assigned_to", { people: assignees.map((person) => person.login).join(", ") })}
            >
              {assignees.slice(0, 3).map((person) => (
                <GithubAvatar
                  key={person.login}
                  name={person.login}
                  avatarUrl={person.avatarUrl}
                  size={18}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-1.5 border-t border-content/[0.07] pt-2 text-[10px] text-content/35">
        <ExternalLink className="size-3" aria-hidden="true" />
        {t("card.inbox.click_chip_hint")}
      </div>
    </div>
  );
}

function GithubWorkItemCardSkeleton() {
  const { t } = useLocale();
  return (
    <div aria-label={t("card.inbox.loading_details")} className="mt-2.5 space-y-2">
      <div className="h-3 w-4/5 rounded bg-content/10 motion-safe:animate-pulse" />
      <div className="h-2 w-full rounded bg-content/[0.07] motion-safe:animate-pulse" />
      <div className="h-2 w-2/3 rounded bg-content/[0.07] motion-safe:animate-pulse" />
    </div>
  );
}

function GithubPerson({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <GithubAvatar name={name} avatarUrl={avatarUrl} size={16} />
      <span className="min-w-0 truncate font-medium text-content/55">
        {name}
      </span>
    </span>
  );
}

function GithubAvatar({
  name,
  avatarUrl,
  size,
}: {
  name: string;
  avatarUrl?: string;
  size: number;
}) {
  const [failed, setFailed] = useState(!avatarUrl);
  if (!avatarUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className="grid shrink-0 place-items-center rounded-full border border-background-base bg-content/10 font-medium text-content/50"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(8, size * 0.45),
        }}
      >
        {name.trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    <img
      src={avatarUrl}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailed(true)}
      className="shrink-0 rounded-full border border-background-base bg-content/10 object-cover"
      style={{ width: size, height: size }}
    />
  );
}
