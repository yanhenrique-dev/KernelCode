import { useState } from "react";
import { copyText } from "../../../platform/tauri/clipboard";
import { revealItemInDir } from "../../../platform/tauri/opener";
import type { Translate } from "../../../shared/lib/locale";
import {
  createBlankSkill,
  invalidateSkills,
  saveDisabledSkillPaths,
  SKILLS_CHANGE_EVENT,
} from "../model/skills";

/** Toggle, reveal, copy and create actions, with their inline error. */
export function useSkillsPageActions({
  cwd,
  disabledPaths,
  t,
  onCreated,
}: {
  cwd: string;
  disabledPaths: readonly string[];
  t: Translate;
  onCreated: () => void;
}) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const onToggle = (path: string, enabled: boolean): void => {
    const next = enabled
      ? disabledPaths.filter((item) => item !== path)
      : [...disabledPaths, path];
    try {
      saveDisabledSkillPaths(next);
      setActionError(null);
    } catch {
      setActionError(t("settings.skills.error.save_preference"));
    }
  };

  const onReveal = (path: string): void => {
    setActionError(null);
    void revealItemInDir(path).catch((err: unknown) => {
      setActionError(
        t("settings.skills.error.open_folder", {
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    });
  };

  const onCopyPath = (path: string): void => {
    setActionError(null);
    void copyText(path).catch(() => {
      setActionError(t("settings.skills.error.copy_path"));
    });
  };

  const onCreate = (name: string, scope: "project" | "user"): void => {
    setBusy(true);
    setCreateError(null);
    void createBlankSkill({ cwd, name, scope })
      .then(() => {
        invalidateSkills();
        window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
        setAdding(false);
        onCreated();
      })
      .catch((err: unknown) => {
        setCreateError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setBusy(false));
  };

  const toggleAdding = (): void => {
    setAdding((value) => !value);
    setCreateError(null);
  };

  const cancelAdding = (): void => {
    setAdding(false);
    setCreateError(null);
  };

  return {
    actionError,
    adding,
    busy,
    createError,
    onToggle,
    onReveal,
    onCopyPath,
    onCreate,
    toggleAdding,
    cancelAdding,
  };
}

export type SkillsPageActions = ReturnType<typeof useSkillsPageActions>;
