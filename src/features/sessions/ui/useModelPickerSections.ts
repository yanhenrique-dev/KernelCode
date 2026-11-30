import { useCallback, useMemo, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { matchModelSource, type AgentModel } from "../model/models";
import {
  buildSections,
  flattenExpanded,
  isPinnedSection,
} from "./modelSections";
import {
  loadOpenModelSections,
  saveOpenModelSections,
} from "../data/modelSectionPrefs";

export function useModelPickerSections(options: {
  visibleModels: AgentModel[];
  visibleFavorites: AgentModel[];
  visibleRecents: AgentModel[];
  currentId: string;
  query: string;
}) {
  const { visibleModels, visibleFavorites, visibleRecents, currentId, query } =
    options;
  const { t } = useLocale();
  const needle = query.trim().toLowerCase();
  const matchesSource = useCallback(
    (item: AgentModel) => matchModelSource(item, needle),
    [needle],
  );

  const sections = useMemo(() => {
    const models = needle ? visibleModels.filter(matchesSource) : visibleModels;
    const favorites = needle
      ? visibleFavorites.filter(matchesSource)
      : visibleFavorites;
    const recents = needle
      ? visibleRecents.filter(matchesSource)
      : visibleRecents;
    return buildSections(models, recents, favorites, t);
  }, [
    needle,
    visibleModels,
    visibleFavorites,
    visibleRecents,
    matchesSource,
    t,
  ]);

  const defaultOpenSections = useMemo(() => {
    const open = new Set<string>();
    for (const section of sections) {
      if (
        isPinnedSection(section.id) ||
        section.models.some((item) => item.id === currentId)
      ) {
        open.add(section.id);
      }
    }
    return open;
  }, [sections, currentId]);

  const [sectionOpen, setSectionOpen] = useState<Set<string> | null>(() =>
    loadOpenModelSections(),
  );

  const isExpanded = useCallback(
    (id: string) => {
      if (query.trim()) return true;
      if (sectionOpen) return sectionOpen.has(id);
      return defaultOpenSections.has(id);
    },
    [sectionOpen, defaultOpenSections, query],
  );

  const toggleSection = useCallback(
    (id: string) => {
      setSectionOpen((previous) => {
        const open = new Set(previous ?? defaultOpenSections);
        if (open.has(id)) open.delete(id);
        else open.add(id);
        saveOpenModelSections(open);
        return open;
      });
    },
    [defaultOpenSections],
  );

  const expandedRows = useMemo(
    () => flattenExpanded(sections, isExpanded),
    [sections, isExpanded],
  );

  const allExpanded =
    sections.length > 0 && sections.every((section) => isExpanded(section.id));
  const toggleAllSections = useCallback(() => {
    // An active search filters the section list; expand/collapse-all over the
    // filtered view would drop saved state for the hidden sections, so the
    // button is disabled in that state. Guard anyway.
    if (query.trim()) return;
    const open = allExpanded
      ? new Set<string>()
      : new Set(sections.map((section) => section.id));
    setSectionOpen(open);
    saveOpenModelSections(open);
  }, [allExpanded, sections, query]);

  return {
    sections,
    isExpanded,
    toggleSection,
    expandedRows,
    allExpanded,
    toggleAllSections,
  };
}
