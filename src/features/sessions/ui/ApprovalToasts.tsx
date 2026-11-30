import { CircleAlert } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { allowsProjectNotification } from "../../notifications/model/notificationPreferences";
import { knownNotificationProject } from "../../notifications/model/notificationProjects";
import { useProjectNotificationPreferences } from "../../notifications/hooks/useProjectNotificationPreferences";
import type { ApprovalDecision } from "../../../integrations/harness";
import type { PendingApprovalNotice } from "../../notifications/model/approvalToast";
import { LAYER } from "../../../shared/lib/layers";
import { useTopChromeInset } from "../../../shared/lib/topChromeInset";
import {
  HARNESS_TITLE,
  sessionDisplayTitle,
  type Session,
} from "../model/session";
import { HarnessIcon } from "./HarnessIcon";

type Notice = PendingApprovalNotice & { session: Session };

/** How long a removed notice stays mounted for the fade-out. */
const TOAST_EXIT_MS = 140;

const noticeKey = (notice: Notice) =>
  `${notice.sessionId}:${notice.kind}:${notice.requestId}`;

type Props = {
  notices: Notice[];
  topOffset?: number;
  onFocusSession: (sessionId: string) => void;
  onApproval: (
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
  ) => void;
};

export function ApprovalToasts({
  notices,
  onFocusSession,
  onApproval,
  topOffset = 12,
}: Props) {
  const topInset = useTopChromeInset();
  useProjectNotificationPreferences();
  // The parent unmounts a handled notice right away, so this list keeps the
  // removed ones mounted for their fade-out before they leave the DOM.
  const shown = useRef(new Map<string, Notice>());
  const slotsOrder = useRef<string[]>([]);
  const prevLive = useRef<Notice[]>([]);
  const timers = useRef(new Map<string, number>());
  const [leaving, setLeaving] = useState(() => new Map<string, Notice>());
  const leavingRef = useRef(leaving);

  useEffect(() => {
    const live = new Map(notices.map((notice) => [noticeKey(notice), notice]));
    const dropped: Notice[] = [];
    for (const notice of prevLive.current) {
      // Only toasts that were actually on screen get the exit fade; a notice
      // that was suppressed the whole time never shows'.
      if (live.has(noticeKey(notice))) continue;
      if (shown.current.has(noticeKey(notice))) dropped.push(notice);
    }
    prevLive.current = notices;
    if (dropped.length === 0) return;

    const next = new Map(leavingRef.current);
    for (const notice of dropped) next.set(noticeKey(notice), notice);
    leavingRef.current = next;
    setLeaving(next);
    for (const notice of dropped) {
      const key = noticeKey(notice);
      shown.current.delete(key);
      timers.current.set(
        key,
        window.setTimeout(() => {
          timers.current.delete(key);
          const remaining = new Map(leavingRef.current);
          remaining.delete(key);
          leavingRef.current = remaining;
          setLeaving(remaining);
        }, TOAST_EXIT_MS),
      );
    }
  }, [notices]);

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
    },
    [],
  );

  const reportShown = useCallback((key: string, notice: Notice) => {
    shown.current.set(key, notice);
  }, []);

  // Render each card from its own slot so removing one does not reshuffle the
  // stack while a sibling fades out.
  const slots: Array<{ key: string; notice: Notice; out: boolean }> = [];
  const live = new Map(notices.map((notice) => [noticeKey(notice), notice]));
  const used = new Set<string>();
  const take = (key: string, notice: Notice, out: boolean) => {
    slots.push({ key, notice, out });
    used.add(key);
  };
  for (const key of slotsOrder.current) {
    if (live.has(key)) take(key, live.get(key)!, false);
    else if (leaving.has(key)) take(key, leaving.get(key)!, true);
  }
  for (const [key, notice] of leaving)
    if (!used.has(key)) take(key, notice, true);
  for (const [key, notice] of live)
    if (!used.has(key)) take(key, notice, false);
  slotsOrder.current = slots.map((entry) => entry.key);

  // Keep the live region mounted even with no toasts: a screen reader only
  // announces content added to a region it already knows about. An empty
  // pointer-events-none container has no visual presence.
  return createPortal(
    <div
      aria-live="polite"
      style={{ zIndex: LAYER.toast, top: topInset + topOffset }}
      className="pointer-events-none fixed right-3 flex w-[min(360px,calc(100vw-24px))] flex-col gap-2"
    >
      {slots.map(({ key, notice, out }) => (
        <ProjectApprovalToast
          key={key}
          leaving={out}
          onShown={out ? undefined : reportShown}
          notice={notice}
          onFocusSession={onFocusSession}
          onApproval={onApproval}
        />
      ))}
    </div>,
    document.body,
  );
}

function ProjectApprovalToast({
  notice,
  leaving = false,
  onShown,
  onFocusSession,
  onApproval,
}: {
  notice: Notice;
  leaving?: boolean;
  onShown?: (key: string, notice: Notice) => void;
  onFocusSession: Props["onFocusSession"];
  onApproval: Props["onApproval"];
}) {
  const path = notice.session.cwd;
  // The keyed gate stays mounted even while hidden. Resuming notifications
  // must not turn a pending request into a new popup.
  const [occurredAt] = useState(Date.now);
  const project = knownNotificationProject(path);
  const allowed =
    !!project &&
    allowsProjectNotification({
      projectId: project.id,
      category: "agentInput",
      occurredAt,
    });
  useEffect(() => {
    if (!leaving && allowed) onShown?.(noticeKey(notice), notice);
  }, [allowed, leaving, notice, onShown]);
  // A leaving card skips the gate: it goes out even if the project was
  // muted in the meantime.
  if (!allowed && !leaving) return null;
  return (
    <ApprovalToastCard
      notice={notice}
      leaving={leaving}
      onFocusSession={onFocusSession}
      onApproval={onApproval}
    />
  );
}

function ApprovalToastCard({
  notice,
  leaving = false,
  onFocusSession,
  onApproval,
}: {
  notice: Notice;
  leaving?: boolean;
  onFocusSession: (sessionId: string) => void;
  onApproval: Props["onApproval"];
}) {
  const { t } = useLocale();
  const { session, label, requestId } = notice;
  const title = sessionDisplayTitle(session.title, session.harness, t);
  const harness = HARNESS_TITLE[session.harness];

  const openSession = () => onFocusSession(session.id);

  return (
    <article
      className={`approval-toast overflow-hidden rounded-xl border border-content/20 border-dashed bg-content/10 shadow-xl backdrop-blur-xl ${leaving ? "approval-toast-out pointer-events-none" : "pointer-events-auto"}`}
      role="status"
    >
      <button
        type="button"
        onClick={openSession}
        className="flex w-full flex-col gap-2 px-3.5 py-3 text-left hover:bg-content/5"
      >
        <span className="flex items-center gap-2">
          <HarnessIcon harness={session.harness} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug text-content">
            {title}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-amber-400">
            <CircleAlert aria-hidden className="size-3.5" strokeWidth={1.75} />
            <span>
              {notice.kind === "question"
                ? t("approval.kind.question")
                : t("approval.kind.approval")}
            </span>
          </span>
        </span>
        <span className="line-clamp-3 text-[12px] leading-relaxed text-content/70">
          {label}
        </span>
        <span className="text-[11px] text-content/40">{harness}</span>
      </button>
      {notice.kind === "question" ? null : (
        <div className="flex gap-2 border-t border-stroke px-3.5 py-2.5">
          <button
            type="button"
            className="flex-1 rounded-md bg-content px-2.5 py-1 text-[11px] font-medium text-background-base hover:bg-content/80"
            onClick={() => onApproval(session.id, requestId, "allow")}
          >
            {t("transcript.allow")}
          </button>
          <button
            type="button"
            className="flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/70 hover:bg-content/20"
            onClick={() => onApproval(session.id, requestId, "always")}
          >
            {t("transcript.allow_always")}
          </button>
          <button
            type="button"
            className="flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/70 hover:bg-content/20"
            onClick={() => onApproval(session.id, requestId, "deny")}
          >
            {t("transcript.deny")}
          </button>
        </div>
      )}
    </article>
  );
}
