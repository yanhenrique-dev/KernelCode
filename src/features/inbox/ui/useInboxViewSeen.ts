import { useEffect, useMemo, useRef } from "react";
import { inboxItemKey, type InboxItem } from "../model/githubTasks";
import type { InboxSource } from "../model/inboxFilters";
import {
  markInboxItemSeen,
  rememberInboxItems,
  unseenInboxEntryKeys,
  useInboxSeenTick,
} from "../model/inboxSeen";

/**
 * Derives the unseen marks for the list, the active source and the detail
 * pane, and clears the automatically opened item as read.
 */
export function useInboxViewSeen({
  items,
  scopedItems,
  targetItem,
  source,
  sourceAvailable,
  selected,
}: {
  items: InboxItem[];
  scopedItems: InboxItem[];
  targetItem: InboxItem | null;
  source: InboxSource;
  sourceAvailable: boolean;
  selected: InboxItem | null;
}) {
  const inboxSeenTick = useInboxSeenTick();
  useEffect(() => {
    rememberInboxItems(
      items.map((item) => ({
        key: inboxItemKey(item),
        updatedAt: item.updatedAt,
        projectPath: item.projectPath,
      })),
    );
  }, [items]);
  const scopedEntries = useMemo(() => {
    const entries = scopedItems.map((item) => ({
      key: inboxItemKey(item),
      updatedAt: item.updatedAt,
    }));
    // A linked-work-item target can be shown before it reaches `scopedItems`;
    // it still needs its unseen mark.
    if (
      targetItem &&
      !scopedItems.some(
        (item) => inboxItemKey(item) === inboxItemKey(targetItem),
      )
    ) {
      entries.push({
        key: inboxItemKey(targetItem),
        updatedAt: targetItem.updatedAt,
      });
    }
    return entries;
  }, [scopedItems, targetItem]);
  const unseenKeys = useMemo(() => {
    // Re-read when any seen write lands, even though the entries are unchanged.
    void inboxSeenTick;
    return unseenInboxEntryKeys(scopedEntries);
  }, [inboxSeenTick, scopedEntries]);
  const sourceEntries = useMemo(
    () =>
      sourceAvailable
        ? scopedItems
            .filter((item) => item.provider === source)
            .map((item) => ({
              key: inboxItemKey(item),
              updatedAt: item.updatedAt,
            }))
        : [],
    [scopedItems, source, sourceAvailable],
  );
  const sourceHasUnseen = useMemo(
    () => sourceEntries.some((entry) => unseenKeys.has(entry.key)),
    [sourceEntries, unseenKeys],
  );
  const unseenSources = useMemo(() => {
    const sources = new Set<InboxSource>();
    for (const item of scopedItems) {
      if (unseenKeys.has(inboxItemKey(item))) sources.add(item.provider);
    }
    return sources;
  }, [scopedItems, unseenKeys]);

  const autoSeenRef = useRef<string | null>(null);
  useEffect(() => {
    // The detail pane opens the newest row on its own. Opening it is reading
    // it: clear the unread dot without waiting for a second click.
    if (!selected) return;
    const key = inboxItemKey(selected);
    if (!unseenKeys.has(key)) return;
    const stamp = `${key}:${selected.updatedAt}`;
    if (autoSeenRef.current === stamp) return;
    autoSeenRef.current = stamp;
    markInboxItemSeen({ key, updatedAt: selected.updatedAt });
  }, [selected, unseenKeys]);

  return {
    unseenKeys,
    sourceEntries,
    sourceHasUnseen,
    unseenSources,
  };
}
