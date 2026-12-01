export {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  resolveTabGroupColor,
  resolveTabGroupColorIndex,
  resolveTabGroupCustomColor,
  saveTabGroupColor,
  saveTabGroupCustomColor,
  TAB_GROUP_COLORS,
  tabGroupColor,
} from "./tabGroupsColors";

export {
  clearTabGroupSettings,
  loadTabGroupLabels,
  loadTabGroupLogos,
  loadTabGroupMascots,
  migrateTabGroupMascotNames,
  notifyTabGroupLogosChanged,
  rebaseProjectTabGroupSettings,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
  saveTabGroupLabel,
  saveTabGroupLogo,
  saveTabGroupMascot,
  subscribeTabGroupLabels,
  TAB_GROUP_LOGOS_CHANGED,
  tabGroupLogoDisplayRevision,
} from "./tabGroupsAppearance";

export { migrateProjectAppearanceKeys } from "./tabGroupsStorage";

export {
  addTabToGroup,
  addTabsToNewGroup,
  canJoinTabGroup,
  canJoinTabOnto,
  insertTabBesideActive,
  insertTabInGroup,
  joinTabOnto,
  newTabGroupId,
  removeTabFromGroup,
  sharedGroupProject,
  tabGroupProject,
  ungroupTabs,
} from "./tabGroupsMembership";
export type { GroupedTab, TabProjectLookup } from "./tabGroupsMembership";

export {
  applyGroupedReorder,
  reorderTabSegments,
  segmentTabs,
} from "./tabGroupsOrdering";
export type { TabGroupSegment } from "./tabGroupsOrdering";

export { replaceGroupInTabOrder } from "./workspaceTabGroups";
