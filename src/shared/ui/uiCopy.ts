import type { LocaleKey, Translate } from "../lib/locale";

/**
 * Copy used by shared components, named by purpose instead of by the catalog
 * section that happens to own the string today. The keys are pinned here so a
 * future move to a `ui.*` namespace changes one seam, not every primitive.
 */
const UI_COPY = {
  close: "settings.common.close",
  cancel: "settings.common.cancel",
  chooseOption: "settings.searchable_select.choose",
  searchOptions: "settings.worktrees.branch_search",
  noMatchingOptions: "settings.searchable_select.empty",
  optionsAria: "settings.searchable_select.options_aria",
  loading: "settings.worktrees.picker_loading_short",
  confirmTitle: "dialog.confirm.title",
  alertTitle: "dialog.alert.problem",
  confirmOk: "dialog.confirm.ok",
  alertOk: "dialog.alert.ok",
  backKeys: "shell.titlebar.back_keys",
  toggleSidebarKeys: "shell.titlebar.toggle_sidebar_keys",
} satisfies Record<string, LocaleKey>;

/** Adapts the catalog to the vocabulary shared UI actually speaks. */
export function sharedUiCopy(t: Translate) {
  return {
    close: () => t(UI_COPY.close),
    cancel: () => t(UI_COPY.cancel),
    chooseOption: () => t(UI_COPY.chooseOption),
    searchOptions: () => t(UI_COPY.searchOptions),
    noMatchingOptions: () => t(UI_COPY.noMatchingOptions),
    optionsAria: (label: string) => t(UI_COPY.optionsAria, { label }),
    loading: () => t(UI_COPY.loading),
    confirmTitle: () => t(UI_COPY.confirmTitle),
    alertTitle: () => t(UI_COPY.alertTitle),
    confirmOk: () => t(UI_COPY.confirmOk),
    alertOk: () => t(UI_COPY.alertOk),
    backKeys: (keys: string) => t(UI_COPY.backKeys, { keys }),
    toggleSidebarKeys: (keys: string) => t(UI_COPY.toggleSidebarKeys, { keys }),
  };
}
