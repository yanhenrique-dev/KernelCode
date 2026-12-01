import { useCallback, useEffect, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Check } from "../../../shared/ui/icons";
import { clearInboxCache } from "../../inbox/model/githubTasks";
import {
  disconnectLinear,
  LINEAR_CHANGE_EVENT,
  linearConnected,
  listLinearTeams,
  loadHiddenLinearTeamIds,
  notifyLinearChange,
  saveHiddenLinearTeamIds,
  saveLinearToken,
  type LinearTeam,
} from "../../inbox/model/linear";
import { ProviderConnection } from "./ProviderConnection";
import { useAsyncAction } from "./useAsyncAction";

export function InboxPageLinearSettings() {
  const { t } = useLocale();
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAsyncAction(setError);
  const [teams, setTeams] = useState<LinearTeam[]>([]);
  const [hiddenTeamIds, setHiddenTeamIds] = useState(loadHiddenLinearTeamIds);

  const loadTeams = useCallback(async () => {
    try {
      const next = await listLinearTeams();
      setTeams(next);
    } catch {
      setTeams([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void linearConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        if (status.connected) void loadTeams();
      })
      .catch(() => {
        if (!cancelled) setConnected(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadTeams]);

  // The inbox filter menu writes the same list, so follow it while both are mounted.
  useEffect(() => {
    const onChange = () => setHiddenTeamIds(loadHiddenLinearTeamIds());
    window.addEventListener(LINEAR_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(LINEAR_CHANGE_EVENT, onChange);
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    await run(
      async () => {
        await saveLinearToken(token);
        setToken("");
        setConnected(true);
        clearInboxCache();
        notifyLinearChange();
        await loadTeams();
      },
      () => setConnected(false),
    );
  };

  const onDisconnect = async () => {
    if (busy) return;
    await run(async () => {
      await disconnectLinear();
      setConnected(false);
      setTeams([]);
      clearInboxCache();
      notifyLinearChange();
    });
  };

  const toggleTeam = (id: string) => {
    const next = new Set(hiddenTeamIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = [...next];
    setHiddenTeamIds(ids);
    saveHiddenLinearTeamIds(ids);
    clearInboxCache();
  };

  return (
    <>
      <ProviderConnection
        label={t("settings.inbox.linear.api_key.label")}
        description={t("settings.inbox.linear.api_key.description")}
        connected={connected}
        busy={busy}
        error={error}
        token={token}
        onTokenChange={setToken}
        tokenPlaceholder="lin_api_…"
        tokenAria={t("settings.inbox.linear.api_key.aria")}
        connect={t("settings.inbox.linear.api_key.connect")}
        saving={t("settings.inbox.linear.api_key.saving")}
        disconnect={t("settings.inbox.linear.api_key.disconnect")}
        onSave={() => void onSave()}
        onDisconnect={() => void onDisconnect()}
      />
      {connected && teams.length > 0 ? (
        <div className="border-b border-content/5 px-4 py-3.5 last:border-b-0">
          <div className="text-[13px] font-medium text-content">
            {t("settings.inbox.linear.teams.title")}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {t("settings.inbox.linear.teams.description")}
          </p>
          <div className="-mx-2 mt-2 flex flex-col gap-0.5">
            {teams.map((team) => {
              const checked = !hiddenTeamIds.includes(team.id);
              return (
                <button
                  key={team.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleTeam(team.id)}
                  className="flex h-7 items-center gap-2 rounded-md px-2 text-left text-[13px] text-content hover:bg-content/5"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {team.name}
                    {team.key ? (
                      <span className="ml-1.5 text-content/40">{team.key}</span>
                    ) : null}
                  </span>
                  {checked ? (
                    <Check
                      className="size-3.5 shrink-0"
                      strokeWidth={2.25}
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  );
}
