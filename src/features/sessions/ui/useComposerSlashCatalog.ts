import { useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import {
  hasNativeCommands,
  rankSkills,
} from "../../skills/model/skills";
import type { HarnessId } from "../model/session";
import { composerSlashItems } from "./composerSlashItems";
import { useComposerSkills } from "./useComposerSkills";

type Options = {
  harness: HarnessId;
  remote: boolean;
  hideTopBar: boolean;
  canSaveDraft: boolean;
  remotePlan: boolean;
  pickerOpen: boolean;
  query: string;
  executionCwd: string;
  sessionId?: string;
  setSkillActive: Dispatch<SetStateAction<number>>;
};

/**
 * The slash catalog, its ranked rows and the names that mark a leading mode
 * command. Goal comes from the harness, not the async skill files.
 */
export function useComposerSlashCatalog({
  harness,
  remote,
  hideTopBar,
  canSaveDraft,
  remotePlan,
  pickerOpen,
  query,
  executionCwd,
  sessionId,
  setSkillActive,
}: Options) {
  const skillCatalog = useComposerSkills({
    harness,
    executionCwd,
    sessionId,
    pickerOpen: pickerOpen && !remote,
  });
  const skills = skillCatalog.skills;
  const hasGoalSkill = !remote && hasNativeCommands(harness);

  const slashItems = useMemo(
    () =>
      composerSlashItems({
        remote,
        remotePlan,
        hideTopBar,
        canSaveDraft,
        harness,
        skills,
      }),
    [canSaveDraft, harness, hideTopBar, remote, remotePlan, skills],
  );
  const skillLimit = hasNativeCommands(harness)
    ? Number.POSITIVE_INFINITY
    : undefined;
  const rankedSkills = rankSkills(slashItems, query, skillLimit);
  const skillNames = useMemo(
    () => new Set(slashItems.map((skill) => skill.invocation)),
    [slashItems],
  );

  useEffect(() => {
    setSkillActive((index) =>
      rankedSkills.length === 0 ? 0 : Math.min(index, rankedSkills.length - 1),
    );
  }, [rankedSkills.length, setSkillActive]);

  return {
    rankedSkills,
    skillNames,
    hasGoalSkill,
    refreshSkills: skillCatalog.refresh,
  };
}
