import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { confirmAction } from "../../../shared/lib/dialogs";
import { looksLikeProject, type RecentProject } from "../../projects/model/recents";
import { inProjectScope } from "../../projects/model/projectScope";
import {
  defaultSessionChoice,
  firstEnabledHarness,
  modelsFor,
  preferredModelId,
} from "../../sessions/model/models";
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
  draftFromAutomation,
  draftFromTemplate,
  newAutomationDraft,
  type Automation,
  type AutomationDraft,
  type AutomationRun,
} from "../model/automations";
import type { AutomationTemplate } from "../model/automationTemplates";

export type AutomationsControllerProps = {
  cwd?: string;
  scopeProject?: string;
  recents: RecentProject[];
  onLaunch: (
    automation: Automation,
    run: AutomationRun,
  ) => void | Promise<void>;
  onOpenSession: (sessionId: string) => void | Promise<void>;
};

let rememberedAutomationId: string | null = null;

export function useAutomationsController({
  cwd,
  scopeProject,
  recents,
  onLaunch,
  onOpenSession,
}: AutomationsControllerProps) {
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
  const activeId =
    !pickerOpen && selected
      ? draft
        ? draft.id === selected.id
          ? selected.id
          : null
        : selected.id
      : null;

  return {
    scoped,
    runs,
    query,
    setQuery,
    loading,
    error,
    selected,
    draft,
    setDraft,
    pickerOpen,
    saving,
    running,
    editorDraft,
    activeId,
    beginCreate,
    beginBlank,
    beginFromTemplate,
    closeEditor: () => {
      setDraft(null);
      if (!editorDraft?.id) setPickerOpen(true);
    },
    save: onSave,
    run: onRun,
    remove: onDelete,
    toggle: onToggle,
    select: (automation: Automation) => {
      setPickerOpen(false);
      setDraft(null);
      setSelectedId(automation.id);
    },
    openSession: async (sessionId: string) => {
      try {
        await onOpenSession(sessionId);
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    },
  };
}
