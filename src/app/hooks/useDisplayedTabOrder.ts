import { useCallback, type Dispatch, type SetStateAction } from "react";

import { isViewTab } from "../../features/workspace/model/appViewTabs";
import { mergeOrderedSubset } from "../../shared/lib/reorder";

type Options = {
  setTitleTabOrder: Dispatch<SetStateAction<string[]>>;
  onReorderTabs: (ids: string[], movedId?: string) => void;
};

/**
 * Reorders the shared title-tab list, including app views and Monos, while
 * only the workspace tabs reach the tab tree.
 */
export function useDisplayedTabOrder({
  setTitleTabOrder,
  onReorderTabs,
}: Options) {
  return useCallback(
    (ids: string[], movedId?: string) => {
      setTitleTabOrder((current) =>
        mergeOrderedSubset(
          current.map((id) => ({ id })),
          ids.map((id) => ({ id })),
        ).map((tab) => tab.id),
      );
      onReorderTabs(
        ids.filter((id) => !isViewTab(id)),
        isViewTab(movedId ?? "") ? undefined : movedId,
      );
    },
    [onReorderTabs, setTitleTabOrder],
  );
}
