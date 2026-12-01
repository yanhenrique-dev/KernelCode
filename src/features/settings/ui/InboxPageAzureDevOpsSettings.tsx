import { useEffect, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  azureDevOpsConnected,
  disconnectAzureDevOps,
  saveAzureDevOpsConfig,
} from "../../inbox/model/azureDevOps";
import { clearInboxCache } from "../../inbox/model/githubTasks";
import { ProviderConnection } from "./ProviderConnection";
import { errorMessage } from "./formatError";
import { useAsyncAction } from "./useAsyncAction";

export function InboxPageAzureDevOpsSettings() {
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
