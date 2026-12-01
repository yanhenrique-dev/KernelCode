import { useCallback, useEffect, useRef, useState } from "react";
import { openUrl } from "../../../platform/tauri/opener";
import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { githubStatus, type GithubStatus } from "../../inbox/model/githubTasks";
import { Row } from "./controls";
import { errorMessage } from "./formatError";

export function InboxPageGithubSettings() {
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
