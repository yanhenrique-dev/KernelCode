import { useEffect, useState, useSyncExternalStore } from "react";

import { useLocale } from "../../../shared/lib/locale";
import {
  discordPresenceStatus,
  subscribeDiscordPresenceStatus,
  type DiscordPresenceStatus,
  type DiscordPresenceUser,
} from "../data/discordPresence";
import {
  discordPresenceApproval,
  discordPresenceEnabled,
  discordPresenceProject,
  loadDiscordPresenceStyle,
  saveDiscordPresenceStyle,
  subscribeDiscordPresence,
  type DiscordPresenceStyle,
} from "../model/discordPresence";
import { Group, Row, Select, Toggle } from "./controls";
import { errorMessage } from "./formatError";

const NOT_RUNNING_ERROR = /discord-not-running/i;
const ANIMATED_AVATAR_HASH = /^a_[a-f0-9]{32}$/i;
const STATIC_AVATAR_HASH = /^[a-f0-9]{32}$/i;
const NUMERIC_DISCORD_ID = /^\d+$/;
const PRESENCE_STYLES = ["working", "project", "branded"] as const;

/**
 * Discord Rich Presence settings. Off by default; the project name has its
 * own switch so choosing a project-flavoured text is not enough to share it.
 */
export function DiscordPresenceSettings() {
  const { t } = useLocale();
  const enabled = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceEnabled.load,
  );
  const includeProject = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceProject.load,
  );
  const approval = useSyncExternalStore(
    subscribeDiscordPresence,
    discordPresenceApproval.load,
  );
  const style = useSyncExternalStore(
    subscribeDiscordPresence,
    loadDiscordPresenceStyle,
  );
  const [status, setStatus] = useState<DiscordPresenceStatus | null>(null);
  const [readError, setReadError] = useState<"not-running" | "failed" | null>(
    null,
  );

  useEffect(() => {
    if (!enabled) {
      setStatus(null);
      setReadError(null);
      return;
    }
    setReadError(null);
    let alive = true;
    // A pushed transition can land before the one-time read resolves. Once it
    // does, the read is stale and must not overwrite the newer status.
    let receivedEvent = false;
    // One read for the current state; every later transition is pushed by the
    // worker, so the settings panel no longer polls a command every 3 seconds.
    void discordPresenceStatus()
      .then((next) => {
        if (alive && !receivedEvent) setStatus(next);
      })
      .catch((reason: unknown) => {
        if (!alive || receivedEvent) return;
        // Map the one known code to the human line; everything else is a
        // generic status failure, never raw IPC text.
        const text = errorMessage(reason);
        setReadError(NOT_RUNNING_ERROR.test(text) ? "not-running" : "failed");
      });
    // A failed listen (wrong runtime, event bridge down) must not leave an
    // unhandled rejection behind; the cleanup below still runs.
    const unlisten = subscribeDiscordPresenceStatus((next) => {
      if (!alive) return;
      receivedEvent = true;
      setReadError(null);
      setStatus(next);
    }).catch(() => () => {});
    return () => {
      alive = false;
      void unlisten.then((off) => off()).catch(() => {});
    };
  }, [enabled]);

  const user = enabled ? status?.user : undefined;

  const styles: { value: DiscordPresenceStyle; label: string }[] = [
    { value: "working", label: t("settings.general.discord.style.working") },
    { value: "project", label: t("settings.general.discord.style.project") },
    { value: "branded", label: t("settings.general.discord.style.branded") },
  ];

  return (
    <Group
      title={t("settings.general.discord.title")}
      description={t("settings.general.discord.description")}
    >
      {user ? (
        <DiscordIdentity user={user} connected={status?.connected ?? false} />
      ) : null}
      <Row
        id="discord-presence"
        label={t("settings.general.discord.enabled")}
        description={t("settings.general.discord.enabled_desc")}
      >
        <Toggle
          label={t("settings.general.discord.enabled")}
          on={enabled}
          onChange={discordPresenceEnabled.save}
        />
      </Row>
      {enabled ? (
        <>
          <Row
            id="discord-presence-project"
            label={t("settings.general.discord.project")}
            description={t("settings.general.discord.project_desc")}
          >
            <Toggle
              label={t("settings.general.discord.project")}
              on={includeProject}
              onChange={discordPresenceProject.save}
            />
          </Row>
          <Row
            id="discord-presence-style"
            label={t("settings.general.discord.style")}
          >
            <Select
              label={t("settings.general.discord.style")}
              value={style}
              options={styles}
              onChange={(value) => {
                const style = PRESENCE_STYLES.find((entry) => entry === value);
                if (style) saveDiscordPresenceStyle(style);
              }}
            />
          </Row>
          <Row
            id="discord-presence-approval"
            label={t("settings.general.discord.approval")}
          >
            <Toggle
              label={t("settings.general.discord.approval")}
              on={approval}
              onChange={discordPresenceApproval.save}
            />
          </Row>
          {status === null && readError === null ? (
            <p
              role="status"
              className="px-4 pb-3 text-[12px] text-amber-400/90"
            >
              {t("settings.general.discord.checking")}
            </p>
          ) : readError === "not-running" ||
            (readError === null && status?.connected === false) ? (
            <p
              role="status"
              className="px-4 pb-3 text-[12px] text-amber-400/90"
            >
              {t("settings.general.discord.waiting")}
            </p>
          ) : readError === "failed" ? (
            <p
              role="status"
              className="px-4 pb-3 text-[12px] text-amber-400/90"
            >
              {t("settings.general.discord.status_error")}
            </p>
          ) : status?.connected && status.reason ? (
            <p
              role="status"
              className="px-4 pb-3 text-[12px] text-amber-400/90"
            >
              {t("settings.general.discord.error", {
                reason: status.reason,
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </Group>
  );
}

/** The local Discord account, from the worker's READY reply over IPC. */
function DiscordIdentity({
  user,
  connected,
}: {
  user: DiscordPresenceUser;
  connected: boolean;
}) {
  const { t } = useLocale();
  const [failed, setFailed] = useState(false);
  const name = user.globalName?.trim() || user.username;
  const showHandle = user.username.toLowerCase() !== name.toLowerCase();
  const hash = user.avatar ?? "";
  // Animated avatars are a_ plus 32 hex characters and are served as GIF.
  const extension = ANIMATED_AVATAR_HASH.test(hash)
    ? "gif"
    : STATIC_AVATAR_HASH.test(hash)
      ? "png"
      : null;
  const avatar =
    extension && NUMERIC_DISCORD_ID.test(user.id)
      ? `https://cdn.discordapp.com/avatars/${user.id}/${hash}.${extension}?size=64`
      : null;
  // A failed load belongs to one avatar, not to the account slot: a new user
  // must get a fresh image rather than inheriting the previous failure.
  useEffect(() => setFailed(false), [avatar]);
  return (
    <div className="mx-4 mb-3 mt-3 flex min-w-0 items-center gap-3 rounded-lg border border-content/10 bg-content/[0.03] p-3">
      {avatar && !failed ? (
        <img
          src={avatar}
          alt=""
          width={40}
          height={40}
          className="size-10 shrink-0 rounded-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-medium text-accent"
        >
          {Array.from(name)[0]?.toUpperCase() ?? "?"}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-[13px] font-medium text-content/90">
            {name}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              connected
                ? "bg-emerald-400/15 text-emerald-300"
                : "bg-content/10 text-content/45"
            }`}
          >
            <span aria-hidden className="size-1 rounded-full bg-current" />
            {connected
              ? t("settings.general.discord.identity.connected")
              : t("settings.general.discord.identity.disconnected")}
          </span>
        </div>
        {showHandle ? (
          <span className="truncate text-[11px] text-content/45">
            @{user.username}
          </span>
        ) : null}
        <span className="truncate font-mono text-[10px] text-content/30">
          {t("settings.general.discord.identity.id", { id: user.id })}
        </span>
      </div>
    </div>
  );
}
