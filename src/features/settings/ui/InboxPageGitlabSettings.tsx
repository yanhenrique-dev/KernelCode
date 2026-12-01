import { useEffect, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { clearInboxCache } from "../../inbox/model/githubTasks";
import {
  disconnectGitlab,
  gitlabConnected,
  saveGitlabConfig,
} from "../../inbox/model/gitlab";
import { ProviderConnection } from "./ProviderConnection";
import { errorMessage } from "./formatError";
import { useAsyncAction } from "./useAsyncAction";

export function InboxPageGitlabSettings() {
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
        if (!cancelled) setError(errorMessage(err));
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
