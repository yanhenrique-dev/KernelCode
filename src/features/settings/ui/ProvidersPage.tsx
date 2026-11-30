import { useLocale, type Translate } from "../../../shared/lib/locale";
import { Check, Globe } from "../../../shared/ui/icons";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  getHarnessAvailabilitySnapshot,
  harnessUnavailableHint,
  isHarnessAvailable,
  probeHarnessAvailability,
  subscribeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import {
  enforceHarnessIdleLimit,
  refreshHarnessCatalogs,
} from "../../../integrations/harness/core/registry";
import {
  catalogFailureLabel,
  catalogStatus,
  getCatalogVersion,
  subscribeCatalog,
} from "../../sessions/model/catalog";
import {
  defaultModelId,
  firstEnabledHarness,
  getModelSnapshot,
  hasLiveCatalog,
  loadDefaultModels,
  loadHiddenPickerProviders,
  loadLastModelChoice,
  modelsFor,
  resolveModel,
  saveDefaultModel,
  saveLastModelChoice,
  savePickerProviderVisible,
  subscribeModels,
} from "../../sessions/model/models";
import { pathKey, projectKey, projectName } from "../../../shared/lib/paths";
import {
  looksLikeProject,
  type RecentProject,
} from "../../projects/model/recents";
import {
  HARNESSES,
  HARNESS_TITLE,
  type HarnessId,
} from "../../sessions/model/session";
import {
  loadProjectProviderSettings,
  projectProvidersRevision,
  setProjectDefaultModel,
  setProjectDefaultProvider,
  setProjectProviderHidden,
  subscribeProjectProviders,
} from "../../sessions/model/projectProviders";
import { saveMaskEmails, useMaskEmails } from "../model/displayPrefs";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import {
  loadIdleAgentLimit,
  saveIdleAgentLimit,
  IDLE_AGENT_LIMITS,
  type IdleAgentLimit,
} from "../model/settings";
import { ProviderBinaryControl } from "./ProviderBinaryControl";
import { PrivateEmail } from "./PrivateEmail";
import { useOpenCodeAccount } from "../../providers/model/account";
import { Group, Row, Segmented, Toggle, Select } from "./controls";

const GLOBAL_PROVIDER_SCOPE = "global";

function modelCountLabel(count: number, t: Translate): string {
  return count === 1
    ? t("settings.providers.row.model_available_one", { count })
    : t("settings.providers.row.models_available_other", { count });
}

/** Upstream provider names are only useful when a harness has more than one. */
function hasMultipleProviders(models: ReturnType<typeof modelsFor>): boolean {
  const providers = new Set<string>();
  for (const model of models) {
    // Models without an upstream provider form the harness's own group, so a
    // single API plan plus bundled models still reads as two sections.
    providers.add(model.provider?.id ?? `harness:${model.harness}`);
    if (providers.size > 1) return true;
  }
  return false;
}

export function ProvidersPage({
  cwd,
  recents,
}: {
  cwd?: string;
  recents?: RecentProject[];
}) {
  const { t } = useLocale();
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  useSyncExternalStore(
    subscribeCatalog,
    getCatalogVersion,
    getCatalogVersion,
  );
  useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  const [choice, setChoice] = useState(loadLastModelChoice);
  const [defaultModels, setDefaultModels] = useState(loadDefaultModels);
  const [idleAgentLimit, setIdleAgentLimit] =
    useState<IdleAgentLimit>(loadIdleAgentLimit);
  const [scope, setScope] = useState<string>(GLOBAL_PROVIDER_SCOPE);
  const [hiddenGlobally, setHiddenGlobally] = useState(
    loadHiddenPickerProviders,
  );

  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string; icon?: ReactNode }[] = [
      {
        value: GLOBAL_PROVIDER_SCOPE,
        label: t("settings.providers.scope.global"),
        icon: (
          <Globe
            aria-hidden
            className="size-3.5 shrink-0 text-content/60"
            strokeWidth={1.75}
          />
        ),
      },
    ];
    const seen = new Set<string>();
    for (const path of [cwd, ...(recents ?? []).map((entry) => entry.path)]) {
      if (!path || !looksLikeProject(path)) continue;
      const key = pathKey(path);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: path,
        label: projectName(path),
        icon: <ProjectScopeIcon path={path} />,
      });
    }
    return options;
  }, [cwd, recents, t]);

  const project = scope === GLOBAL_PROVIDER_SCOPE ? null : scope;
  const projectSettings = project ? loadProjectProviderSettings(project) : {};
  // A project without overrides inherits the global default provider, the same
  // way `defaultSessionChoice` resolves it for new conversations.
  const effectiveDefaultHarness = project
    ? firstEnabledHarness(
        project,
        projectSettings.defaultHarness ?? choice?.harness ?? "opencode",
      )
    : firstEnabledHarness(undefined, choice?.harness ?? "opencode");

  useEffect(() => {
    void probeHarnessAvailability();
  }, []);

  useEffect(() => {
    if (!scopeOptions.some((option) => option.value === scope)) {
      setScope(GLOBAL_PROVIDER_SCOPE);
    }
  }, [scope, scopeOptions]);

  const onIdleAgentLimit = (next: string) => {
    const limit = IDLE_AGENT_LIMITS.find((entry) => String(entry) === next);
    if (limit === undefined) return;
    saveIdleAgentLimit(limit);
    setIdleAgentLimit(limit);
    // A lower limit takes effect now, not at the next finished turn.
    enforceHarnessIdleLimit();
  };

  const onModelChange = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultModel(project, harness, model);
      return;
    }
    saveDefaultModel(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    if (choice?.harness === harness) {
      saveLastModelChoice(harness, model);
      setChoice({ harness, model });
    }
  };

  const onDefault = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultProvider(project, harness, model);
      return;
    }
    saveLastModelChoice(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    setChoice({ harness, model });
  };

  const onPickerVisible = (harness: HarnessId, visible: boolean) => {
    if (project) {
      setProjectProviderHidden(project, harness, !visible);
      return;
    }
    savePickerProviderVisible(harness, visible);
    setHiddenGlobally((prev) =>
      visible
        ? prev.filter((id) => id !== harness)
        : [...new Set([...prev, harness])],
    );
  };

  const selectedModelFor = (harness: HarnessId): string =>
    project
      ? (projectSettings.models?.[harness] ??
        (projectSettings.defaultHarness === harness
          ? projectSettings.defaultModel
          : undefined) ??
        defaultModels[harness] ??
        (choice?.harness === harness ? choice.model : defaultModelId(harness)))
      : (defaultModels[harness] ??
        (choice?.harness === harness ? choice.model : defaultModelId(harness)));

  const isDefaultHarness = (harness: HarnessId): boolean =>
    effectiveDefaultHarness === harness;

  return (
    <>
      <Group
        id="default-agent"
        title={t("settings.providers.default.title")}
        description={
          project
            ? t("settings.providers.default.project_description", {
                project: projectName(project),
              })
            : t("settings.providers.default.description")
        }
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="rounded-full border border-content/10 bg-content/5 px-2.5 py-1 text-[10px] text-content/50">
              {t("settings.providers.default.current", {
                harness: effectiveDefaultHarness
                  ? HARNESS_TITLE[effectiveDefaultHarness]
                  : "—",
              })}
            </span>
            <Select
              label={t("settings.providers.scope.selector")}
              value={scope}
              options={scopeOptions}
              onChange={setScope}
            />
          </div>
        }
      >
        <div className="grid gap-3 p-4 @min-[560px]/settings:grid-cols-2">
          {HARNESSES.map((harness) => {
            const models = modelsFor(harness);
            const current = models.length
              ? resolveModel(harness, selectedModelFor(harness))
              : null;
            const available = isHarnessAvailable(harness);
            const isDefault = isDefaultHarness(harness);
            const hidden = project
              ? (projectSettings.hidden ?? []).includes(harness) ||
                hiddenGlobally.includes(harness)
              : hiddenGlobally.includes(harness);
            const catalog = catalogStatus(harness);
            const showProvider = hasMultipleProviders(models);
            const usable = available && Boolean(current) && !hidden;
            return (
              <button
                key={harness}
                type="button"
                onClick={() => {
                  if (usable && current) onDefault(harness, current.id);
                }}
                disabled={!usable}
                aria-pressed={isDefault}
                className={`flex min-w-0 flex-col gap-3 rounded-lg border p-4 text-left transition-colors disabled:cursor-default disabled:opacity-60 ${
                  isDefault
                    ? "border-accent/60 bg-accent/8"
                    : "border-content/10 bg-content/2 hover:border-content/20 hover:bg-content/4"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <HarnessIcon harness={harness} className="size-4 shrink-0" />
                  <span className="min-w-0 truncate text-sm font-medium">
                    {HARNESS_TITLE[harness]}
                  </span>
                  {isDefault ? (
                    <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">
                      {t("settings.providers.default.badge")}
                    </span>
                  ) : null}
                  <span
                    className={`ml-auto grid size-4 shrink-0 place-items-center rounded-full border ${
                      isDefault
                        ? "border-accent bg-accent text-background-base"
                        : "border-content/25 text-transparent"
                    }`}
                    aria-hidden
                  >
                    <Check aria-hidden className="size-2.5" strokeWidth={3} />
                  </span>
                </span>
                <span className="text-[11px] leading-relaxed text-content/45">
                  {hidden
                    ? t("settings.providers.default.hidden")
                    : catalog.state === "failed" && catalog.reason
                      ? t("model.catalog_unavailable", {
                          reason: catalogFailureLabel(
                            catalog.reason,
                            t,
                            harness,
                          ),
                        })
                      : available
                        ? modelCountLabel(models.length, t)
                        : harnessUnavailableHint(harness, t)}
                </span>
                <span className="flex min-w-0 items-center justify-between gap-3 border-t border-content/8 pt-3">
                  <span className="min-w-0 truncate text-xs text-content/70">
                    {current
                      ? `${current.name}${
                          showProvider && current.provider
                            ? ` · ${current.provider.name}`
                            : ""
                        }`
                      : "—"}
                  </span>
                  <span className="shrink-0 text-[10px] text-content/35">
                    {t("settings.providers.default.model")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="px-2 pb-2 text-[11px] leading-relaxed text-content/35">
          {t("settings.providers.default.existing_hint")}
        </p>
      </Group>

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
          const pickerLocked =
            project != null && hiddenGlobally.includes(harness);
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

      <UsageDisplaySettings />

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

function UsageDisplaySettings() {
  const { t } = useLocale();
  const maskEmails = useMaskEmails();
  const account = useOpenCodeAccount();
  return (
    <Group title={t("settings.providers.usage.title")}>
      {account ? (
        <Row
          label={t("settings.providers.usage.account.label")}
          description={t("settings.providers.usage.account.description")}
        >
          <span className="flex min-w-0 max-w-56 items-baseline justify-end gap-1.5 text-[12px] text-content/70">
            <PrivateEmail email={account.email} />
            {(account.organization ?? account.label) ? (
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
  );
}

/** The icon the project rail shows: custom logo, else the project mascot. */
function ProjectScopeIcon({ path }: { path: string }) {
  const logos = useTabGroupLogos();
  const [colors] = useState(loadTabGroupColors);
  const [customColors] = useState(loadTabGroupCustomColors);
  const [mascots] = useState(loadTabGroupMascots);
  const key = projectKey(path);
  const name = projectName(path);
  const logoPath = resolveTabGroupLogo(key, logos);
  if (logoPath) {
    return (
      <ProjectLogoIcon
        path={logoPath}
        className="size-4 rounded-sm"
        imageClassName="size-4"
      />
    );
  }
  return (
    <ProjectMascot
      project={name}
      color={resolveTabGroupColor(key, colors, customColors, name)}
      name={resolveTabGroupMascot(key, mascots)}
      className="size-4"
    />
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
