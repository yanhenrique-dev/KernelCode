import { useCallback, useEffect, useState } from "react";
import {
  listSkills,
  readTextFile,
  type DiscoveredSkill,
} from "../../../platform/tauri/fs";
import {
  invalidateSkills,
  loadDisabledSkillPaths,
  SKILLS_CHANGE_EVENT,
} from "../model/skills";

/** Reads the document behind a catalog row. */
export function readSkillDocument(path: string): Promise<string> {
  return readTextFile(path);
}

/** The discovered catalog, its load error and a refresh that drops the cache. */
export function useSkillsPageCatalog(cwd: string): {
  skills: DiscoveredSkill[] | null;
  error: string | null;
  reload: () => void;
  refresh: () => void;
} {
  const [skills, setSkills] = useState<DiscoveredSkill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSkills(null);
    setError(null);
    listSkills(cwd)
      .then((next) => {
        if (cancelled) return;
        setSkills(next);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, reloadToken]);

  const reload = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  const refresh = (): void => {
    invalidateSkills();
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
    reload();
  };

  return { skills, error, reload, refresh };
}

/** Paths hidden from provider catalogs, kept in sync with other open views. */
export function useSkillsPagePreferences(): {
  disabledPaths: string[];
} {
  const [disabledPaths, setDisabledPaths] = useState<string[]>(() =>
    loadDisabledSkillPaths(),
  );

  useEffect(() => {
    const onChange = (): void => setDisabledPaths(loadDisabledSkillPaths());
    window.addEventListener(SKILLS_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(SKILLS_CHANGE_EVENT, onChange);
  }, []);

  return { disabledPaths };
}
