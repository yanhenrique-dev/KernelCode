import { useSyncExternalStore } from "react";

import {
  loadLocalePreference,
  saveLocalePreference,
  subscribeLocale,
  useLocale,
} from "../../../shared/lib/locale";
import { Globe } from "../../../shared/ui/icons";
import {
  disableNotesAccess,
  enableNotesAccess,
} from "../../notes/data/notesAccess";
import { looksLikeProject } from "../../projects/model/recents";
import {
  loadAgentNotesEnabled,
  loadLiveAgentsEnabled,
  loadNotesEnabled,
  saveAgentNotesEnabled,
  saveLiveAgentsEnabled,
  saveNotesEnabled,
  subscribeAgentNotesEnabled,
  subscribeLiveAgentsEnabled,
  subscribeNotesEnabled,
} from "../model/settings";
import {
  loadVisualEffectsPreference,
  saveVisualEffectsPreference,
  subscribeVisualEffects,
} from "../data/visualEffects";
import { Group, Row, Segmented, Select, Toggle } from "./controls";

/**
 * Language and the workspace behaviours that change what agents and the UI
 * share. The Notes grant is scoped to the session that owns this window, so
 * the section receives that identity instead of reading it from a store.
 */
export function GeneralWorkspaceSection({
  notesSessionId,
  notesCwd,
}: {
  /** Session whose notes-only grant the toggle grants or revokes. */
  notesSessionId?: string;
  notesCwd?: string;
}) {
  const { t } = useLocale();
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
  );
  const agentNotesEnabled = useSyncExternalStore(
    subscribeAgentNotesEnabled,
    loadAgentNotesEnabled,
  );
  const liveAgentsEnabled = useSyncExternalStore(
    subscribeLiveAgentsEnabled,
    loadLiveAgentsEnabled,
  );
  const localePreference = useSyncExternalStore(
    subscribeLocale,
    loadLocalePreference,
  );

  const onNotesEnabled = (next: boolean) => {
    saveNotesEnabled(next);
  };

  const onAgentNotesEnabled = (next: boolean) => {
    saveAgentNotesEnabled(next);
    // Rust checks window.label and revokes by session, so only the active
    // session of this window is affected. Without a project the flag is saved
    // and the grant is attempted on the next submit, when cwd is known.
    if (!notesSessionId) return;
    if (next) {
      if (!notesCwd || !looksLikeProject(notesCwd)) return;
      void enableNotesAccess(notesSessionId, notesCwd).catch(() => undefined);
    } else {
      void disableNotesAccess(notesSessionId).catch(() => undefined);
    }
  };

  const onLiveAgentsEnabled = (next: boolean) => {
    saveLiveAgentsEnabled(next);
  };

  return (
    <Group
      title={t("settings.general.workspace.title")}
      description={t("settings.general.workspace.description")}
    >
      <Row
        id="language"
        label={t("settings.general.language.label")}
        description={t("settings.general.language.description")}
      >
        <Select
          label={t("settings.general.language.label")}
          value={localePreference}
          options={[
            {
              value: "system",
              label: t("settings.general.language.option.system"),
              icon: <Globe aria-hidden className="size-3.5" />,
            },
            {
              value: "en",
              label: t("settings.general.language.option.english"),
            },
            {
              value: "pt-BR",
              label: t("settings.general.language.option.portuguese"),
            },
          ]}
          onChange={(value) =>
            saveLocalePreference(
              value === "system" || value === "en" || value === "pt-BR"
                ? value
                : "system",
            )
          }
        />
      </Row>
      <Row
        id="notes"
        label={t("settings.general.notes.label")}
        description={t("settings.general.notes.description")}
      >
        <Toggle
          label={t("settings.general.notes.toggle")}
          on={notesEnabled}
          onChange={onNotesEnabled}
        />
      </Row>
      <Row
        id="agent-notes"
        label={t("settings.general.agent_notes.label")}
        description={t("settings.general.agent_notes.description")}
      >
        <Toggle
          label={t("settings.general.agent_notes.toggle")}
          on={agentNotesEnabled}
          onChange={onAgentNotesEnabled}
        />
      </Row>
      <Row
        id="working-agents"
        label={t("settings.general.working_agents.label")}
        description={t("settings.general.working_agents.description")}
      >
        <Toggle
          label={t("settings.general.working_agents.toggle")}
          on={liveAgentsEnabled}
          onChange={onLiveAgentsEnabled}
        />
      </Row>
      <VisualEffectsRow />
    </Group>
  );
}

function VisualEffectsRow() {
  const { t } = useLocale();
  const visualEffects = useSyncExternalStore(
    subscribeVisualEffects,
    loadVisualEffectsPreference,
  );

  return (
    <Row
      id="visual-effects"
      label={t("settings.general.visual_effects.label")}
      description={
        <>
          {t("settings.general.visual_effects.description")}
          <span className="mt-1 block text-xs text-content/60">
            {t("settings.general.visual_effects.hint_auto")}
          </span>
        </>
      }
    >
      <Segmented
        label={t("settings.general.visual_effects.label")}
        value={visualEffects}
        options={[
          {
            value: "auto",
            label: t("settings.general.visual_effects.option.auto"),
          },
          {
            value: "full",
            label: t("settings.general.visual_effects.option.full"),
          },
          {
            value: "reduced",
            label: t("settings.general.visual_effects.option.reduced"),
          },
        ]}
        onChange={(next) => saveVisualEffectsPreference(next)}
      />
    </Row>
  );
}
