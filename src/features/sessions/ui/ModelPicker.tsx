import { useLocale } from "../../../shared/lib/locale";
import { Switch } from "../../../shared/ui/Switch";
import {
  Check,
  ChevronDown,
  ChevronRight,
} from "../../../shared/ui/icons";
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  hasLiveCatalog,
  matchModelSource,
  getModelSnapshot,
  getPickerVisibilitySnapshot,
  isFastSettingId,
  loadRecentModelChoices,
  modelEffortSetting,
  recentPickerModels,
  subscribeModels,
  subscribePickerVisibility,
  visibleModelProviders,
  type AgentModel,
  type ModelSetting,
} from "../model/models";
import {
  isProviderHidden,
  projectProvidersRevision,
  subscribeProjectProviders,
} from "../model/projectProviders";
import {
  harnessUnavailableHint,
  subscribeHarnessAvailability,
  getHarnessAvailabilitySnapshot,
} from "../../../integrations/harness/core/availability";
import { catalogStatus } from "../model/catalog";
import { useModelSource, type ModelSource } from "./modelSource";
import { useModelFavorites } from "./useModelFavorites";
import { HARNESS_TITLE, type HarnessId } from "../model/session";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { LAYER } from "../../../shared/lib/layers";
import { HarnessIcon } from "./HarnessIcon";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { Popover } from "../../../shared/ui/Popover";
import { MOD } from "../../../platform/tauri/platform";
import { keybindingPressed } from "../../settings/model/settings";
import {
  buildSections,
  flattenExpanded,
  isPinnedSection,
  loadOpenModelSections,
  nextAvailableIndex,
  saveOpenModelSections,
} from "./modelSections";
import {
  settingLabel,
  settingValue,
  settingValueLabel,
} from "./modelSettingLabels";
import "./ModelPicker.css";
import {
  controlClass,
  isEffortSetting,
  SelectPill,
  SETTING_MENU_WIDTH,
  textControlClass,
} from "./ModelSettingControl";
import { focusSearchOnType, ModelFlyout, SUBMENU_GAP } from "./ModelFlyout";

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

type Variant = "pill" | "plain" | "text";

type MenuEntry = { kind: "setting"; setting: ModelSetting } | { kind: "model" };

type Submenu = { kind: "setting"; setting: ModelSetting } | { kind: "models" };

type RecentMenu = { models: AgentModel[] };

const MENU_WIDTH = 250;
const SELF = "[data-model-picker]";



const SETTING_ORDER = [
  "fast",
  "lead",
  "effort",
  "sidekick",
  "reasoning",
  "reasoningEffort",
  "serviceTier",
  "thinking",
  "variant",
  "agent",
  "context",
];

/** Toolbar pill order: reasoning level first, then the remaining controls. */
const PILL_ORDER = [
  "effort",
  "reasoning",
  "reasoningEffort",
  "variant",
  "lead",
  "sidekick",
  "fast",
  "thinking",
  "serviceTier",
  "context",
];

function sortSettingsByOrder(
  settings: ModelSetting[],
  order: readonly string[],
): ModelSetting[] {
  return [...settings].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

function pickerSettings(model: AgentModel): ModelSetting[] {
  return sortSettingsByOrder(menuVisibleSettings(model), SETTING_ORDER);
}

/** Settings without the OpenCode agent row, which never shows in the menu. */
function menuVisibleSettings(model: AgentModel): ModelSetting[] {
  return (model.settings ?? []).filter(
    (setting) => !(model.harness === "opencode" && setting.id === "agent"),
  );
}

/** Standalone toolbar pills, reasoning level first. */
function pillSettings(model: AgentModel): ModelSetting[] {
  return sortSettingsByOrder(menuVisibleSettings(model), PILL_ORDER);
}

function recentMenuModels(
  current: AgentModel,
  source: ModelSource,
  visible: readonly HarnessId[],
): AgentModel[] {
  return recentPickerModels(
    current,
    loadRecentModelChoices(),
    (id) => source.find(id),
    visible,
  );
}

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
  const { t } = useLocale();
  const source = useModelSource();
  // `subscribeModels`/`getModelSnapshot` are aliases of the catalog store, so
  // one subscription refreshes both the list and the status-derived notice.
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  const catalogFailed =
    !source.id &&
    !hasLiveCatalog(harness) &&
    catalogStatus(harness).state === "failed";
  const availabilityVersion = useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  const visibilityVersion = useSyncExternalStore(
    subscribePickerVisibility,
    getPickerVisibilitySnapshot,
    getPickerVisibilitySnapshot,
  );
  const projectVersion = useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [activeModel, setActiveModel] = useState(0);
  const [activeSetting, setActiveSetting] = useState(0);
  const [submenuList, setSubmenuList] = useState<HTMLDivElement | null>(null);
  const [settingsList, setSettingsList] = useState<HTMLDivElement | null>(null);
  const [recentMenu, setRecentMenu] = useState<RecentMenu | null>(null);
  const [recentList, setRecentList] = useState<HTMLDivElement | null>(null);
  const [recentActive, setRecentActive] = useState(0);
  const [submenu, setSubmenu] = useState<Submenu | null>(null);
  const [activeRow, setActiveRow] = useState<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState("");
  const { favorites, toggleFavorite, reloadFavorites } = useModelFavorites();
  const [sectionOpen, setSectionOpen] = useState<Set<string> | null>(() =>
    loadOpenModelSections(),
  );
  const recentMenuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  const recentOpenRef = useRef(recentMenu != null);
  const submenuRef = useRef(submenu);
  const [recentsVersion, setRecentsVersion] = useState(0);
  const currentRef = useRef<AgentModel | null>(null);
  const lastHotkey = useRef(0);
  const cursorRef = useRef<HTMLButtonElement>(null);
  const cursorMovedByKey = useRef(false);
  onCloseRef.current = onClose;
  openRef.current = open;
  recentOpenRef.current = recentMenu != null;
  submenuRef.current = submenu;

  const current = source.resolve(harness, model);
  currentRef.current = current;
  const settings = useMemo(() => {
    void catalogVersion;
    // In beside-picker mode every option row renders as a toolbar pill, so the
    // menu lists models only.
    return hideSettings ? [] : pickerSettings(current);
  }, [catalogVersion, current, hideSettings]);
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

  const triggerEffortSetting = hideSettings
    ? undefined
    : modelEffortSetting(current);
  const triggerEffortLabel = triggerEffortSetting
    ? settingValueLabel(triggerEffortSetting, values)
    : undefined;
  const triggerModelName = current.name;
  const triggerTitle = [
    HARNESS_TITLE[current.harness],
    current.provider?.name,
    current.name,
    triggerEffortLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  const pickerHarnesses = useMemo(() => {
    void availabilityVersion;
    void visibilityVersion;
    void projectVersion;
    return visibleModelProviders({
      allowed: allowedHarnesses,
      available: (id) => source.available(id),
      probed: source.probed(),
      hidden: (id) => isProviderHidden(project, id),
    });
  }, [
    source,
    allowedHarnesses,
    availabilityVersion,
    visibilityVersion,
    projectVersion,
    project,
  ]);
  const visibleModels = useMemo(() => {
    void catalogVersion;
    const pool: AgentModel[] = [];
    const seen = new Set<string>();
    for (const harness of pickerHarnesses) {
      for (const item of source.modelsFor(harness)) {
        // A model slug is only unique inside its upstream provider: OpenCode
        // lists `hy4-flash-free` (and others) under both `opencode` and
        // `opencode-go`. Key the de-dupe by provider too, so the second
        // account's entry cannot be swallowed by the first one's.
        const key = `${item.harness}\0${item.provider?.id ?? ""}\0${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pool.push(item);
      }
    }
    return pool;
  }, [source, catalogVersion, pickerHarnesses]);

  const visibleFavorites = useMemo(() => {
    void catalogVersion;
    return favorites
      .map((id) => source.find(id))
      .filter(
        (item): item is AgentModel =>
          item != null && pickerHarnesses.includes(item.harness),
      );
  }, [source, catalogVersion, favorites, pickerHarnesses]);

  const visibleRecents = useMemo(() => {
    void recentsVersion;
    return recentMenuModels(current, source, pickerHarnesses);
  }, [source, current, pickerHarnesses, recentsVersion]);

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
        section.models.some((item) => item.id === current.id)
      ) {
        open.add(section.id);
      }
    }
    return open;
  }, [sections, current.id]);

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

  const dismiss = useCallback((restore: boolean) => {
    setOpen(false);
    setRecentMenu(null);
    setSubmenu(null);
    if (restore) onCloseRef.current?.();
  }, []);

  const togglePicker = () => {
    if (openRef.current) dismiss(true);
    else {
      setRecentMenu(null);
      setOpen(true);
    }
  };

  const prefetchCatalogs = useCallback(() => {
    if (openRef.current) return;
    const live = currentRef.current;
    if (!live) return;
    source.refresh([live.harness], true);
  }, [source]);

  const openRecentMenu = useCallback(() => {
    const selected = currentRef.current;
    if (!selected) return;
    const models = recentMenuModels(selected, source, pickerHarnesses);
    if (models.length === 0) return;
    const selectedIndex = models.findIndex((item) => item.id === selected.id);
    setOpen(false);
    setSubmenu(null);
    setRecentActive(selectedIndex >= 0 ? selectedIndex : 0);
    setRecentMenu({ models });
  }, [source, pickerHarnesses]);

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

  // A remote source is rebuilt whenever its catalog arrives. Calling refresh
  // from an effect that depends on `source` would then loop: refresh bumps the
  // catalog version, the refetch builds a new source, and the effect runs again.
  // Read the latest source from a ref instead, keyed only on the real triggers.
  const sourceRef = useRef(source);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    if (!open) return;
    sourceRef.current.refresh([current.harness], true);
    setActive(0);
    // Beside-picker mode leaves only the Model row; open its list directly
    // instead of making it one more hover step.
    setSubmenu(hideSettings ? { kind: "models" } : null);
    setQuery("");
    reloadFavorites();
    // Recents load synchronously at mount; bump a version so a reopened
    // picker sees picks made by other surfaces.
    setRecentsVersion((version) => version + 1);
  }, [open, current.harness, hideSettings, reloadFavorites]);

  useEffect(() => {
    if (!open || submenu?.kind !== "models") {
      return;
    }
    sourceRef.current.refresh([current.harness], true);
  }, [open, submenu?.kind, current.harness]);

  useEffect(() => {
    if (!open) return;
    setActive((index) => Math.min(index, Math.max(0, entries.length - 1)));
  }, [entries.length, open]);

  useEffect(() => {
    if (!open || submenu?.kind !== "models") return;
    const index = expandedRows.findIndex((item) => item.id === current.id);
    const next =
      index >= 0
        ? index
        : nextAvailableIndex(expandedRows, -1, 1, (item) =>
            source.available(item.harness),
          );
    setActiveModel(next >= 0 ? next : 0);
  }, [open, submenu?.kind, query, expandedRows, current.id, source]);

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

  const setSetting = (setting: ModelSetting, value: string) => {
    onSettingsChange({ ...values, [setting.id]: value });
  };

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

  const pickSetting = (setting: ModelSetting, value: string) => {
    setSetting(setting, value);
    dismiss(true);
  };

  const moveCursor = useCallback((index: number, byKeyboard: boolean) => {
    cursorMovedByKey.current = byKeyboard;
    setActiveModel(index);
  }, []);

  const moveModelCursor = (direction: 1 | -1) => {
    const next = nextAvailableIndex(expandedRows, activeModel, direction, (item) =>
      source.available(item.harness),
    );
    if (next >= 0) moveCursor(next, true);
  };

  useEffect(() => {
    if (!cursorMovedByKey.current) return;
    cursorMovedByKey.current = false;
    cursorRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeModel]);

  const showEntrySubmenu = (entry: MenuEntry) => {
    if (entry.kind === "model") {
      setSubmenu({ kind: "models" });
      return;
    }
    if (entry.setting.kind === "select") {
      setSubmenu({ kind: "setting", setting: entry.setting });
      return;
    }
    setSubmenu(null);
  };

  const settingsIntent = useMenuPointerIntent(settingsList, (index) => {
    setActive(index);
    const entry = entries[index];
    if (entry) showEntrySubmenu(entry);
  });
  const settingOptionsIntent = useMenuPointerIntent(
    submenuList,
    setActiveSetting,
  );
  const recentIntent = useMenuPointerIntent(recentList, setRecentActive);

  const moveEntry = (direction: 1 | -1) => {
    setSubmenu(null);
    setActive((index) => (index + direction + entries.length) % entries.length);
  };

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    if (submenu?.kind === "models" && focusSearchOnType(event, search)) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (submenu?.kind === "models") {
        moveModelCursor(1);
      } else if (submenu?.kind === "setting") {
        setActiveSetting((index) =>
          Math.min(submenu.setting.options.length - 1, index + 1),
        );
      } else {
        moveEntry(1);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (submenu?.kind === "models") {
        moveModelCursor(-1);
      } else if (submenu?.kind === "setting") {
        setActiveSetting((index) => Math.max(0, index - 1));
      } else {
        moveEntry(-1);
      }
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const entry = entries[active];
      if (entry) showEntrySubmenu(entry);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSubmenu(null);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (submenu?.kind === "models") {
      const item = expandedRows[activeModel];
      if (item) pickModel(item);
      return;
    }
    if (submenu?.kind === "setting") {
      const option = submenu.setting.options[activeSetting];
      if (option) pickSetting(submenu.setting, option.value);
      return;
    }
    const entry = entries[active];
    if (!entry) return;
    if (entry.kind === "model" || entry.setting.kind === "select") {
      showEntrySubmenu(entry);
      return;
    }
    const value = settingValue(entry.setting, values);
    setSetting(entry.setting, value === "true" ? "false" : "true");
  };

  const showSubmenu =
    open &&
    submenu != null &&
    activeRow != null &&
    activeRow.dataset.modelControlIndex === String(active);
  const recentItem = recentMenu?.models[recentActive];
  const recentHighlightKey =
    recentItem && source.available(recentItem.harness)
      ? String(recentActive)
      : null;

  const flyout = (
    anchor: HTMLButtonElement | { current: HTMLButtonElement | null },
    options: {
      side?: "top" | "bottom";
      onDismiss?: (reason: "outside" | "escape") => void;
    } = {},
  ) => (
    <ModelFlyout
      anchor={anchor}
      side={options.side}
      autoFocusSearch
      onDismiss={options.onDismiss}
      harness={current.harness}
      sections={sections}
      isExpanded={isExpanded}
      expandedRows={expandedRows}
      currentId={current.id}
      active={activeModel}
      query={query}
      favorites={favorites}
      values={values}
      searchRef={search}
      onQuery={setQuery}
      onToggleSection={toggleSection}
      activeRef={cursorRef}
      onMoveCursor={moveCursor}
      onPick={pickModel}
      onToggleFavorite={toggleFavorite}
      allExpanded={allExpanded}
      onToggleAll={toggleAllSections}
    />
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        title={
          triggerLabel
            ? `${triggerLabel} · ${triggerTitle}`
            : `${triggerTitle} · ${t("model.trigger_hint", { mod: MOD })}${
                catalogFailed ? ` · ${t("model.catalog_attention")}` : ""
              }`
        }
        aria-label={
          triggerLabel ??
          `${HARNESS_TITLE[current.harness]}${
            current.provider ? `, ${current.provider.name},` : ""
          } ${current.name}${
            triggerEffortLabel
              ? `, ${t("model.trigger_effort")} ${triggerEffortLabel}`
              : ""
          }${catalogFailed ? `, ${t("model.catalog_attention")}` : ""}`
        }
        aria-keyshortcuts={`${MOD}.`}
        aria-expanded={open || recentMenu != null}
        aria-haspopup={hideSettings ? "dialog" : "menu"}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={prefetchCatalogs}
        onFocus={prefetchCatalogs}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          openRecentMenu();
        }}
        onClick={() => togglePicker()}
        className={
          variant === "text"
            ? textControlClass(open, "shrink-0 gap-1.5")
            : variant === "plain"
              ? `-mx-1.5 flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 text-[12px] text-content/85 ${
                  open ? "bg-content/8" : "hover:bg-content/6"
                }`
              : `flex h-6.5 shrink-0 items-center gap-1 rounded-md px-1.5 ${
                  open
                    ? "bg-toolbar-control text-content"
                    : "bg-toolbar-control text-content hover:bg-toolbar-control-hover"
                }`
        }
      >
        <HarnessIcon
          harness={current.harness}
          className={`${variant === "pill" ? "size-4" : "size-3.5"} shrink-0`}
        />
        <span
          className={`whitespace-nowrap ${variant === "pill" ? "text-[11px]" : ""} ${labelClassName}`}
        >
          {triggerLabel ?? triggerModelName}
        </span>
        {catalogFailed ? (
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full bg-amber-400"
          />
        ) : null}
        {!triggerLabel && triggerEffortLabel ? (
          <span
            className={`shrink-0 text-content/50 ${variant === "pill" ? "text-[11px]" : ""} ${labelClassName}`}
          >
            {triggerEffortLabel}
          </span>
        ) : null}
        {variant === "text" ? null : (
          <ChevronDown
            aria-hidden
            className={`size-3 shrink-0 text-content/50 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            strokeWidth={1.75}
          />
        )}
      </button>

      {open && hideSettings
        ? flyout(button, {
            side,
            onDismiss: (reason) => dismiss(reason === "escape"),
          })
        : null}

      {open && !hideSettings ? (
        <>
          <Popover
            anchor={button}
            side={side}
            width={MENU_WIDTH}
            autoFocus
            dismissOnEscape={false}
            ignore={SELF}
            onDismiss={() => dismiss(false)}
            role="menu"
            aria-label={t("model.menu.settings")}
            tabIndex={-1}
            onKeyDown={onMenuKey}
            data-model-picker
            className="p-1 font-sans"
          >
            <div
              ref={setSettingsList}
              className="relative isolate"
              {...settingsIntent}
            >
              <SlidingMenuHighlight
                activeKey={active >= 0 ? String(active) : null}
                container={settingsList}
              />
              {entries.map((entry, index) => {
                const highlighted = index === active;
                if (entry.kind === "model") {
                  return (
                    <button
                      key="model"
                      ref={highlighted ? setActiveRow : undefined}
                      data-menu-row={index}
                      data-menu-highlight={highlighted ? "" : undefined}
                      data-model-control-index={index}
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={highlighted && showSubmenu}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => showEntrySubmenu(entry)}
                      className="relative z-10 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
                    >
                      <span className="min-w-0 flex-1">
                        {t("model.row.model")}
                      </span>
                      <span className="flex min-w-0 max-w-36 items-center gap-1 text-content/55">
                        <HarnessIcon
                          harness={current.harness}
                          className="size-3.5 shrink-0"
                        />
                        <span className="min-w-0 truncate">{current.name}</span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="size-3.5 shrink-0 text-content/45"
                        strokeWidth={1.75}
                      />
                    </button>
                  );
                }

                const setting = entry.setting;
                const value = settingValue(setting, values);
                const isToggle = setting.kind === "toggle";
                return (
                  <button
                    key={setting.id}
                    ref={highlighted ? setActiveRow : undefined}
                    data-menu-row={index}
                    data-menu-highlight={highlighted ? "" : undefined}
                    data-model-control-index={index}
                    type="button"
                    role={isToggle ? "menuitemcheckbox" : "menuitem"}
                    aria-checked={isToggle ? value === "true" : undefined}
                    aria-haspopup={isToggle ? undefined : "menu"}
                    aria-expanded={
                      !isToggle && highlighted ? showSubmenu : undefined
                    }
                    title={setting.description}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      if (isToggle) {
                        setSetting(
                          setting,
                          value === "true" ? "false" : "true",
                        );
                      } else {
                        showEntrySubmenu(entry);
                      }
                    }}
                    className="relative z-10 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
                  >
                    <span className="min-w-0 flex-1">
                      {settingLabel(setting, t)}
                    </span>
                    {isToggle ? (
                      <span
                        aria-hidden="true"
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                          value === "true" ? "bg-accent" : "bg-content/15"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 size-4 rounded-full bg-content shadow-sm transition-transform ${
                            value === "true"
                              ? "translate-x-4.5"
                              : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    ) : (
                      <>
                        <span className="min-w-0 max-w-28 truncate text-content/55">
                          {settingValueLabel(setting, values)}
                        </span>
                        <ChevronRight
                          aria-hidden
                          className="size-3.5 shrink-0 text-content/45"
                          strokeWidth={1.75}
                        />
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </Popover>

          <Popover
            open={showSubmenu && submenu?.kind === "setting"}
            anchor={activeRow}
            side="right"
            gap={SUBMENU_GAP}
            width={SETTING_MENU_WIDTH}
            layer={LAYER.submenu}
            role="menu"
            aria-label={
              submenu?.kind === "setting"
                ? settingLabel(submenu.setting, t)
                : undefined
            }
            onMouseEnter={() => submenu && setSubmenu(submenu)}
            data-model-picker
            className="p-1 font-sans"
          >
            {submenu?.kind === "setting" ? (
              <div
                key={submenu.setting.id}
                ref={setSubmenuList}
                className="relative isolate"
                {...settingOptionsIntent}
              >
                <SlidingMenuHighlight
                  activeKey={activeSetting >= 0 ? String(activeSetting) : null}
                  container={submenuList}
                />
                {submenu.setting.options.map((option, index) => {
                  const selected =
                    option.value === settingValue(submenu.setting, values);
                  const highlighted = index === activeSetting;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-menu-row={index}
                      data-menu-highlight={highlighted ? "" : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pickSetting(submenu.setting, option.value)}
                      className="relative z-10 flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {option.label}
                      </span>
                      {selected ? (
                        <Check
                          aria-hidden
                          className="size-3.5 shrink-0 text-content/50"
                          strokeWidth={2}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </Popover>

          {showSubmenu && submenu?.kind === "models"
            ? flyout(activeRow)
            : null}
        </>
      ) : null}

      <Popover
        open={recentMenu != null}
        anchor={button}
        side={side}
        width={MENU_WIDTH}
        autoFocus
        onDismiss={(reason) => {
          setRecentMenu(null);
          // Escape returns focus to the composer; clicking away keeps
          // focus wherever the user clicked.
          if (reason === "escape") onCloseRef.current?.();
        }}
        role="menu"
        aria-label={t("model.menu.recent")}
        aria-activedescendant={`${recentMenuId}-${recentActive}`}
        tabIndex={-1}
        onContextMenu={(event) => event.preventDefault()}
        data-model-picker
        className="p-1 font-sans"
      >
        {recentMenu ? (
          <div
            ref={setRecentList}
            className="relative isolate"
            {...recentIntent}
          >
            <SlidingMenuHighlight
              activeKey={recentHighlightKey}
              container={recentList}
            />
            {recentMenu.models.map((item, index) => {
              const selected = item.id === current.id;
              const highlighted = index === recentActive;
              const disabled = !source.available(item.harness);
              return (
                <button
                  key={item.id}
                  id={`${recentMenuId}-${index}`}
                  data-menu-row={disabled ? undefined : index}
                  data-menu-highlight={
                    highlighted && !disabled ? "" : undefined
                  }
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  disabled={disabled}
                  title={
                    disabled
                      ? harnessUnavailableHint(item.harness, t)
                      : undefined
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pickModel(item)}
                  className={`relative z-10 flex h-10 w-full items-center gap-2 rounded-lg px-2 text-left disabled:cursor-not-allowed ${
                    disabled ? "text-content/30" : "text-content"
                  }`}
                >
                  <HarnessIcon
                    harness={item.harness}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] leading-4">
                      {item.name}
                    </span>
                    <span className="block truncate text-[11px] leading-4 text-content/45">
                      {HARNESS_TITLE[item.harness]}
                      {item.provider ? ` · ${item.provider.name}` : ""}
                    </span>
                  </span>
                  {selected ? (
                    <Check
                      aria-hidden
                      className="size-3.5 shrink-0 text-content/55"
                      strokeWidth={2}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </Popover>
    </>
  );
}

export function ModelControlPills({
  harness,
  model,
  values,
  variant = "pill",
  labelClassName,
  onSettingsChange,
  onClose,
}: Pick<
  Props,
  | "harness"
  | "model"
  | "values"
  | "variant"
  | "labelClassName"
  | "onSettingsChange"
  | "onClose"
>) {
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  void catalogVersion;
  const current = useModelSource().resolve(harness, model);
  const pills = pillSettings(current);
  const effort = pills.find(
    (setting) => setting.kind === "select" && isEffortSetting(setting),
  );
  const groupedSettings = effort
    ? pills.filter((setting) => isFastSettingId(setting.id))
    : [];
  if (pills.length === 0) return null;
  return (
    <>
      {pills.map((setting) => {
        if (groupedSettings.some((grouped) => grouped.id === setting.id)) {
          return null;
        }
        return setting.kind === "toggle" ? (
          <TogglePill
            key={setting.id}
            setting={setting}
            values={values}
            variant={variant}
            onSettingsChange={onSettingsChange}
          />
        ) : (
          <SelectPill
            key={setting.id}
            setting={setting}
            values={values}
            variant={variant}
            labelClassName={labelClassName}
            onSettingsChange={onSettingsChange}
            onClose={onClose}
            additionalSettings={
              setting.id === effort?.id ? groupedSettings : undefined
            }
          />
        );
      })}
    </>
  );
}

/**
 * Each model setting as its own labelled row, for property lists like a
 * details panel. `row` lays out one label and its control.
 */
export function ModelSettingRows({
  harness,
  model,
  values,
  side = "top",
  onSettingsChange,
  row,
}: Pick<Props, "harness" | "model" | "values" | "side" | "onSettingsChange"> & {
  row: (setting: {
    id: string;
    label: string;
    control: ReactNode;
  }) => ReactNode;
}) {
  const { t } = useLocale();
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  void catalogVersion;
  const current = useModelSource().resolve(harness, model);
  return (
    <>
      {pillSettings(current).map((setting) => (
        <Fragment key={setting.id}>
          {row({
            id: setting.id,
            label: settingLabel(setting, t),
            control:
              setting.kind === "toggle" ? (
                <TogglePill
                  setting={setting}
                  values={values}
                  variant="plain"
                  onSettingsChange={onSettingsChange}
                />
              ) : (
                <SelectPill
                  setting={setting}
                  values={values}
                  variant="plain"
                  side={side}
                  onSettingsChange={onSettingsChange}
                />
              ),
          })}
        </Fragment>
      ))}
    </>
  );
}

function TogglePill({
  setting,
  values,
  variant = "pill",
  onSettingsChange,
}: {
  setting: ModelSetting;
  values: Record<string, string>;
  variant?: Variant;
  onSettingsChange: (settings: Record<string, string>) => void;
}) {
  const { t } = useLocale();
  const on = settingValue(setting, values) === "true";
  const toggle = () =>
    onSettingsChange({ ...values, [setting.id]: on ? "false" : "true" });
  if (variant === "plain") {
    // A compact switch, short enough to keep its row the height of the rest.
    return (
      <Switch
        label={setting.label}
        on={on}
        onChange={toggle}
        small
        title={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
        data={{ "data-model-control": "" }}
        onMouseDown={(event) => event.preventDefault()}
      />
    );
  }
  return (
    <button
      type="button"
      title={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
      aria-label={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
      aria-pressed={on}
      data-model-control
      onMouseDown={(event) => event.preventDefault()}
      onClick={toggle}
      className={controlClass(variant)}
    >
      <span
        className={`min-w-0 truncate ${variant === "pill" ? "text-[11px]" : ""} ${
          on ? "" : variant === "text" ? "opacity-50" : "text-content/50"
        }`}
      >
        {setting.label}
      </span>
    </button>
  );
}
