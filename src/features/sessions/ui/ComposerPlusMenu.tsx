import {
  AiIdea,
  Check,
  CircleDashed,
  CircleDot,
  CursorMagicSelection,
  FilePlus,
  Share,
} from "../../../shared/ui/icons";
import { useRef } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { ScrollPill } from "../../../shared/ui/ScrollPill";
import { HARNESS_TITLE, type HarnessId } from "../model/session";

type Props = {
  anchor: { current: HTMLDivElement | null };
  open: boolean;
  onDismiss: () => void;
  attachmentsSupported: boolean;
  remote: boolean;
  remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
  harness: HarnessId;
  planActive: boolean;
  goalActive: boolean;
  operatorActive: boolean;
  orchestrationActive: boolean;
  draftActive: boolean;
  hasGoalSkill: boolean;
  hideTopBar: boolean;
  showDraft: boolean;
  /** Override the available height when the caller knows it (tests, docks). */
  maxHeight?: number;
  onUpload: () => void;
  onTogglePlan: () => void;
  onToggleGoal: () => void;
  onToggleOperator: () => void;
  onToggleOrchestrator: () => void;
  onToggleDraft: () => void;
};

/** The `+` menu: attachments and the composer's exclusive run modes. */
export function ComposerPlusMenu({
  anchor,
  open,
  onDismiss,
  attachmentsSupported,
  remote,
  remoteFeatures,
  harness,
  planActive,
  goalActive,
  operatorActive,
  orchestrationActive,
  draftActive,
  hasGoalSkill,
  hideTopBar,
  showDraft,
  maxHeight = 320,
  onUpload,
  onTogglePlan,
  onToggleGoal,
  onToggleOperator,
  onToggleOrchestrator,
  onToggleDraft,
}: Props) {
  const { t } = useLocale();
  const scrollRef = useRef<HTMLDivElement>(null);
  if (!open) return null;

  return (
    <Popover
      anchor={anchor}
      side="top"
      align="start"
      width={250}
      onDismiss={onDismiss}
      data-composer-plus
      maxHeight={maxHeight}
      className="flex max-h-[inherit] flex-col p-1.5"
    >
      <p className="shrink-0 px-2 pb-1 pt-0.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
        {t("composer.plus_title")}
      </p>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-none scrollbar-none"
        >
      <button
        type="button"
        disabled={!attachmentsSupported}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onUpload}
        className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <FilePlus aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0">
          <span className="block text-[13px]">{t("composer.upload")}</span>
          <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
            {attachmentsSupported
              ? t("composer.attach_ok")
              : remote && !remoteFeatures?.attachments
                ? t("composer.attach_remote_host")
                : t("composer.attach_no", {
                    harness: HARNESS_TITLE[harness],
                  })}
          </span>
        </span>
      </button>
      {!remote || remoteFeatures?.plan ? (
        <button
          type="button"
          aria-pressed={planActive}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onTogglePlan}
          className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
        >
          <AiIdea aria-hidden className="mt-0.5 size-4 shrink-0 text-yellow-300/80" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">{t("composer.plan_item")}</span>
            <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
              {t("composer.plan_desc")}
            </span>
          </span>
          {planActive ? (
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent" />
          ) : null}
        </button>
      ) : null}
      {hasGoalSkill && !remote ? (
        <button
          type="button"
          aria-pressed={goalActive}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleGoal}
          className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
        >
          <CircleDot aria-hidden className="mt-0.5 size-4 shrink-0 text-skill" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">{t("composer.goal")}</span>
            <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
              {t("composer.goal_objective_desc")}
            </span>
          </span>
          {goalActive ? (
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-skill" />
          ) : null}
        </button>
      ) : null}
      {!remote ? (
        <button
          type="button"
          aria-pressed={operatorActive}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleOperator}
          className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
        >
          <CursorMagicSelection aria-hidden className="mt-0.5 size-4 shrink-0 text-sky-300/80" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">
              {t("composer.operator_item")}
            </span>
            <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
              {t("composer.operator_desc")}
            </span>
          </span>
          {operatorActive ? (
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-sky-300/80" />
          ) : null}
        </button>
      ) : null}
      {!remote && !hideTopBar ? (
        <button
          type="button"
          aria-pressed={orchestrationActive}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleOrchestrator}
          className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
        >
          <Share aria-hidden className="mt-0.5 size-4 shrink-0 text-fuchsia-300/65" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="text-[13px]">{t("composer.orch_item")}</span>
              <span className="rounded-full bg-fuchsia-300/10 px-1.5 py-0.5 text-[9px] font-medium leading-none tracking-wide text-fuchsia-200/55 mb-px">
                v1
              </span>
            </span>
            <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
              {t("composer.orch_desc")}
            </span>
          </span>
          {orchestrationActive ? (
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fuchsia-300/80" />
          ) : null}
        </button>
      ) : null}
      {showDraft ? (
        <button
          type="button"
          aria-pressed={draftActive}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleDraft}
          className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
        >
          <CircleDashed aria-hidden className="mt-0.5 size-4 shrink-0 text-content/60" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px]">
              {t("composer.pill_draft")}
            </span>
            <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
              {t("composer.draft_desc")}
            </span>
          </span>
          {draftActive ? (
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent" />
          ) : null}
        </button>
      ) : null}
        </div>
        <ScrollPill targetRef={scrollRef} />
      </div>
    </Popover>
  );
}
