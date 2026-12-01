import { useLocale } from "../../../shared/lib/locale";
import { useOpenCodeAccount } from "../../providers/model/account";
import {
  saveMaskEmails,
  useMaskEmails,
} from "../model/displayPrefs";
import {
  IDLE_AGENT_LIMITS,
  type IdleAgentLimit,
} from "../model/settings";
import { PrivateEmail } from "./PrivateEmail";
import { Group, Row, Segmented, Toggle } from "./controls";

/**
 * Account masking and the idle-agent limit: preferences that read the same
 * regardless of the selected project scope.
 */
export function ProvidersPreferencesSections({
  idleAgentLimit,
  onIdleAgentLimit,
}: {
  idleAgentLimit: IdleAgentLimit;
  onIdleAgentLimit: (next: string) => void;
}) {
  const { t } = useLocale();
  const maskEmails = useMaskEmails();
  const account = useOpenCodeAccount();

  return (
    <>
      <Group title={t("settings.providers.usage.title")}>
        {account ? (
          <Row
            label={t("settings.providers.usage.account.label")}
            description={t("settings.providers.usage.account.description")}
          >
            <span className="flex min-w-0 max-w-56 items-baseline justify-end gap-1.5 text-[12px] text-content/70">
              <PrivateEmail email={account.email} />
              {account.organization ?? account.label ? (
                <span className="shrink-0 truncate text-content/40">
                  · {account.organization ?? account.label}
                </span>
              ) : null}
            </span>
          </Row>
        ) : null}
        <Row
          id="mask-emails"
          label={t("settings.providers.usage.mask_emails.label")}
          description={t("settings.providers.usage.mask_emails.description")}
        >
          <Toggle
            label={t("settings.providers.usage.mask_emails.label")}
            on={maskEmails}
            onChange={saveMaskEmails}
          />
        </Row>
      </Group>

      <Group title={t("settings.providers.advanced.title")}>
        <Row
          id="idle-agents"
          label={t("settings.providers.idle.label")}
          description={t("settings.providers.idle.description")}
        >
          <Segmented
            label={t("settings.providers.idle.label")}
            value={String(idleAgentLimit)}
            options={IDLE_AGENT_LIMITS.map((limit) => ({
              value: String(limit),
              label:
                limit === 0 ? t("settings.providers.idle.none") : String(limit),
            }))}
            onChange={onIdleAgentLimit}
          />
        </Row>
      </Group>
    </>
  );
}
