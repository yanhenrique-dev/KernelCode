import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { AccessPicker } from "../../sessions/ui/AccessPicker";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Trash2,
  Zap,
} from "../../../shared/ui/icons";
import { ModelControlPills, ModelPicker } from "../../sessions/ui/ModelPicker";
import { Popover } from "../../../shared/ui/Popover";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import {
  useLocale,
  type LocaleKey,
} from "../../../shared/lib/locale";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import {
  createManualAutomationRun,
  deleteAutomation,
  listAutomationRuns,
  listAutomations,
  peekAutomations,
  saveAutomation,
  setAutomationEnabled,
  subscribeAutomations,
} from "../data/automations";
import {
  applyTriggers,
  automationScheduleLabel,
  createAutomationTrigger,
  draftFromAutomation,
  draftFromTemplate,
  formatAutomationRunAt,
  formatAutomationRunDuration,
  newAutomationDraft,
  type Automation,
  type AutomationDraft,
  type AutomationRun,
  type AutomationTrigger,
  type AutomationTriggerKind,
} from "../model/automations";
import {
  type AutomationTemplate,
} from "../model/automationTemplates";
import {
  AZUREDEVOPS_CHANGE_EVENT,
  azureDevOpsConnected,
} from "../../inbox/model/azureDevOps";
import {
  githubStatus,
} from "../../inbox/model/githubTasks";
import { confirmAction } from "../../../shared/lib/dialogs";
import { GITLAB_CHANGE_EVENT, gitlabConnected } from "../../inbox/model/gitlab";
import { LAYER } from "../../../shared/lib/layers";
import { LINEAR_CHANGE_EVENT, linearConnected } from "../../inbox/model/linear";
import { JIRA_CHANGE_EVENT, jiraConnected } from "../../inbox/model/jira";
import {
  defaultSessionChoice,
  firstEnabledHarness,
  modelsFor,
  preferredModelId,
} from "../../sessions/model/models";
import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  looksLikeProject,
  type RecentProject,
} from "../../projects/model/recents";
import { inProjectScope } from "../../projects/model/projectScope";
import {
  loadSessionFolders,
  subscribeSessionFolders,
} from "../../sessions/model/sessionFolders";
import {
  loadModelControls,
  subscribeModelControls,
} from "../../settings/model/settings";
import {
  resolveTabGroupLabel,
} from "../../workspace/model/tabGroups";
import {
  PageTab,
  PromptField,
  SectionTitle,
  SettingsRow,
  SettingsSelect,
  ToggleSwitch,
} from "./AutomationPrimitives";

import {
  findTriggerEvent,
  TRIGGER_CATEGORIES,
  TRIGGER_EVENTS,
  TriggerEvent,
  TriggerMark,
  triggerName,
  TriggerRow,
  Tr,
} from "./AutomationTriggers";

import { AutomationCard, AutomationPicker } from "./AutomationBrowser";

type Props = {
  tabbed?: boolean;
  besideRail?: boolean;
  cwd?: string;
  /** Lists only automations that run in this project, plus project-less ones. */
  scopeProject?: string;
  recents: RecentProject[];
  onClose: () => void;
  onToggleSidebar?: () => void;
  onLaunch: (
    automation: Automation,
    run: AutomationRun,
  ) => void | Promise<void>;
  onOpenSession: (sessionId: string) => void | Promise<void>;
};

const ACTION =
  "inline-flex items-center gap-1.5 rounded-md px-3 text-[12px] disabled:cursor-default disabled:opacity-40";
const ACTION_FILLED = `${ACTION} h-6.5 bg-content font-medium text-background-base hover:bg-content/80`;
const ACTION_OUTLINE = `${ACTION} h-7 border border-content/15 text-content/80 hover:border-content/30 hover:bg-content/10 hover:text-content`;

let rememberedAutomationId: string | null = null;

export function AutomationsView({
  tabbed = false,
  besideRail = false,
  cwd,
  scopeProject,
  recents,
  onClose,
  onToggleSidebar,
  onLaunch,
  onOpenSession,
}: Props) {
  const { t } = useLocale();
  return (
    <div
      role="region"
      aria-label={t("automations.title")}
      data-app-automations
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {!tabbed ? (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <Zap
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
              aria-hidden />
            <span className="min-w-0 truncate text-content">
              {t("automations.title")}
            </span>
          </div>
          <WindowControls />
        </div>
      ) : null}
      <AutomationsContent
        cwd={cwd}
        scopeProject={scopeProject}
        recents={recents}
        onLaunch={onLaunch}
        onOpenSession={onOpenSession}
      />
    </div>
  );
}

function AutomationsContent({
  cwd,
  scopeProject,
  recents,
  onLaunch,
  onOpenSession,
}: Pick<
  Props,
  "cwd" | "scopeProject" | "recents" | "onLaunch" | "onOpenSession"
>) {
  const { t } = useLocale();
  const [automations, setAutomations] = useState<Automation[]>(
    () => peekAutomations() ?? [],
  );
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    rememberedAutomationId,
  );
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(() => peekAutomations() === null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AutomationDraft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const logos = useTabGroupLogos();
  const { groupLabels, groupMascots, groupColors, groupCustomColors } =
    useProjectAppearance();

  const refresh = useCallback(async () => {
    try {
      const next = await listAutomations();
      setAutomations(next);
      setSelectedId((current) => {
        const preferred = current ?? rememberedAutomationId;
        return preferred && next.some((entry) => entry.id === preferred)
          ? preferred
          : (next[0]?.id ?? null);
      });
      setError(null);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeAutomations(() => void refresh());
  }, [refresh]);

  const scoped = useMemo(
    () =>
      scopeProject
        ? automations.filter((automation) =>
            inProjectScope(automation.cwd, scopeProject),
          )
        : automations,
    [automations, scopeProject],
  );
  // One from another project stays remembered, but a scoped list opens on its
  // own first automation instead.
  const shownId =
    scopeProject && !scoped.some((entry) => entry.id === selectedId)
      ? (scoped[0]?.id ?? null)
      : selectedId;

  useEffect(() => {
    rememberedAutomationId = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!shownId) {
      setRuns([]);
      return;
    }
    let cancelled = false;
    void listAutomationRuns(shownId)
      .then((next) => {
        if (!cancelled) setRuns(next);
      })
      .catch(() => {
        if (!cancelled) setRuns([]);
      });
    return () => {
      cancelled = true;
    };
  }, [automations, shownId]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return scoped.filter((automation) => {
      if (!needle) return true;
      const project = resolveTabGroupLabel(
        projectKey(automation.cwd),
        groupLabels,
        projectName(automation.cwd),
      );
      return `${automation.name}\n${automation.prompt}\n${project}\n${automation.cwd}`
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [scoped, groupLabels, query]);
  const selected = automations.find((entry) => entry.id === shownId) ?? null;

  const defaultDraftTarget = () => {
    const project =
      cwd && looksLikeProject(cwd) ? cwd : (recents[0]?.path ?? "~");
    const preferred = defaultSessionChoice(project);
    const harness = firstEnabledHarness(
      project,
      selected?.harness ?? preferred.harness,
    );
    const model =
      (selected?.harness === harness ? selected.model : undefined) ??
      (preferred.harness === harness ? preferred.model : undefined) ??
      modelsFor(harness)[0]?.id ??
      preferredModelId(harness);
    return { project, harness, model };
  };

  const beginCreate = () => {
    setPickerOpen(true);
    setDraft(null);
  };

  const beginBlank = () => {
    const { project, harness, model } = defaultDraftTarget();
    setPickerOpen(false);
    setDraft(newAutomationDraft(project, harness, model));
  };

  const beginFromTemplate = (template: AutomationTemplate) => {
    const { project, harness, model } = defaultDraftTarget();
    setPickerOpen(false);
    setDraft(draftFromTemplate(project, harness, model, template, t));
  };

  const onSave = async (event: FormEvent, nextDraft: AutomationDraft) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await saveAutomation(nextDraft);
      setPickerOpen(false);
      setDraft(null);
      setSelectedId(saved.id);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const onRun = async (automation: Automation) => {
    if (running) return;
    setRunning(automation.id);
    try {
      const run = await createManualAutomationRun(automation.id);
      await onLaunch(automation, run);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRunning(null);
    }
  };

  const onDelete = async (automation: Automation) => {
    if (
      !(await confirmAction(
        t("automations.delete_confirm", { name: automation.name }),
      ))
    )
      return;
    try {
      await deleteAutomation(automation.id);
      setSelectedId(null);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const onToggle = async (automation: Automation, enabled: boolean) => {
    try {
      await setAutomationEnabled(automation, enabled);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const editorDraft = pickerOpen
    ? null
    : (draft ?? (selected ? draftFromAutomation(selected) : null));
  const listLock = useLockOverscroll<HTMLDivElement>();

  return (
    <div className="flex min-h-0 min-w-0 flex-1 text-content">
      <aside className="flex w-[280px] shrink-0 flex-col border-r border-stroke">
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
          <label className="relative flex h-7 min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2 size-3 shrink-0 text-content/40" aria-hidden />
            <span className="sr-only">{t("automations.filter")}</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("automations.filter")}
              spellCheck={false}
              autoComplete="off"
              className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12px] outline-none placeholder:text-content/40"
            />
          </label>
          <button
            type="button"
            title={t("automations.new")}
            aria-label={t("automations.new")}
            onClick={beginCreate}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
          >
            <Plus className="size-3.5" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        <div
          ref={listLock}
          className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1.5"
        >
          {loading ? (
            <div className="grid place-items-center py-12 text-content/35">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            </div>
          ) : visible.length > 0 ? (
            <ul className="space-y-0.5">
              {visible.map((automation) => (
                <li key={automation.id}>
                  <AutomationCard
                    automation={automation}
                    active={
                      !pickerOpen &&
                      automation.id === selected?.id &&
                      (!draft || draft.id === automation.id)
                    }
                    logos={logos}
                    labels={groupLabels}
                    mascots={groupMascots}
                    colors={groupColors}
                    customColors={groupCustomColors}
                    onSelect={() => {
                      setPickerOpen(false);
                      setDraft(null);
                      setSelectedId(automation.id);
                    }}
                    onToggle={(enabled) => void onToggle(automation, enabled)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-8 text-center text-[12px] text-content/45">
              {query.trim()
                ? t("automations.empty_no_match")
                : t("automations.empty_none")}
            </p>
          )}
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {error ? (
          <div
            role="alert"
            className="m-4 flex shrink-0 items-start gap-2 rounded-lg border border-red-400/20 bg-red-400/8 px-3 py-2 text-[12px] text-red-300"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}
        {loading && !editorDraft ? (
          <div className="grid min-h-0 flex-1 place-items-center text-content/35">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          </div>
        ) : editorDraft ? (
          <AutomationEditor
            key={editorDraft.id ?? "new"}
            draft={editorDraft}
            recents={recents}
            runs={editorDraft.id ? runs : []}
            saving={saving}
            running={editorDraft.id === running}
            dirty={draft != null}
            onChange={setDraft}
            onClose={() => {
              setDraft(null);
              if (!editorDraft.id) setPickerOpen(true);
            }}
            onSubmit={(event) => {
              void onSave(event, editorDraft);
            }}
            onRun={
              selected && editorDraft.id
                ? () => void onRun(selected)
                : undefined
            }
            onDelete={
              selected && editorDraft.id
                ? () => void onDelete(selected)
                : undefined
            }
            onOpenSession={async (sessionId) => {
              try {
                await onOpenSession(sessionId);
              } catch (reason: unknown) {
                setError(
                  reason instanceof Error ? reason.message : String(reason),
                );
              }
            }}
          />
        ) : (
          <AutomationPicker onBlank={beginBlank} onPick={beginFromTemplate} />
        )}
      </main>
    </div>
  );
}

const RUN_GRID =
  "grid grid-cols-[minmax(0,1.4fr)_9.5rem_6.75rem_3.5rem] items-center gap-4 px-4";

function RunRow({
  run,
  draft,
  onOpenSession,
}: {
  run: AutomationRun;
  draft: AutomationDraft;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  const { t } = useLocale();
  const trigger = runTriggerMeta(run, draft, t);
  const sessionId = run.sessionId;
  return (
    <li>
      <button
        type="button"
        disabled={!sessionId}
        title={
          sessionId
            ? t("automations.open_session")
            : (run.error ?? t("automations.no_session"))
        }
        onClick={() => {
          if (!sessionId) return;
          void onOpenSession(sessionId);
        }}
        className={`${RUN_GRID} h-11 w-full text-left text-[13px] disabled:opacity-100 ${
          sessionId ? "cursor-pointer hover:bg-content/5" : "cursor-default"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 text-content">
          <TriggerMark
            kind={trigger.kind}
            className="size-3.5 shrink-0 text-content/40"
          />
          <span className="min-w-0 truncate">{trigger.label}</span>
        </span>
        <span className="truncate text-content/70">
          {formatAutomationRunAt(run.scheduledFor || run.createdAt)}
        </span>
        <span>
          <RunStatusPill status={run.status} />
        </span>
        <span className="text-right tabular-nums text-content/55">
          {formatAutomationRunDuration(run)}
        </span>
      </button>
    </li>
  );
}

function RunStatusPill({ status }: { status: AutomationRun["status"] }) {
  const { t } = useLocale();
  const running = status === "running";
  return (
    <span
      className={`inline-flex h-5 max-w-full items-center gap-1 rounded-full px-2 text-[11px] font-medium ${runStatusTone(status)}`}
    >
      {running ? (
        <LoaderCircle className="size-2.5 shrink-0 animate-spin" aria-hidden />
      ) : null}
      {runStatusLabel(status, t)}
    </span>
  );
}

function runStatusLabel(status: AutomationRun["status"], tr: Tr): string {
  if (status === "succeeded") return tr("automations.run.succeeded");
  if (status === "failed") return tr("automations.run.failed");
  if (status === "skipped") return tr("automations.run.skipped");
  if (status === "cancelled") return tr("automations.run.cancelled");
  if (status === "running") return tr("automations.run.running");
  return tr("automations.run.pending");
}

function runStatusTone(status: AutomationRun["status"]): string {
  if (status === "succeeded") return "bg-emerald-500/12 text-emerald-400";
  if (status === "failed") return "bg-rose-500/12 text-rose-400";
  if (status === "skipped") return "bg-amber-500/12 text-amber-400";
  if (status === "cancelled") return "bg-content/8 text-content/50";
  return "bg-blue-500/12 text-blue-400";
}

function runTriggerMeta(
  run: AutomationRun,
  draft: AutomationDraft,
  tr: Tr,
): { kind: AutomationTriggerKind; label: string } {
  if (run.trigger === "manual") {
    return { kind: "time", label: tr("automations.test_run") };
  }
  if (run.trigger === "event") {
    const kind = run.eventKind ?? draft.triggerKind;
    const event = run.event ?? draft.triggerEvent;
    const entry = findTriggerEvent(kind, event);
    return {
      kind,
      label: entry ? tr(entry.labelKey) : triggerName(kind, tr),
    };
  }
  const times = draft.triggers.filter((trigger) => trigger.kind === "time");
  if (times[0]) {
    return {
      kind: "time",
      label: tr("automations.scheduled_chip", {
        label: automationScheduleLabel(times[0], tr),
      }),
    };
  }
  const first = draft.triggers[0];
  if (!first) {
    return { kind: "time", label: tr("automations.scheduled_plain") };
  }
  const entry = findTriggerEvent(first.kind, first.event);
  const event = entry ? tr(entry.labelKey) : triggerName(first.kind, tr);
  return { kind: first.kind, label: event };
}

function AutomationEditor({
  draft,
  recents,
  runs,
  saving,
  running,
  dirty,
  onChange,
  onClose,
  onSubmit,
  onRun,
  onDelete,
  onOpenSession,
}: {
  draft: AutomationDraft;
  recents: RecentProject[];
  runs: AutomationRun[];
  saving: boolean;
  running: boolean;
  dirty: boolean;
  onChange: (draft: AutomationDraft) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  onRun?: () => void;
  onDelete?: () => void;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  // Declared first: the folder options below read `t` while rendering.
  const { t } = useLocale();
  const [tab, setTab] = useState<"settings" | "history">("settings");
  const settingsTabId = useId();
  const historyTabId = useId();
  const tabPanelId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [triggerOpen, setTriggerOpen] = useState(false);
  const [triggerQuery, setTriggerQuery] = useState("");
  const [triggerCategory, setTriggerCategory] =
    useState<AutomationTriggerKind | null>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const triggerCategoryAnchors = useRef<
    Partial<Record<AutomationTriggerKind, HTMLButtonElement>>
  >({});
  const [providerConnected, setProviderConnected] = useState({
    github: false,
    linear: false,
    jira: false,
    gitlab: false,
    azuredevops: false,
  });
  const controlsBeside =
    useSyncExternalStore(subscribeModelControls, loadModelControls) ===
    "beside";
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void Promise.all([
        githubStatus()
          .then((status) => status.connected)
          .catch(() => false),
        linearConnected()
          .then((status) => status.connected)
          .catch(() => false),
        jiraConnected()
          .then((status) => status.connected)
          .catch(() => false),
        gitlabConnected()
          .then((status) => status.connected)
          .catch(() => false),
        azureDevOpsConnected()
          .then((status) => status.connected)
          .catch(() => false),
      ]).then(([github, linear, jira, gitlab, azuredevops]) => {
        if (!cancelled) {
          setProviderConnected({ github, linear, jira, gitlab, azuredevops });
        }
      });
    };
    load();
    window.addEventListener(LINEAR_CHANGE_EVENT, load);
    window.addEventListener(JIRA_CHANGE_EVENT, load);
    window.addEventListener(GITLAB_CHANGE_EVENT, load);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(LINEAR_CHANGE_EVENT, load);
      window.removeEventListener(JIRA_CHANGE_EVENT, load);
      window.removeEventListener(GITLAB_CHANGE_EVENT, load);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    };
  }, []);
  const triggerReady = (kind: AutomationTriggerKind) => {
    if (kind === "time") return true;
    return providerConnected[kind];
  };
  const valid =
    draft.name.trim().length > 0 &&
    draft.prompt.trim().length > 0 &&
    looksLikeProject(draft.cwd) &&
    draft.model.length > 0;
  const [sessionFolders, setSessionFolders] = useState(() =>
    loadSessionFolders(draft.cwd),
  );
  useEffect(() => {
    setSessionFolders(loadSessionFolders(draft.cwd));
    return subscribeSessionFolders(draft.cwd, () => {
      setSessionFolders(loadSessionFolders(draft.cwd));
    });
  }, [draft.cwd]);
  const folderOptions = useMemo(() => {
    const options = [
      { value: "", label: t("model.variant.none") },
      ...sessionFolders.map((folder) => ({
        value: folder.id,
        label: folder.name,
        keywords: folder.name,
      })),
    ];
    if (
      draft.sessionFolderId &&
      !sessionFolders.some((folder) => folder.id === draft.sessionFolderId)
    ) {
      options.push({
        value: draft.sessionFolderId,
        label: t("automations.folder_removed"),
        keywords: draft.sessionFolderId,
      });
    }
    return options;
  }, [draft.sessionFolderId, sessionFolders, t]);
  const update = <K extends keyof AutomationDraft>(
    key: K,
    value: AutomationDraft[K],
  ) => onChange({ ...draft, [key]: value });
  const triggerCategories = useMemo(
    () =>
      TRIGGER_CATEGORIES.filter((option) =>
        (option.labelKey ? t(option.labelKey) : (option.label ?? ""))
          .toLocaleLowerCase()
          .includes(triggerQuery.toLocaleLowerCase()),
      ),
    [triggerQuery, t],
  );
  useEffect(() => {
    if (
      triggerCategory &&
      !triggerCategories.some((option) => option.value === triggerCategory)
    ) {
      setTriggerCategory(null);
    }
  }, [triggerCategories, triggerCategory]);
  const setTriggers = (triggers: AutomationTrigger[]) =>
    onChange(applyTriggers(draft, triggers));
  const selectTrigger = (kind: AutomationTriggerKind, event: TriggerEvent) => {
    if (draft.triggers.length >= 20 || !triggerReady(kind)) {
      setTriggerCategory(null);
      setTriggerOpen(false);
      return;
    }
    setTriggers([
      ...draft.triggers,
      createAutomationTrigger(kind, event.value),
    ]);
    setTriggerCategory(null);
    setTriggerOpen(false);
  };
  const updateTrigger = (next: AutomationTrigger) =>
    setTriggers(
      draft.triggers.map((trigger) =>
        trigger.id === next.id ? next : trigger,
      ),
    );

  const historyAvailable = Boolean(draft.id);
  const showingHistory = historyAvailable && tab === "history";

  return (
    <form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
      <div className="relative w-full shrink-0 border-b border-stroke">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-8 pt-5">
          <header className="flex flex-col gap-2.5">
            <div className="flex items-start gap-6">
              <input
                autoFocus
                aria-label={t("automations.name_label")}
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder={t("card.note.untitled")}
                className="min-w-0 flex-1 bg-transparent text-[20px] font-semibold leading-tight text-content outline-none placeholder:text-content/35"
              />
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                {!draft.id || dirty ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className={ACTION_OUTLINE}
                  >
                    {draft.id
                      ? t("automations.reset")
                      : t("settings.worktrees.cancel")}
                  </button>
                ) : null}
                {onRun ? (
                  <button
                    type="button"
                    onClick={onRun}
                    disabled={running}
                    className={ACTION_OUTLINE}
                  >
                    {running ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Play className="size-3.5" aria-hidden />
                    )}
                    {t("automations.run_now")}
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={!valid || saving || (!!draft.id && !dirty)}
                  className={ACTION_FILLED}
                >
                  {saving ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                  ) : null}
                  {draft.id ? t("automations.save") : t("automations.create")}
                </button>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[12px] text-content/50">
              <ToggleSwitch
                label={t(
                  draft.enabled
                    ? "automations.pause_automation"
                    : "automations.enable_automation",
                )}
                on={draft.enabled}
                onChange={(enabled) => update("enabled", enabled)}
                compact
              />
              <span className="shrink-0">
                {draft.enabled
                  ? t("automations.active")
                  : t("automations.inactive")}
              </span>
              <span
                aria-hidden
                className="h-3 ml-2 w-px shrink-0 bg-content/15"
              />
              <SearchableProjectPicker
                cwd={draft.cwd}
                recents={recents}
                onSelectProject={(cwd) =>
                  onChange({ ...draft, cwd, sessionFolderId: "" })
                }
              />
              {onDelete ? (
                <>
                  <span
                    aria-hidden
                    className="h-3 w-px shrink-0 bg-content/15"
                  />
                  <button
                    ref={menuButton}
                    type="button"
                    title={t("automations.actions")}
                    aria-label={t("automations.actions")}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((open) => !open)}
                    className={`grid size-6.5 shrink-0 place-items-center rounded-md ${
                      menuOpen
                        ? "bg-selection text-content"
                        : "text-content/50 hover:bg-content/5 hover:text-content"
                    }`}
                  >
                    <MoreHorizontal className="size-3.5" strokeWidth={1.75} aria-hidden />
                  </button>
                  <Popover
                    open={menuOpen}
                    anchor={menuButton}
                    side="bottom"
                    align="start"
                    gap={4}
                    width={200}
                    constrainHeight={false}
                    role="menu"
                    aria-label={t("automations.actions")}
                    onDismiss={() => setMenuOpen(false)}
                    className="p-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete();
                      }}
                      className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-red-300/90 hover:bg-red-500/15"
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden />
                      {t("automations.delete")}
                    </button>
                  </Popover>
                </>
              ) : null}
            </div>
          </header>
          {historyAvailable ? (
            <div
              role="tablist"
              aria-label={t("automations.view_aria")}
              className="flex h-9 items-stretch gap-4"
            >
              <PageTab
                id={settingsTabId}
                controls={tabPanelId}
                label={t("automations.tab_settings")}
                selected={!showingHistory}
                onSelect={() => setTab("settings")}
              />
              <PageTab
                id={historyTabId}
                controls={tabPanelId}
                label={t("automations.history")}
                selected={showingHistory}
                onSelect={() => setTab("history")}
              />
            </div>
          ) : (
            <div className="pb-5" />
          )}
        </div>
      </div>

      <div
        ref={lockOverscroll}
        id={historyAvailable ? tabPanelId : undefined}
        role={historyAvailable ? "tabpanel" : undefined}
        aria-labelledby={
          historyAvailable
            ? showingHistory
              ? historyTabId
              : settingsTabId
            : undefined
        }
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
      >
        {!showingHistory ? (
          <div className="mx-auto w-full max-w-5xl space-y-8 px-8 py-5 pb-10">
            <section>
              <SectionTitle>{t("automations.section_triggers")}</SectionTitle>
              <div className="mt-3 rounded-md border border-content/10">
                {draft.triggers.length > 0 ? (
                  <ul className="px-3 py-1.5">
                    {draft.triggers.map((trigger) => (
                      <li key={trigger.id}>
                        <TriggerRow
                          trigger={trigger}
                          cwd={draft.cwd}
                          onChange={updateTrigger}
                          onRemove={() =>
                            setTriggers(
                              draft.triggers.filter(
                                (entry) => entry.id !== trigger.id,
                              ),
                            )
                          }
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
                {draft.triggers.length > 0 ? (
                  <div className="border-t border-content/8" />
                ) : null}
                <button
                  ref={triggerButton}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={triggerOpen}
                  disabled={draft.triggers.length >= 20}
                  onClick={() => {
                    setTriggerQuery("");
                    setTriggerCategory(null);
                    setTriggerOpen((open) => !open);
                  }}
                  className={`flex h-12 w-full items-center gap-2 px-3 text-left text-[13px] text-content/55 transition-colors duration-150 ease-out hover:bg-content/4 hover:text-content disabled:pointer-events-none disabled:opacity-40 ${
                    draft.triggers.length > 0 ? "rounded-b-md" : "rounded-md"
                  }`}
                >
                  <Plus className="size-3.5" aria-hidden />
                  {t("automations.add_trigger")}
                </button>
              </div>
              <Popover
                open={triggerOpen}
                anchor={triggerButton}
                side="bottom"
                align="start"
                gap={4}
                width={250}
                role="menu"
                aria-label={t("automations.choose_trigger")}
                layer={LAYER.popover}
                ignore="[data-trigger-submenu]"
                onDismiss={() => {
                  setTriggerCategory(null);
                  setTriggerOpen(false);
                }}
                className="overflow-hidden"
              >
                <label className="flex h-11 items-center gap-2.5 border-b border-stroke px-3 text-content/45 focus-within:text-content/70">
                  <Search className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                  <span className="sr-only">
                    {t("automations.search_triggers")}
                  </span>
                  <input
                    autoFocus
                    value={triggerQuery}
                    onChange={(event) => setTriggerQuery(event.target.value)}
                    placeholder={t("automations.search_triggers")}
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
                  />
                </label>
                <div className="p-1">
                  {triggerCategories.map((option) => {
                    const ready = triggerReady(option.value);
                    return (
                      <button
                        key={option.value}
                        ref={(node) => {
                          if (node)
                            triggerCategoryAnchors.current[option.value] = node;
                          else
                            delete triggerCategoryAnchors.current[option.value];
                        }}
                        type="button"
                        role="menuitem"
                        aria-haspopup={ready ? "menu" : undefined}
                        aria-expanded={triggerCategory === option.value}
                        aria-disabled={ready ? undefined : true}
                        title={
                          ready
                            ? undefined
                            : t("automations.connect_settings", {
                                provider: option.labelKey
                                  ? t(option.labelKey)
                                  : (option.label ?? ""),
                              })
                        }
                        onMouseEnter={() =>
                          setTriggerCategory(ready ? option.value : null)
                        }
                        onFocus={() =>
                          setTriggerCategory(ready ? option.value : null)
                        }
                        onClick={() => {
                          if (!ready) return;
                          setTriggerCategory(option.value);
                        }}
                        className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${
                          !ready
                            ? "cursor-default text-content/35"
                            : triggerCategory === option.value
                              ? "bg-selection text-content"
                              : "text-content/70 hover:bg-content/5 hover:text-content"
                        }`}
                      >
                        <TriggerMark
                          kind={option.value}
                          className="size-3.5 shrink-0"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {option.labelKey
                            ? t(option.labelKey)
                            : (option.label ?? "")}
                        </span>
                        {ready ? (
                          <ChevronRight className="size-3.5 text-content/45" aria-hidden />
                        ) : (
                          <span className="shrink-0 text-[11px] text-content/35">
                            {t("automations.not_connected")}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {triggerCategories.length === 0 ? (
                    <p className="px-2 py-5 text-center text-[12px] text-content/40">
                      {t("automations.no_trigger_match")}
                    </p>
                  ) : null}
                </div>
              </Popover>
              <Popover
                open={
                  triggerOpen &&
                  triggerCategory != null &&
                  triggerCategories.some(
                    (option) => option.value === triggerCategory,
                  ) &&
                  triggerReady(triggerCategory)
                }
                anchor={
                  triggerCategory
                    ? (triggerCategoryAnchors.current[triggerCategory] ?? null)
                    : null
                }
                side="right"
                align="start"
                gap={4}
                width={220}
                maxHeight={360}
                role="menu"
                aria-label={
                  triggerCategory
                    ? t("automations.events_aria", {
                        name: triggerName(triggerCategory, t),
                      })
                    : undefined
                }
                layer={LAYER.submenu}
                data-trigger-submenu
                onDismiss={(reason) => {
                  if (reason === "escape") setTriggerCategory(null);
                }}
                className="overflow-y-auto p-1"
              >
                {triggerCategory
                  ? TRIGGER_EVENTS[triggerCategory].map((event) => (
                      <button
                        key={event.value}
                        type="button"
                        role="menuitem"
                        onClick={() => selectTrigger(triggerCategory, event)}
                        className="flex h-9 w-full items-center rounded-lg px-2 text-left text-[13px] text-content/75 hover:bg-content/5 hover:text-content"
                      >
                        {t(event.labelKey)}
                      </button>
                    ))
                  : null}
              </Popover>
            </section>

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
                        onChange={(runtimeMode) =>
                          update("runtimeMode", runtimeMode)
                        }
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
                    value={
                      draft.workspaceMode === "worktree"
                        ? "worktree"
                        : "current"
                    }
                    options={WORKSPACE_OPTIONS.map((option) => ({
                      value: option.value,
                      label: t(option.labelKey),
                    }))}
                    onChange={(value) =>
                      onChange({
                        ...draft,
                        workspaceMode:
                          value === "worktree" ? "worktree" : "current",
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
                    onChange={(value) =>
                      update("reuseSession", value === "reuse")
                    }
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
        ) : (
          <section className="mx-auto w-full max-w-5xl px-8 py-5 pb-10">
            <SectionTitle>{t("automations.history")}</SectionTitle>
            {runs.length > 0 ? (
              <div className="mt-3 overflow-hidden rounded-md border border-content/10">
                <div className={`${RUN_GRID} h-10 text-[11px] text-content/40`}>
                  <span>{t("automations.col_trigger")}</span>
                  <span>{t("automations.col_triggered")}</span>
                  <span>{t("automations.col_status")}</span>
                  <span className="text-right">
                    {t("automations.col_duration")}
                  </span>
                </div>
                <ul className="divide-y divide-content/8 border-t border-content/8">
                  {runs.slice(0, 100).map((run) => (
                    <RunRow
                      key={run.id}
                      run={run}
                      draft={draft}
                      onOpenSession={onOpenSession}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <div className="mt-3 rounded-md border border-dashed border-content/10 px-4 py-16 text-center text-[12px] text-content/40">
                {t("automations.no_runs")}
              </div>
            )}
          </section>
        )}
      </div>
    </form>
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
