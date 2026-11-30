import { openUrl } from "../../../platform/tauri/opener";
import { useLocale } from "../../../shared/lib/locale";
import { Check } from "../../../shared/ui/icons";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { JiraSettings } from "./JiraSettings";
import { InboxProviderMark } from "../../inbox/ui/InboxProviderMark";
import { type RecentProject } from "../../projects/model/recents";
import {
  clearInboxCache,
  githubStatus,
  type GithubStatus,
} from "../../inbox/model/githubTasks";
import {
  disconnectGitlab,
  gitlabConnected,
  saveGitlabConfig,
} from "../../inbox/model/gitlab";
import {
  azureDevOpsConnected,
  disconnectAzureDevOps,
  saveAzureDevOpsConfig,
} from "../../inbox/model/azureDevOps";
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
import { ProjectNotificationSettings } from "../../notifications/ui/ProjectNotificationSettings";
import { ProviderConnection } from "./ProviderConnection";
import { Group, Row } from "./controls";
import { RevealedSetting, settingDomId } from "./settingsContext";
import { errorMessage } from "./formatError";
import { useAsyncAction } from "./useAsyncAction";

export function InboxPage({
  cwd,
  recents,
  notificationProjectPath,
  notificationSettingsRequest,
}: {
  cwd: string;
  recents?: RecentProject[];
  notificationProjectPath?: string | null;
  notificationSettingsRequest?: number;
}) {
  const { t } = useLocale();
  const revealed = useContext(RevealedSetting);
  return (
    <>
      <div
        id={settingDomId("project-notifications")}
        data-setting-id="project-notifications"
      >
        <ProjectNotificationSettings
          cwd={cwd}
          recents={recents}
          notificationProjectPath={notificationProjectPath}
          notificationSettingsRequest={notificationSettingsRequest}
          highlighted={revealed === "project-notifications"}
        />
      </div>
      <Group
        id="github"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="github" className="size-4 shrink-0" />
            GitHub
          </span>
        }
        description={t("settings.inbox.github.description")}
      >
        <GithubSettings />
      </Group>

      <Group
        id="gitlab"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="gitlab" className="size-4 shrink-0" />
            GitLab
          </span>
        }
        description={t("settings.inbox.gitlab.description")}
      >
        <GitlabSettings />
      </Group>

      <Group
        id="azuredevops"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark
              provider="azuredevops"
              className="size-4 shrink-0"
            />
            ADO
          </span>
        }
        description={t("settings.inbox.azuredevops.description")}
      >
        <AzureDevOpsSettings />
      </Group>

      <Group
        id="jira"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="jira" className="size-4 shrink-0" />
            Jira
          </span>
        }
        description={t("settings.inbox.jira.description")}
      >
        <JiraSettings />
      </Group>

      <Group
        id="linear"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="linear" className="size-4 shrink-0" />
            Linear
          </span>
        }
        description={t("settings.inbox.linear.description")}
      >
        <LinearSettings />
      </Group>
    </>
  );
}

function GithubSettings() {
  const { t } = useLocale();
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const checkStatus = useCallback(async () => {
    const generation = ++request.current;
    setChecking(true);
    setError(null);
    try {
      const next = await githubStatus();
      if (generation === request.current) setStatus(next);
    } catch (err: unknown) {
      if (generation === request.current) {
        setError(errorMessage(err));
      }
    } finally {
      if (generation === request.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
    return () => {
      request.current += 1;
    };
  }, [checkStatus]);

  const description = status?.connected
    ? t("settings.inbox.github.connection.connected")
    : status?.installed
      ? t("settings.inbox.github.connection.auth_needed")
      : t("settings.inbox.github.connection.not_installed");
  const label = checking
    ? t("settings.inbox.github.connection.checking")
    : status?.connected
      ? t("settings.inbox.github.connection.connected_status")
      : status?.installed
        ? t("settings.inbox.github.connection.sign_in_required")
        : t("settings.inbox.github.connection.not_installed_status");

  return (
    <>
      <Row
        label={t("settings.inbox.github.connection.label")}
        description={description}
      >
        <span className="text-[12px] text-content/50">{label}</span>
        {!checking && !status?.installed ? (
          <SecondaryButton
            onClick={() => {
              void openUrl("https://cli.github.com/").catch(() => {});
            }}
          >
            {t("settings.inbox.github.connection.installation_guide")}
          </SecondaryButton>
        ) : null}
        <SecondaryButton onClick={() => void checkStatus()} disabled={checking}>
          {checking
            ? t("settings.inbox.github.connection.checking")
            : t("settings.inbox.github.connection.check_again")}
        </SecondaryButton>
      </Row>
      {error ? (
        <p
          role="alert"
          className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}

function GitlabSettings() {
  const { t } = useLocale();
  const [url, setUrl] = useState("https://gitlab.com");
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAsyncAction(setError);

  useEffect(() => {
    let cancelled = false;
    void gitlabConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        setUrl(status.url);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    await run(
      async () => {
        const status = await saveGitlabConfig(url, token);
        setUrl(status.url);
        setToken("");
        setConnected(status.connected);
        clearInboxCache();
      },
      () => setConnected(false),
    );
  };

  const onDisconnect = async () => {
    if (busy) return;
    await run(async () => {
      const status = await disconnectGitlab(url);
      setConnected(false);
      setUrl(status.url);
      clearInboxCache();
    });
  };

  return (
    <ProviderConnection
      label={t("settings.inbox.gitlab.connection.label")}
      description={t("settings.inbox.gitlab.connection.description")}
      connected={connected}
      busy={busy}
      error={error}
      url={url}
      onUrlChange={setUrl}
      urlPlaceholder="https://gitlab.com"
      urlAria={t("settings.inbox.gitlab.connection.url_aria")}
      token={token}
      onTokenChange={setToken}
      tokenPlaceholder="glpat-…"
      tokenAria={t("settings.inbox.gitlab.connection.token_aria")}
      connect={t("settings.inbox.gitlab.connection.connect")}
      saving={t("settings.inbox.gitlab.connection.saving")}
      disconnect={t("settings.inbox.gitlab.connection.disconnect")}
      onSave={() => void onSave()}
      onDisconnect={() => void onDisconnect()}
    />
  );
}

function AzureDevOpsSettings() {
  const { t } = useLocale();
  const [url, setUrl] = useState("https://dev.azure.com/myorg");
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAsyncAction(setError);

  useEffect(() => {
    let cancelled = false;
    void azureDevOpsConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        if (status.url) setUrl(status.url);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    await run(
      async () => {
        const status = await saveAzureDevOpsConfig(url, token);
        setUrl(status.url);
        setToken("");
        setConnected(status.connected);
        clearInboxCache();
      },
      () => setConnected(false),
    );
  };

  const onDisconnect = async () => {
    if (busy) return;
    await run(async () => {
      const status = await disconnectAzureDevOps(url);
      setConnected(false);
      setUrl(status.url || url);
      clearInboxCache();
    });
  };

  return (
    <ProviderConnection
      label={t("settings.inbox.azuredevops.connection.label")}
      description={t("settings.inbox.azuredevops.connection.description")}
      connected={connected}
      busy={busy}
      error={error}
      url={url}
      onUrlChange={setUrl}
      urlPlaceholder="https://dev.azure.com/myorg"
      urlAria={t("settings.inbox.azuredevops.connection.url_aria")}
      token={token}
      onTokenChange={setToken}
      tokenPlaceholder={t("settings.inbox.pat.placeholder")}
      tokenAria={t("settings.inbox.azuredevops.connection.token_aria")}
      connect={t("settings.inbox.azuredevops.connection.connect")}
      saving={t("settings.inbox.azuredevops.connection.saving")}
      disconnect={t("settings.inbox.azuredevops.connection.disconnect")}
      onSave={() => void onSave()}
      onDisconnect={() => void onDisconnect()}
    />
  );
}

function LinearSettings() {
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
