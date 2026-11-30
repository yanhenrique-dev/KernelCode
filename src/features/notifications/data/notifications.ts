import { invoke } from "../../../platform/tauri/invoke";
import {
  HARNESS_TITLE,
  sessionDisplayTitle,
  type Session,
} from "../../sessions/model/session";
import { loadSoundsEnabled, playCue } from "../../settings/model/sounds";
import {
  allowsProjectNotification,
  type NotificationSubject,
} from "../model/notificationPreferences";
import { monoReplyText } from "../../monos/model/monoReaction";
import { knownNotificationProject } from "../model/notificationProjects";
import {
  t as tStatic,
  loadLocale,
  type Translate,
} from "../../../shared/lib/locale";
import { readFlag, writeFlag } from "../../../shared/lib/storage";

const trNow: Translate = (key, vars) => tStatic(loadLocale(), key, vars);

const KEY = "kernelcode.notifications";

/** Off until the user opts in; enabling asks the OS for permission. */
export const NOTIFICATIONS_DEFAULT = false;

export const NOTIFICATIONS_CHANGE_EVENT = "kernelcode:notifications-change";

/** Rust emits this with the session id when a notification is clicked. */
export { NOTIFICATION_CLICK_EVENT } from "../../../shared/lib/tauriEvents";

export type NotificationPermission =
  "prompt" | "granted" | "denied" | "unsupported";

export function subscribeNotificationsEnabled(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) onStoreChange();
  };
  window.addEventListener(NOTIFICATIONS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(NOTIFICATIONS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function loadNotificationsEnabled(): boolean {
  return readFlag(KEY) ?? NOTIFICATIONS_DEFAULT;
}

export function saveNotificationsEnabled(value: boolean): void {
  writeFlag(KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(NOTIFICATIONS_CHANGE_EVENT, { detail: value }),
  );
}

let permission: NotificationPermission = "prompt";

/** Last permission the OS reported; refreshed by the probes below. */
export function cachedNotificationPermission(): NotificationPermission {
  return permission;
}

export async function probeNotificationPermission(): Promise<NotificationPermission> {
  try {
    permission = await invoke<NotificationPermission>(
      "notification_permission",
    );
  } catch {
    permission = "unsupported";
  }
  return permission;
}

/** Shows the OS prompt when undecided; otherwise reports the current state. */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  try {
    permission = await invoke<NotificationPermission>(
      "request_notification_permission",
    );
  } catch {
    permission = "unsupported";
  }
  return permission;
}

/**
 * Tracked from Tauri's focus event rather than `document.hasFocus()`, which
 * WebKit keeps reporting true after the window drops to the background.
 */
let windowFocused =
  typeof document !== "undefined" ? document.hasFocus() : true;

export function setWindowFocused(focused: boolean): void {
  windowFocused = focused;
  // CSS freezes the paint-heavy shimmer off the same signal. React state here
  // would re-render the whole tree on every alt-tab.
  if (typeof document !== "undefined")
    document.documentElement.dataset.windowFocused = String(focused);
}

/**
 * A banner only earns its place while the user is looking elsewhere: another
 * app, or another session. The transcript already shows the change on the
 * session that is on screen.
 */
export function shouldNotify({
  enabled,
  permission,
  windowFocused,
  sessionVisible,
}: {
  enabled: boolean;
  permission: NotificationPermission;
  windowFocused: boolean;
  sessionVisible: boolean;
}): boolean {
  if (!enabled || (windowFocused && sessionVisible)) return false;
  return permission === "granted" || permission === "prompt";
}

export type InputNotificationEvent = {
  kind: "approval" | "question";
  requestId: number;
};
export type NotificationEvent = "finished" | InputNotificationEvent;

type PendingInputNotification = {
  session: Session;
  event: InputNotificationEvent;
};

/** Track each request, including a new request in an already-waiting session. */
export function pendingInputNotifications(
  sessions: readonly Session[],
): Map<string, PendingInputNotification> {
  const pending = new Map<string, PendingInputNotification>();
  for (const session of sessions) {
    // A worker answers to its lead: the lead's approval path shows the same
    // decision, so a second OS banner for the worker is noise the user cannot
    // act on. approvalToast already skips these sessions.
    if (session.inboxAsk || session.orchestrationLeadId) continue;
    for (const block of session.blocks) {
      if (block.approval && !block.approval.decided) {
        pending.set(
          JSON.stringify([session.id, "approval", block.approval.requestId]),
          {
            session,
            event: { kind: "approval", requestId: block.approval.requestId },
          },
        );
      }
    }
    if (session.pendingQuestion) {
      pending.set(
        JSON.stringify([
          session.id,
          "question",
          session.pendingQuestion.requestId,
        ]),
        {
          session,
          event: {
            kind: "question",
            requestId: session.pendingQuestion.requestId,
          },
        },
      );
    }
  }
  return pending;
}

/** App name, then the session title, then the reply itself. */
export type NotificationText = {
  title: string;
  subtitle: string;
  body: string;
};

const BODY_MAX = 240;

export function notificationText(
  session: Session,
  event: NotificationEvent,
): NotificationText {
  const title = "KernelCode";
  const subtitle = sessionDisplayTitle(session.title, session.harness, trNow);
  const harness = HARNESS_TITLE[session.harness];
  if (event !== "finished") {
    if (event.kind === "question") {
      const question =
        session.pendingQuestion?.requestId === event.requestId
          ? session.pendingQuestion
          : undefined;
      const prompt = question?.title || question?.questions[0]?.prompt;
      return {
        title,
        subtitle,
        body: clip(prompt || trNow("notifications.body.question", { harness })),
      };
    }
    const pending = session.blocks.find(
      (block) =>
        block.approval?.requestId === event.requestId &&
        !block.approval.decided,
    );
    const what = pending?.tool?.title || pending?.text;
    return {
      title,
      subtitle,
      body: clip(
        what
          ? trNow("notifications.body.approval", { what })
          : trNow("notifications.body.needs_approval", { harness }),
      ),
    };
  }
  const reply = [...session.blocks]
    .reverse()
    .find((block) => block.role === "assistant" && block.text.trim());
  return {
    title,
    subtitle,
    body: clip(
      (reply && monoReplyText(reply.text)) ||
        trNow("notifications.body.finished", { harness }),
    ),
  };
}

/** First paragraph, whitespace collapsed; the notification host truncates the rest. */
function clip(text: string): string {
  const paragraph =
    text
      .split(/\n\s*\n/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .find((part) => part.length > 0) ?? "";
  return paragraph.length > BODY_MAX
    ? `${paragraph.slice(0, BODY_MAX - 1)}…`
    : paragraph;
}

/**
 * Sends the banner when policy allows. Resolves true once the OS accepted it
 * so callers can skip the in-app cue: the OS sound stands in for it. A
 * rejected dispatch resolves false so the cue still plays.
 */
export async function notifySession(
  session: Session,
  event: NotificationEvent,
  sessionVisible: boolean,
): Promise<boolean> {
  if (session.inboxAsk) return false;
  const occurredAt = Date.now();
  const project = knownNotificationProject(session.cwd);
  if (!project) return false;
  const { sent } = await notifyProjectSession(session, event, sessionVisible, {
    projectId: project.id,
    category: event === "finished" ? "agentFinished" : "agentInput",
    occurredAt,
  });
  return sent;
}

export function announceSessionFinished(
  session: Session,
  sessionVisible: boolean,
): Promise<void> {
  return announceSession(session, "finished", sessionVisible);
}

export function announceSessionInput(
  session: Session,
  event: InputNotificationEvent,
  sessionVisible: boolean,
): Promise<void> {
  return announceSession(session, event, sessionVisible);
}

/** One policy decision covers both the OS banner and its in-app sound fallback. */
async function announceSession(
  session: Session,
  event: NotificationEvent,
  sessionVisible: boolean,
): Promise<void> {
  if (session.inboxAsk) return;
  const occurredAt = Date.now();
  const project = knownNotificationProject(session.cwd);
  if (!project) return;
  const finished = event === "finished";
  const subject: NotificationSubject = {
    projectId: project.id,
    category: finished ? "agentFinished" : "agentInput",
    occurredAt,
  };
  const { sent, soundHandled, suppressed } = await notifyProjectSession(
    session,
    event,
    sessionVisible,
    subject,
  );
  // Policy suppressions are intentional silence. Only a failed delivery, or
  // a banner whose server left the sound to us, falls back to the app cue.
  if (!suppressed && (!sent || !soundHandled))
    playCue(finished ? "turnFinished" : "inputRequested", subject);
}

type Delivery = { sent: boolean; soundHandled: boolean; suppressed: boolean };

/** Skips the focus and project policy: the banner itself is the feedback. */
export function sendTestNotification(
  title: string,
  subtitle: string,
  body: string,
): Promise<boolean | undefined> {
  return invoke<boolean | undefined>("show_notification", {
    sessionId: "test-notification",
    title,
    subtitle,
    body,
    sound: loadSoundsEnabled(),
    kind: "finished",
  });
}

async function notifyProjectSession(
  session: Session,
  event: NotificationEvent,
  sessionVisible: boolean,
  subject: NotificationSubject,
): Promise<Delivery> {
  if (!allowsProjectNotification(subject))
    return { sent: false, soundHandled: false, suppressed: true };
  const decision = shouldNotify({
    enabled: loadNotificationsEnabled(),
    permission,
    windowFocused,
    sessionVisible,
  });
  if (!decision) {
    // A denied or unavailable OS permission is a failed delivery, not a
    // policy choice: the app cue is the only feedback left in that case.
    const fallback = permission === "denied" || permission === "unsupported";
    return {
      sent: false,
      soundHandled: false,
      suppressed: !fallback,
    };
  }
  const { title, subtitle, body } = notificationText(session, event);
  try {
    const soundHandled = await invoke<boolean | undefined>("show_notification", {
      sessionId: session.id,
      title,
      subtitle,
      body,
      sound: loadSoundsEnabled(),
      kind: event === "finished" ? "finished" : "input",
    });
    // Older backends returned nothing; they handled sound themselves.
    return {
      sent: true,
      soundHandled: soundHandled ?? true,
      suppressed: false,
    };
  } catch {
    return { sent: false, soundHandled: false, suppressed: false };
  }
}
