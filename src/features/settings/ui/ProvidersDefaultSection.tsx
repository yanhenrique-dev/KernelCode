import { useLocale } from "../../../shared/lib/locale";
import { projectName } from "../../../shared/lib/paths";
import { Check } from "../../../shared/ui/icons";
import {
  catalogFailureLabel,
  catalogStatus,
} from "../../sessions/model/catalog";
import {
  harnessUnavailableHint,
  isHarnessAvailable,
} from "../../../integrations/harness/core/availability";
import { modelsFor, resolveModel } from "../../sessions/model/models";
import type { HarnessId } from "../../sessions/model/session";
import { HARNESSES, HARNESS_TITLE } from "../../sessions/model/session";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { Group, Select } from "./controls";
import {
  hasMultipleProviders,
  modelCountLabel,
} from "./providerPresentation";
import type { ProvidersPageState } from "./useProvidersPageState";

/**
 * The default-agent card at the top of the page: scope selector on the right,
 * one selectable card per runtime below it.
 */
export function ProvidersDefaultSection({
  state,
}: {
  state: ProvidersPageState;
}) {
  const { t } = useLocale();
  const { project, effectiveDefaultHarness, scope, scopeOptions, setScope } =
    state;

  return (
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
        {HARNESSES.map((harness) => (
          <DefaultHarnessCard key={harness} harness={harness} state={state} />
        ))}
      </div>
      <p className="px-2 pb-2 text-[11px] leading-relaxed text-content/35">
        {t("settings.providers.default.existing_hint")}
      </p>
    </Group>
  );
}

function DefaultHarnessCard({
  harness,
  state,
}: {
  harness: HarnessId;
  state: ProvidersPageState;
}) {
  const { t } = useLocale();
  const {
    project,
    projectSettings,
    hiddenGlobally,
    onDefault,
    selectedModelFor,
    isDefaultHarness,
  } = state;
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
                reason: catalogFailureLabel(catalog.reason, t, harness),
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
}
