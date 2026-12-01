import { ChevronDown } from "../../../shared/ui/icons";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { AccessPicker } from "../../sessions/ui/AccessPicker";
import { ModelControlPills, ModelPicker } from "../../sessions/ui/ModelPicker";
import type { AutomationDraft } from "../model/automations";
import {
  PromptField,
  SectionTitle,
  SettingsRow,
  SettingsSelect,
} from "./AutomationPrimitives";
import { AutomationTriggerSection } from "./AutomationTriggerSection";
import type { AutomationTriggerPicker } from "./useAutomationTriggerPicker";
import type { AutomationSessionFolderOption } from "./useAutomationEditorSupport";

export function AutomationEditorSettings({
  draft,
  controlsBeside,
  triggerPicker,
  folderOptions,
  onChange,
}: {
  draft: AutomationDraft;
  controlsBeside: boolean;
  triggerPicker: AutomationTriggerPicker;
  folderOptions: AutomationSessionFolderOption[];
  onChange: (draft: AutomationDraft) => void;
}) {
  const { t } = useLocale();
  const update = <K extends keyof AutomationDraft>(
    key: K,
    value: AutomationDraft[K],
  ) => onChange({ ...draft, [key]: value });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-8 py-5 pb-10">
      <AutomationTriggerSection
        triggers={draft.triggers}
        cwd={draft.cwd}
        picker={triggerPicker}
      />

      <section>
        <SectionTitle>{t("automations.instructions")}</SectionTitle>
        <div className="relative mt-3 rounded-md border border-content/10 bg-content/3 backdrop-blur-sm has-focus:border-content/20">
          <PromptField
            value={draft.prompt}
            harness={draft.harness}
            cwd={draft.cwd}
            onChange={(prompt) => update("prompt", prompt)}
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
              <div className="flex shrink-0 items-center gap-1">
                <ModelPicker
                  harness={draft.harness}
                  model={draft.model}
                  values={draft.modelSettings}
                  project={draft.cwd}
                  hideSettings={controlsBeside}
                  onChange={(harness, model) =>
                    onChange({ ...draft, harness, model })
                  }
                  onSettingsChange={(modelSettings) =>
                    update("modelSettings", modelSettings)
                  }
                />
                {controlsBeside ? (
                  <ModelControlPills
                    harness={draft.harness}
                    model={draft.model}
                    values={draft.modelSettings}
                    onSettingsChange={(modelSettings) =>
                      update("modelSettings", modelSettings)
                    }
                  />
                ) : null}
                <AccessPicker
                  value={draft.runtimeMode}
                  onChange={(runtimeMode) => update("runtimeMode", runtimeMode)}
                />
              </div>
            </div>
          </div>
        </div>
        <p className="mt-2 px-1 text-[11px] text-content/35">
          {t("automations.skills_hint")}
        </p>
      </section>

      <section>
        <SectionTitle>{t("automations.session")}</SectionTitle>
        <div className="mt-3 divide-y divide-content/7 rounded-md border border-content/10">
          <SettingsRow
            label={t("automations.working_copy")}
            hint={t("automations.working_copy_hint")}
          >
            <SettingsSelect
              label={t("automations.working_copy")}
              value={draft.workspaceMode === "worktree" ? "worktree" : "current"}
              options={WORKSPACE_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              onChange={(value) =>
                onChange({
                  ...draft,
                  workspaceMode: value === "worktree" ? "worktree" : "current",
                  worktreeCwd: "",
                  reuseSession: value === "current" && draft.reuseSession,
                })
              }
            />
          </SettingsRow>
          <SettingsRow
            label={t("automations.conversation")}
            hint={t("automations.conversation_hint")}
          >
            <SettingsSelect
              label={t("automations.conversation")}
              value={draft.reuseSession ? "reuse" : "fresh"}
              disabled={draft.workspaceMode === "worktree"}
              options={CONVERSATION_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              onChange={(value) => update("reuseSession", value === "reuse")}
            />
          </SettingsRow>
          <SettingsRow
            label={t("automations.session_folder")}
            hint={t("automations.session_folder_hint")}
          >
            <SearchableSelect
              variant="pill"
              searchable={folderOptions.length > 6}
              align="end"
              label={t("automations.session_folder")}
              value={draft.sessionFolderId}
              options={folderOptions}
              onChange={(value) => update("sessionFolderId", value)}
            />
          </SettingsRow>
        </div>
      </section>

      <details className="rounded-md border border-content/10">
        <summary className="flex min-h-14 cursor-default list-none items-center justify-between gap-3 px-4 active:opacity-75">
          <span>
            <span className="block text-[13px] font-medium text-content/75">
              {t("automations.advanced")}
            </span>
            <span className="mt-0.5 block text-[11px] text-content/40">
              {t("automations.advanced_hint")}
            </span>
          </span>
          <ChevronDown className="size-3.5 text-content/40" aria-hidden />
        </summary>
        <div className="divide-y divide-content/7 border-t border-content/8">
          <SettingsRow
            label={t("automations.grace")}
            hint={t("automations.grace_hint")}
          >
            <SettingsSelect
              label={t("automations.grace")}
              value={String(draft.missedRunGraceMinutes)}
              options={GRACE_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              onChange={(value) =>
                update("missedRunGraceMinutes", Number(value))
              }
            />
          </SettingsRow>
        </div>
      </details>
    </div>
  );
}

const WORKSPACE_OPTIONS = [
  { value: "current", labelKey: "automations.opt_current" as LocaleKey },
  { value: "worktree", labelKey: "automations.opt_worktree" as LocaleKey },
];

const CONVERSATION_OPTIONS = [
  { value: "fresh", labelKey: "automations.opt_fresh" as LocaleKey },
  { value: "reuse", labelKey: "automations.opt_reuse" as LocaleKey },
];

const GRACE_OPTIONS = [
  { value: "0", labelKey: "automations.grace_none" as LocaleKey },
  { value: "30", labelKey: "automations.grace_30" as LocaleKey },
  { value: "120", labelKey: "automations.grace_120" as LocaleKey },
  { value: "720", labelKey: "automations.grace_720" as LocaleKey },
  { value: "1440", labelKey: "automations.grace_1440" as LocaleKey },
];
