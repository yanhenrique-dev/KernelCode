import { useEffect, useMemo, useRef } from "react";
import type { HarnessId } from "../model/session";
import type { Variant } from "./ModelSettingControl";
import { nextAvailableIndex } from "./modelSections";
import { pickerSettings } from "./modelPickerSettings";
import { useModelPickerCatalog } from "./useModelPickerCatalog";
import { useModelPickerSections } from "./useModelPickerSections";
import { useModelPickerState } from "./useModelPickerState";
import { ModelPickerTrigger } from "./ModelPickerTrigger";
import {
  ModelPickerFlyout,
  ModelPickerMenu,
} from "./ModelPickerMenu";
import { RecentModelsMenu } from "./RecentModelsMenu";
import type { MenuEntry } from "./modelPickerTypes";

export { ModelControlPills, ModelSettingRows } from "./ModelPickerTrigger";

type Props = {
  harness: HarnessId;
  model: string;
  values: Record<string, string>;
  /** Project whose disabled providers are hidden from the picker. */
  project?: string;
  /** Hide option rows from the menu when they render as pills beside the picker. */
  hideSettings?: boolean;
  /** Limit provider tabs for surfaces that only support one harness. */
  allowedHarnesses?: readonly HarnessId[];
  hotkeys?: boolean;
  /** Which way the menus open; the composer sits low, so they open up. */
  side?: "top" | "bottom";
  /**
   * `plain` drops the pill for rows like a details panel's property list;
   * `text` is just the provider and name, for a quiet row beneath a chat
   * input.
   */
  variant?: Variant;
  /** Action label for recovery surfaces that open the same model chooser. */
  triggerLabel?: string;
  /**
   * Classes for the trigger's text, so a narrow surface can hide it and keep
   * just the icon; the button's label still names the choice.
   */
  labelClassName?: string;
  onChange: (harness: HarnessId, model: string) => void;
  onSettingsChange: (settings: Record<string, string>) => void;
  onClose?: () => void;
};

/** Model selection and settings control shared by the composer and session toolbar. */
export function ModelPicker({
  harness,
  model,
  values,
  project,
  hideSettings = false,
  allowedHarnesses,
  hotkeys = false,
  side = "top",
  variant = "pill",
  triggerLabel,
  labelClassName = "",
  onChange,
  onSettingsChange,
  onClose,
}: Props) {
  const catalog = useModelPickerCatalog({
    harness,
    model,
    project,
    allowedHarnesses,
  });
  const current = catalog.current;

  const settings = useMemo(() => {
    void catalog.catalogVersion;
    // In beside-picker mode every option row renders as a toolbar pill, so the
    // menu lists models only.
    return hideSettings ? [] : pickerSettings(current);
  }, [catalog.catalogVersion, current, hideSettings]);
  const entries = useMemo<MenuEntry[]>(
    () => [
      ...settings.map((setting) => ({
        kind: "setting" as const,
        setting,
      })),
      { kind: "model" as const },
    ],
    [settings],
  );

  const state = useModelPickerState({
    current,
    currentRef: catalog.currentRef,
    source: catalog.source,
    pickerHarnesses: catalog.pickerHarnesses,
    entries,
    values,
    hideSettings,
    hotkeys,
    onClose,
    onChange,
    onSettingsChange,
    refresh: catalog.refresh,
    reloadFavorites: catalog.reloadFavorites,
    bumpRecents: catalog.bumpRecents,
  });
  const sectionState = useModelPickerSections({
    visibleModels: catalog.visibleModels,
    visibleFavorites: catalog.visibleFavorites,
    visibleRecents: catalog.visibleRecents,
    currentId: current.id,
    query: state.query,
  });

  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const { open, submenu, query, setActiveModel } = state;

  useEffect(() => {
    if (!open || submenu?.kind !== "models") return;
    const index = sectionState.expandedRows.findIndex(
      (item) => item.id === current.id,
    );
    const next =
      index >= 0
        ? index
        : nextAvailableIndex(sectionState.expandedRows, -1, 1, (item) =>
            catalog.source.available(item.harness),
          );
    setActiveModel(next >= 0 ? next : 0);
  }, [
    open,
    submenu?.kind,
    query,
    sectionState.expandedRows,
    current.id,
    catalog.source,
    setActiveModel,
  ]);

  return (
    <>
      <ModelPickerTrigger
        buttonRef={button}
        current={current}
        values={values}
        catalogFailed={catalog.catalogFailed}
        open={open}
        recentOpen={state.recentMenu != null}
        hideSettings={hideSettings}
        variant={variant}
        triggerLabel={triggerLabel}
        labelClassName={labelClassName}
        onToggle={state.togglePicker}
        onOpenRecent={state.openRecentMenu}
        onPrefetch={state.prefetchCatalogs}
      />

      {open && hideSettings ? (
        <ModelPickerFlyout
          anchor={button}
          side={side}
          onDismiss={(reason) => state.dismiss(reason === "escape")}
          harness={current.harness}
          sections={sectionState.sections}
          isExpanded={sectionState.isExpanded}
          expandedRows={sectionState.expandedRows}
          currentId={current.id}
          active={state.activeModel}
          query={state.query}
          favorites={catalog.favorites}
          values={values}
          searchRef={search}
          onQuery={state.setQuery}
          onToggleSection={sectionState.toggleSection}
          activeRef={state.cursorRef}
          onMoveCursor={state.moveCursor}
          onPick={state.pickModel}
          onToggleFavorite={catalog.toggleFavorite}
          allExpanded={sectionState.allExpanded}
          onToggleAll={sectionState.toggleAllSections}
        />
      ) : null}

      {open && !hideSettings ? (
        <ModelPickerMenu
          anchor={button}
          side={side}
          current={current}
          entries={entries}
          active={state.active}
          onActive={state.setActive}
          submenu={submenu}
          onSubmenu={state.setSubmenu}
          showEntrySubmenu={state.showEntrySubmenu}
          moveEntry={state.moveEntry}
          values={values}
          setSetting={state.setSetting}
          pickSetting={state.pickSetting}
          activeSetting={state.activeSetting}
          setActiveSetting={state.setActiveSetting}
          activeModel={state.activeModel}
          moveCursor={state.moveCursor}
          moveModelCursor={state.moveModelCursor}
          pickModel={state.pickModel}
          query={state.query}
          setQuery={state.setQuery}
          searchRef={search}
          cursorRef={state.cursorRef}
          sections={sectionState.sections}
          isExpanded={sectionState.isExpanded}
          expandedRows={sectionState.expandedRows}
          favorites={catalog.favorites}
          onToggleSection={sectionState.toggleSection}
          onToggleFavorite={catalog.toggleFavorite}
          allExpanded={sectionState.allExpanded}
          onToggleAll={sectionState.toggleAllSections}
          onDismiss={() => state.dismiss(false)}
        />
      ) : null}

      <RecentModelsMenu
        anchor={button}
        side={side}
        menu={state.recentMenu}
        active={state.recentActive}
        onActive={state.setRecentActive}
        menuId={state.recentMenuId}
        currentId={current.id}
        source={catalog.source}
        onPick={state.pickModel}
        onDismiss={() => state.setRecentMenu(null)}
        onClose={onClose}
      />
    </>
  );
}
