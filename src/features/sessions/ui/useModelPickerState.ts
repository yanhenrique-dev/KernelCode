import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { AgentModel, ModelSetting } from "../model/models";
import type { HarnessId } from "../model/session";
import { nextAvailableIndex } from "./modelSections";
import { settingValue } from "./modelSettingLabels";
import { keybindingPressed } from "../../settings/model/settings";
import type { ModelSource } from "./modelSource";
import { recentModelsForPicker } from "./useModelPickerCatalog";
import type { MenuEntry, RecentMenu, Submenu } from "./modelPickerTypes";

type Options = {
  current: AgentModel;
  currentRef: { current: AgentModel | null };
  source: ModelSource;
  pickerHarnesses: readonly HarnessId[];
  entries: readonly MenuEntry[];
  values: Record<string, string>;
  hideSettings: boolean;
  hotkeys: boolean;
  onClose?: () => void;
  onChange: (harness: HarnessId, model: string) => void;
  onSettingsChange: (settings: Record<string, string>) => void;
  refresh: (harness: HarnessId, force?: boolean) => void;
  reloadFavorites: () => void;
  bumpRecents: () => void;
};

export function useModelPickerState({
  current,
  currentRef,
  source,
  pickerHarnesses,
  entries,
  values,
  hideSettings,
  hotkeys,
  onClose,
  onChange,
  onSettingsChange,
  refresh,
  reloadFavorites,
  bumpRecents,
}: Options) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [activeModel, setActiveModel] = useState(0);
  const [activeSetting, setActiveSetting] = useState(0);
  const [recentMenu, setRecentMenu] = useState<RecentMenu | null>(null);
  const [recentActive, setRecentActive] = useState(0);
  const [submenu, setSubmenu] = useState<Submenu | null>(null);
  const [query, setQuery] = useState("");
  const recentMenuId = useId();
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  const recentOpenRef = useRef(recentMenu != null);
  const submenuRef = useRef(submenu);
  const lastHotkey = useRef(0);
  const cursorRef = useRef<HTMLButtonElement>(null);
  const cursorMovedByKey = useRef(false);
  onCloseRef.current = onClose;
  openRef.current = open;
  recentOpenRef.current = recentMenu != null;
  submenuRef.current = submenu;

  const dismiss = useCallback((restore: boolean) => {
    setOpen(false);
    setRecentMenu(null);
    setSubmenu(null);
    if (restore) onCloseRef.current?.();
  }, []);

  const togglePicker = useCallback(() => {
    if (openRef.current) dismiss(true);
    else {
      setRecentMenu(null);
      setOpen(true);
    }
  }, [dismiss]);

  const prefetchCatalogs = useCallback(() => {
    if (openRef.current) return;
    const live = currentRef.current;
    if (!live) return;
    source.refresh([live.harness], true);
  }, [source, currentRef]);

  const openRecentMenu = useCallback(() => {
    const selected = currentRef.current;
    if (!selected) return;
    const models = recentModelsForPicker(selected, source, pickerHarnesses);
    if (models.length === 0) return;
    const selectedIndex = models.findIndex((item) => item.id === selected.id);
    setOpen(false);
    setSubmenu(null);
    setRecentActive(selectedIndex >= 0 ? selectedIndex : 0);
    setRecentMenu({ models });
  }, [source, pickerHarnesses, currentRef]);

  const toggleRecentMenu = useCallback(() => {
    if (recentOpenRef.current) {
      setRecentMenu(null);
      onCloseRef.current?.();
    } else {
      openRecentMenu();
    }
  }, [openRecentMenu]);

  const toggleFromHotkey = useCallback(() => {
    const now = performance.now();
    if (now - lastHotkey.current < 80) return;
    lastHotkey.current = now;
    toggleRecentMenu();
  }, [toggleRecentMenu]);

  useEffect(() => {
    if (!open) return;
    refresh(current.harness, true);
    setActive(0);
    // Beside-picker mode leaves only the Model row; open its list directly
    // instead of making it one more hover step.
    setSubmenu(hideSettings ? { kind: "models" } : null);
    setQuery("");
    reloadFavorites();
    // Recents load synchronously at mount; bump a version so a reopened
    // picker sees picks made by other surfaces.
    bumpRecents();
  }, [
    open,
    current.harness,
    hideSettings,
    reloadFavorites,
    refresh,
    bumpRecents,
  ]);

  useEffect(() => {
    if (!open || submenu?.kind !== "models") {
      return;
    }
    refresh(current.harness, true);
  }, [open, submenu?.kind, current.harness, refresh]);

  useEffect(() => {
    if (!open) return;
    setActive((index) => Math.min(index, Math.max(0, entries.length - 1)));
  }, [entries.length, open]);

  useEffect(() => {
    if (submenu?.kind !== "setting") return;
    const value = settingValue(submenu.setting, values);
    const index = submenu.setting.options.findIndex(
      (option) => option.value === value,
    );
    setActiveSetting(index >= 0 ? index : 0);
  }, [submenu, values]);

  useEffect(() => {
    const inBlockingUi = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      if (target.closest(".kernelcode-terminal")) return true;
      return Boolean(
        target.closest(
          "[data-file-picker], [data-branch-picker], [data-skill-picker], [data-mention-picker], [data-access-picker], [data-model-control]",
        ),
      );
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const mod = event.metaKey || event.ctrlKey;
      const defaultSwitch =
        mod &&
        !event.altKey &&
        !event.shiftKey &&
        (event.key === "." || event.code === "Period");
      if (
        hotkeys &&
        keybindingPressed("App: Switch Model", event, defaultSwitch)
      ) {
        if (!openRef.current && inBlockingUi(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        toggleFromHotkey();
        return;
      }
      if (!openRef.current || event.key !== "Escape") return;
      event.preventDefault();
      // Same-node listeners on window are not stopped by stopPropagation;
      // the open popovers register their own Escape listener here too, so
      // only stopImmediatePropagation keeps the layered close below from
      // also cascading into them.
      event.stopImmediatePropagation();
      // A nested submenu or flyout gets the first Escape; the menu itself
      // gets the second. Beside-picker mode has no outer menu, so the
      // flyout closes directly.
      if (!hideSettings && submenuRef.current != null) {
        setSubmenu(null);
        return;
      }
      dismiss(true);
    };

    const onMenu = () => {
      if (!hotkeys) return;
      if (inBlockingUi(document.activeElement)) return;
      toggleFromHotkey();
    };

    window.addEventListener("keydown", onKey, true);
    window.addEventListener("open_model_picker", onMenu);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("open_model_picker", onMenu);
    };
  }, [hotkeys, source, toggleFromHotkey, hideSettings, dismiss]);

  const pickModel = useCallback(
    (item: AgentModel) => {
      if (!pickerHarnesses.includes(item.harness)) return;
      if (!source.available(item.harness)) return;
      onChange(item.harness, item.id);
      dismiss(true);
    },
    [source, onChange, dismiss, pickerHarnesses],
  );

  useEffect(() => {
    if (!recentMenu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const next = nextAvailableIndex(
          recentMenu.models,
          recentActive,
          direction,
          (item) => source.available(item.harness),
        );
        if (next >= 0) setRecentActive(next);
        return;
      }
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      const item = recentMenu.models[recentActive];
      if (item) pickModel(item);
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recentActive, recentMenu, pickModel, source]);

  const setSetting = useCallback(
    (setting: ModelSetting, value: string) => {
      onSettingsChange({ ...values, [setting.id]: value });
    },
    [onSettingsChange, values],
  );

  const pickSetting = useCallback(
    (setting: ModelSetting, value: string) => {
      setSetting(setting, value);
      dismiss(true);
    },
    [setSetting, dismiss],
  );

  const moveCursor = useCallback((index: number, byKeyboard: boolean) => {
    cursorMovedByKey.current = byKeyboard;
    setActiveModel(index);
  }, []);

  const moveModelCursor = useCallback(
    (rows: AgentModel[], direction: 1 | -1) => {
      const next = nextAvailableIndex(rows, activeModel, direction, (item) =>
        source.available(item.harness),
      );
      if (next >= 0) moveCursor(next, true);
    },
    [activeModel, source, moveCursor],
  );

  useEffect(() => {
    if (!cursorMovedByKey.current) return;
    cursorMovedByKey.current = false;
    cursorRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeModel]);

  const showEntrySubmenu = useCallback((entry: MenuEntry) => {
    if (entry.kind === "model") {
      setSubmenu({ kind: "models" });
      return;
    }
    if (entry.setting.kind === "select") {
      setSubmenu({ kind: "setting", setting: entry.setting });
      return;
    }
    setSubmenu(null);
  }, []);

  const moveEntry = useCallback(
    (direction: 1 | -1) => {
      setSubmenu(null);
      setActive(
        (index) => (index + direction + entries.length) % entries.length,
      );
    },
    [entries.length],
  );

  return {
    open,
    active,
    setActive,
    activeModel,
    setActiveModel,
    activeSetting,
    setActiveSetting,
    recentMenu,
    setRecentMenu,
    recentActive,
    setRecentActive,
    submenu,
    setSubmenu,
    query,
    setQuery,
    recentMenuId,
    cursorRef,
    dismiss,
    togglePicker,
    prefetchCatalogs,
    openRecentMenu,
    toggleRecentMenu,
    pickModel,
    pickSetting,
    setSetting,
    moveCursor,
    moveModelCursor,
    showEntrySubmenu,
    moveEntry,
  };
}
