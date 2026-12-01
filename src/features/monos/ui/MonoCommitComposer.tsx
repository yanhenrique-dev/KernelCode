import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  Check,
  ChevronDown,
  Loader,
  WandSparkles,
  X,
} from "../../../shared/ui/icons";
import { GitSyncActions } from "../../source-control/ui/GitChangesPanel";
import {
  MOD,
  openUrl,
  type GitDiffIndex,
  type GitPr,
} from "../../source-control/ui/gitPanelPlatform";

/**
 * The commit message, its generate action, the split commit button and the
 * sync/PR row. It owns only the message box and the options menu.
 */
export function MonoCommitComposer({
  index,
  pr,
  message,
  busy,
  stagedCount,
  hasRemote,
  hasOpenPr,
  onDefault,
  canCommit,
  canCommitPush,
  canCommitPushPr,
  canPublish,
  canSync,
  canCreatePr,
  onMessageChange,
  onGenerate,
  onCancelGenerate,
  onCommit,
  onSync,
  onCreatePr,
}: {
  index: GitDiffIndex | null;
  pr: GitPr | null;
  message: string;
  busy: string | null;
  stagedCount: number;
  hasRemote: boolean;
  hasOpenPr: boolean;
  onDefault: boolean;
  canCommit: boolean;
  canCommitPush: boolean;
  canCommitPushPr: boolean;
  canPublish: boolean;
  canSync: boolean;
  canCreatePr: boolean;
  onMessageChange: (message: string) => void;
  onGenerate: () => void;
  onCancelGenerate: () => void;
  onCommit: (push: boolean, createPr?: boolean) => void;
  onSync: () => void;
  onCreatePr: () => void;
}) {
  const { t } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [menuOpen]);

  useEffect(() => {
    const el = messageRef.current;
    if (!el) return;
    el.style.height = "auto";
    // The tab mounts hidden, where nothing has a height; leave it at its
    // natural size until it can be measured.
    if (el.scrollHeight === 0) return;
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [message]);

  const submit = (push: boolean, createPr = false) => {
    if (!canCommit) return;
    setMenuOpen(false);
    onCommit(push, createPr);
  };

  return (
    <div className="shrink-0 border-b border-stroke p-2">
      <div className="relative">
        <textarea
          ref={messageRef}
          rows={1}
          aria-label={t("git.commit.message_ph", { mod: MOD })}
          value={message}
          placeholder={t("git.commit.message_ph", { mod: MOD })}
          disabled={!!busy && busy !== "generate"}
          onChange={(event) => onMessageChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              (event.metaKey || event.ctrlKey) &&
              event.key === "Enter" &&
              canCommit
            ) {
              event.preventDefault();
              submit(false);
            }
          }}
          className="max-h-40 w-full resize-none overflow-y-auto rounded-md bg-content/10 py-1 pr-8 pl-2 text-[13px] leading-5 text-content outline-none placeholder:text-content/35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40"
        />
        <button
          type="button"
          aria-label={
            busy === "generate"
              ? t("git.commit.cancel_generate")
              : t("git.commit.generate")
          }
          title={
            busy === "generate"
              ? t("git.commit.cancel_generate")
              : t("git.commit.generate")
          }
          disabled={busy === "generate" ? false : !!busy || stagedCount === 0}
          onClick={() =>
            busy === "generate" ? onCancelGenerate() : onGenerate()
          }
          className="group absolute top-1 right-1 grid size-5 place-items-center rounded-md bg-content/10 text-content hover:bg-content/20 disabled:opacity-40"
        >
          {busy === "generate" ? (
            <>
              <Loader
                aria-hidden
                className="size-3.5 animate-spin group-hover:hidden motion-reduce:animate-none"
                strokeWidth={1.75}
              />
              <X
                aria-hidden
                className="hidden size-3.5 group-hover:block"
                strokeWidth={1.75}
              />
            </>
          ) : (
            <WandSparkles aria-hidden className="size-3" strokeWidth={1} />
          )}
        </button>
      </div>
      <div ref={menuRef} className="relative mt-1.5 flex">
        <button
          type="button"
          disabled={!canCommit}
          onClick={() => submit(false)}
          className={`flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-l-md text-[12px] font-medium ${
            canCommit
              ? "bg-content text-background-base"
              : "bg-content/40 text-background-base"
          }`}
        >
          {busy === "commit" || busy === "pr" ? (
            <Loader
              aria-hidden
              className="size-3.5 animate-spin motion-reduce:animate-none"
              strokeWidth={1.75}
            />
          ) : (
            <Check aria-hidden className="size-3.5" strokeWidth={2} />
          )}
          {t("git.commit.commit")}
        </button>
        <button
          type="button"
          aria-label={t("git.commit.options")}
          title={t("git.commit.options")}
          aria-expanded={menuOpen}
          disabled={!!busy || !index?.branch}
          onClick={() => setMenuOpen((open) => !open)}
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-r-md border-l border-background-base/10 ${
            canCommit
              ? "bg-content text-background-base hover:bg-content/80"
              : "bg-content/40 text-background-base hover:bg-content"
          } disabled:pointer-events-none aria-expanded:bg-content aria-expanded:text-background-base`}
        >
          <ChevronDown aria-hidden className="size-3.5" strokeWidth={2} />
        </button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label={t("git.commit.options")}
            className="absolute top-full right-0 z-30 mt-1 min-w-48 rounded-md border border-content/10 bg-background-base py-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              disabled={!canCommitPush}
              onClick={() => submit(true)}
              className="flex h-7 w-full items-center px-3 text-left text-[12px] text-content hover:bg-content/10 disabled:opacity-40"
            >
              {t("git.commit.push")}
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!canCommitPushPr}
              onClick={() => submit(true, true)}
              className="flex h-7 w-full items-center px-3 text-left text-[12px] text-content hover:bg-content/10 disabled:opacity-40"
            >
              {t("git.commit.push_pr")}
            </button>
          </div>
        ) : null}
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
          canViewPr={hasOpenPr && !!pr?.url}
          onSync={onSync}
          onCreatePr={onCreatePr}
          onViewPr={() => {
            if (pr?.url) void openUrl(pr.url);
          }}
        />
      ) : null}
    </div>
  );
}
