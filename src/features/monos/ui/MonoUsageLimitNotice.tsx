import { useLocale } from "../../../shared/lib/locale";
import {
  HARNESS_TITLE,
  type HarnessId,
  type Session,
} from "../../sessions/model/session";
import { UsageLimitNotice } from "../../sessions/ui/UsageLimitNotice";
import { ModelPicker } from "../../sessions/ui/ModelPicker";

export function MonoUsageLimitNotice({
  session,
  onModelChange,
  onResume,
  onResumeAtReset,
}: {
  session: Session;
  onModelChange: (harness: HarnessId, model: string) => void;
  onResume: () => void;
  onResumeAtReset: (enabled: boolean) => void;
}) {
  const { t } = useLocale();
  if (!session.usageLimit) return null;
  return (
    <UsageLimitNotice
      variant="mono"
      limit={session.usageLimit}
      providerName={HARNESS_TITLE[session.harness]}
      onResume={onResume}
      onResumeAtReset={onResumeAtReset}
      modelPicker={
        <ModelPicker
          harness={session.harness}
          model={session.model}
          values={session.modelSettings}
          project={session.cwd}
          hideSettings
          triggerLabel={t("mono.usage_limit.choose_model")}
          onChange={onModelChange}
          onSettingsChange={() => {}}
        />
      }
    />
  );
}
