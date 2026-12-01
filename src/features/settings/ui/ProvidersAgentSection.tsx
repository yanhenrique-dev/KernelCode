import { useEffect, useMemo } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { projectName } from "../../../shared/lib/paths";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  harnessUnavailableHint,
  isHarnessAvailable,
} from "../../../integrations/harness/core/availability";
import { refreshHarnessCatalogs } from "../../../integrations/harness/core/registry";
import {
  catalogFailureLabel,
  catalogStatus,
} from "../../sessions/model/catalog";
import {
  hasLiveCatalog,
  modelsFor,
  resolveModel,
} from "../../sessions/model/models";
import type { HarnessId } from "../../sessions/model/session";
import { HARNESSES, HARNESS_TITLE } from "../../sessions/model/session";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { ProviderBinaryControl } from "./ProviderBinaryControl";
import { Group, Row, Select, Toggle } from "./controls";
import {
  hasMultipleProviders,
  modelCountLabel,
} from "./providerPresentation";
import type { ProvidersPageState } from "./useProvidersPageState";

/** The per-runtime rows: model picker, default action and picker visibility. */
export function ProvidersAgentSection({
  state,
}: {
  state: ProvidersPageState;
}) {
  const { t } = useLocale();
  const {
    project,
    projectSettings,
    hiddenGlobally,
    onDefault,
    onModelChange,
    onPickerVisible,
    selectedModelFor,
    isDefaultHarness,
  } = state;

  return (
    <Group
      id="agent-clis"
      title={t("settings.providers.group.title")}
      description={
        project
          ? t("settings.providers.group.project_description", {
              project: projectName(project),
            })
          : t("settings.providers.group.description")
      }
    >
      {HARNESSES.map((harness) => {
        const inPicker = project
          ? !(projectSettings.hidden ?? []).includes(harness) &&
            !hiddenGlobally.includes(harness)
          : !hiddenGlobally.includes(harness);
        // A globally hidden provider stays out of every project's picker, so
        // the project toggle is shown locked rather than appearing to work.
        const pickerLocked = project != null && hiddenGlobally.includes(harness);
        const selectedModel = selectedModelFor(harness);
        const isDefault = isDefaultHarness(harness);
        return (
          <ProviderRow
            key={harness}
            harness={harness}
            selectedModel={selectedModel}
            isDefault={isDefault}
            inPicker={inPicker}
            pickerLocked={pickerLocked}
            onDefault={onDefault}
            onModelChange={onModelChange}
            onPickerVisible={(visible) => onPickerVisible(harness, visible)}
          />
        );
      })}
    </Group>
  );
}

function ProviderRow({
  harness,
  selectedModel,
  isDefault,
  inPicker,
  pickerLocked = false,
  onDefault,
  onModelChange,
  onPickerVisible,
}: {
  harness: HarnessId;
  selectedModel: string;
  isDefault: boolean;
  inPicker: boolean;
  /** Globally hidden providers cannot be turned on per project. */
  pickerLocked?: boolean;
  onDefault: (harness: HarnessId, model: string) => void;
  onModelChange: (harness: HarnessId, model: string) => void;
  onPickerVisible: (visible: boolean) => void;
}) {
  const { t } = useLocale();
  const models = modelsFor(harness);
  const available = isHarnessAvailable(harness);
  const current =
    models.length > 0 ? resolveModel(harness, selectedModel) : null;
  const catalog = catalogStatus(harness);
  const showProvider = hasMultipleProviders(models);
  const modelOptions = useMemo(
    () =>
      models.map((item) => ({
        value: item.id,
        label: item.name,
        ...(showProvider
          ? { group: item.provider?.name ?? HARNESS_TITLE[item.harness] }
          : {}),
      })),
    [models, showProvider],
  );

  useEffect(() => {
    if (!available) return;
    if (hasLiveCatalog(harness)) return;
    void refreshHarnessCatalogs([harness]);
  }, [available, harness]);

  return (
    <Row
      label={
        <span className="flex items-center gap-2">
          <HarnessIcon harness={harness} className="size-4 shrink-0" />
          {HARNESS_TITLE[harness]}
          <ProviderBinaryControl provider={harness} />
        </span>
      }
      description={
        available
          ? catalog.state === "failed" && catalog.reason
            ? t("model.catalog_unavailable", {
                reason: catalogFailureLabel(catalog.reason, t, harness),
              })
            : modelCountLabel(models.length, t)
          : harnessUnavailableHint(harness, t)
      }
    >
      {current ? (
        <Select
          label={t("settings.providers.row.model_selector", {
            harness: HARNESS_TITLE[harness],
          })}
          value={current.id}
          onChange={(next) => onModelChange(harness, next)}
          onOpen={() => {
            // Opening the dropdown is an explicit refresh: fallbacks keep
            // `models` non-empty, and routine refreshes skip once a live
            // catalog exists, so force this one past that skip.
            if (available) {
              void refreshHarnessCatalogs([harness], { force: true });
            }
          }}
          options={modelOptions}
        />
      ) : null}
      <SecondaryButton
        onClick={() =>
          current && available && inPicker && onDefault(harness, current.id)
        }
        disabled={isDefault || !current || !available || !inPicker}
      >
        {isDefault
          ? t("settings.appearance.diff_palette.default")
          : t("settings.providers.row.use_default")}
      </SecondaryButton>
      {available ? (
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-content/50">
            {pickerLocked
              ? t("settings.providers.row.hidden_globally")
              : t("settings.providers.row.show_in_picker")}
          </span>
          <Toggle
            label={t("settings.providers.row.show_in_picker_toggle", {
              harness: HARNESS_TITLE[harness],
            })}
            on={inPicker}
            onChange={onPickerVisible}
            disabled={pickerLocked}
          />
        </div>
      ) : null}
    </Row>
  );
}
