import { useRef } from "react";
import { Check, ChevronDown, Loader, WandSparkles, X } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { useLocale } from "../../../shared/lib/locale";
import type { HarnessId } from "../../sessions/model/session";
import {
  gitCommit,
  gitPush,
  openUrl,
  type GitDiffIndex,
  type GitPr,
} from "./gitPanelPlatform";
import { confirmNative, reportGitError } from "./gitPanelSupport";
import { GitSyncActions } from "./GitSyncActions";
import { useCommitDraft } from "./useCommitDraft";
import { useGitSyncActions } from "./useGitSyncActions";

export function CommitComposer({
  cwd,
  enabled,
  textHarness,
  index,
  stagedCount,
  busy,
  setBusy,
  pr,
  reloadPr,
  onMutated,
}: {
  cwd: string;
  enabled: boolean;
  textHarness?: HarnessId;
  index: GitDiffIndex | null;
  stagedCount: number;
  busy: string | null;
  setBusy: (value: string | null) => void;
  pr: GitPr | null;
  reloadPr: () => void;
  onMutated: (paths?: string[]) => void;
}) {
  const { t } = useLocale();
  const menuRef = useRef<HTMLDivElement>(null);
  const draft = useCommitDraft({
    cwd,
    enabled,
    textHarness,
    index,
    stagedCount,
    busy,
    setBusy,
  });
  const syncActions = useGitSyncActions({
    cwd,
    index,
    pr,
    textHarness,
    setBusy,
    reloadPr,
    onMutated,
  });
  const {
    message,
    setMessage,
    amend,
    setAmendTarget,
    menuOpen,
    setMenuOpen,
    messageRef,
    canGenerate,
    canCommit,
    canEditMessage,
    canOpenMenu,
    messageLabel,
    generate,
    cancelGenerate,
    toggleAmend,
  } = draft;
  const {
    hasRemote,
    hasOpenPr,
    onDefault,
    diverged,
    canCreatePr,
    canViewPr,
    canPublish,
    canSync,
    recordPrActivity,
    confirmDefault,
    sync,
    createPr,
    openCreatedPr,
  } = syncActions;
  const canCommitPush =
    canCommit && hasRemote && !diverged && (!amend || !index?.headPushed);
  const canCommitPushPr = canCommitPush && !hasOpenPr && !onDefault;

  const confirmAmend = async () => {
    if (!amend || !index?.headPushed) return true;
    return confirmNative(
      t("git.confirm.amend_pushed"),
      t("git.confirm.amend_label"),
    );
  };

  const commit = async (push: boolean, createPr: boolean) => {
    if (!canCommit) return;
    if (
      (push || createPr) &&
      !(await confirmDefault(createPr ? "pr" : "push"))
    ) {
      return;
    }
    if (!(await confirmAmend())) return;
    setBusy(createPr ? "pr" : "commit");
    setMenuOpen(false);
    try {
      await gitCommit(cwd, message, amend);
      if (push || createPr) {
        await gitPush(cwd);
        recordPrActivity();
      }
      setMessage("");
      setAmendTarget(null);
      onMutated();
      if (createPr) {
        await openCreatedPr();
        reloadPr();
      }
    } catch (error) {
      reportGitError(error);
      onMutated();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="shrink-0 border-b border-stroke p-2">
      <div className="relative">
        <textarea
          ref={messageRef}
          rows={1}
          value={message}
          placeholder={messageLabel}
          aria-label={messageLabel}
          disabled={!canEditMessage}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (
              (event.metaKey || event.ctrlKey) &&
              event.key === "Enter" &&
              canCommit
            ) {
              event.preventDefault();
              void commit(false, false);
            }
          }}
          className="max-h-40 w-full resize-none overflow-y-auto rounded-md bg-content/10 py-1 pr-8 pl-2 text-[13px] leading-5 text-content outline-none placeholder:text-content/35 disabled:opacity-40"
        />
        <button
          type="button"
          title={
            busy === "generate"
              ? t("git.commit.cancel_generate")
              : t("git.commit.generate")
          }
          aria-label={
            busy === "generate"
              ? t("git.commit.cancel_generate")
              : t("git.commit.generate")
          }
          disabled={busy !== "generate" && !canGenerate}
          onClick={() =>
            busy === "generate" ? cancelGenerate() : void generate()
          }
          className="group absolute top-1 right-1 grid size-5 place-items-center rounded-md bg-content/10 text-content hover:bg-content/20 hover:text-content disabled:opacity-40"
        >
          {busy === "generate" ? (
            <>
              <Loader
                className="size-3.5 animate-spin motion-reduce:animate-none group-hover:hidden group-focus-visible:hidden"
                strokeWidth={1.75}
              />
              <X
                className="hidden size-3.5 group-hover:block group-focus-visible:block"
                strokeWidth={1.75}
              />
            </>
          ) : (
            <WandSparkles className="size-3" strokeWidth={1} />
          )}
        </button>
      </div>
      <div ref={menuRef} className="relative mt-1.5 flex">
        <button
          type="button"
          disabled={!canCommit}
          onClick={() => void commit(false, false)}
          className={`flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-l-md text-[12px] font-medium ${
            canCommit
              ? "bg-content text-background-base"
              : "bg-content/40 text-background-base"
          }`}
        >
          <Check className="size-3.5" strokeWidth={2} />
          {amend ? t("git.commit.amend") : t("git.commit.commit")}
        </button>

        <button
          type="button"
          title={t("git.commit.options")}
          aria-label={t("git.commit.options")}
          aria-expanded={menuOpen}
          disabled={!canOpenMenu}
          onClick={() => setMenuOpen((open) => !open)}
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-r-md border-l border-background-base/10 ${
            canCommit
              ? "bg-content text-background-base hover:bg-content/80"
              : "bg-content/40 text-background-base hover:bg-content"
          } disabled:pointer-events-none aria-expanded:bg-content aria-expanded:text-background-base`}
        >
          <ChevronDown className="size-3.5" strokeWidth={2} />
        </button>
        <Popover
          open={menuOpen}
          anchor={menuRef}
          align="end"
          onDismiss={() => setMenuOpen(false)}
          role="menu"
          aria-label={t("git.commit.options")}
          className="min-w-48 p-1"
        >
          <button
            type="button"
            role="menuitem"
            disabled={!canCommitPush}
            onClick={() => void commit(true, false)}
            className="flex h-7 w-full items-center rounded-lg px-2 text-left text-[12px] text-content hover:bg-content/10 disabled:opacity-40"
          >
            {t("git.commit.push")}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canCommitPushPr}
            onClick={() => void commit(true, true)}
            className="flex h-7 w-full items-center rounded-lg px-2 text-left text-[12px] text-content hover:bg-content/10 disabled:opacity-40"
          >
            {t("git.commit.push_pr")}
          </button>
          <div className="mx-1 my-1 border-t border-content/10" />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={amend}
            onClick={() => void toggleAmend()}
            className="flex h-7 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-[12px] text-content hover:bg-content/10"
          >
            {t("git.commit.amend_last")}
            <span className="grid size-3.5 shrink-0 place-items-center">
              {amend ? (
                <Check className="size-3.5" strokeWidth={2} />
              ) : null}
            </span>
          </button>
        </Popover>
      </div>
      {index ? (
        <GitSyncActions
          index={index}
          pr={pr}
          busy={busy}
          hasRemote={hasRemote}
          hasOpenPr={hasOpenPr}
          onDefault={onDefault}
          canSync={canSync}
          canPublish={canPublish}
          canCreatePr={canCreatePr}
          canViewPr={canViewPr}
          onSync={() => void sync()}
          onCreatePr={() => void createPr()}
          onViewPr={() => {
            if (pr?.url) void openUrl(pr.url);
          }}
        />
      ) : null}
    </div>
  );
}
