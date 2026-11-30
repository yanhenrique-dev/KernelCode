import { useCallback, useRef, useState } from "react";
import type {
  EditorNavigation,
  EditorNavigationTarget,
} from "../../features/search/model/search";

/**
 * One-shot jump to a line/column in an editor pane.
 *
 * The token is monotonic so opening the same path twice still re-applies the
 * navigation; `FilePane` keys its effect on it. No other seam reads this state.
 */
export function useEditorNavigation() {
  const token = useRef(0);
  const [editorNavigation, setEditorNavigation] =
    useState<EditorNavigationTarget | null>(null);

  const requestEditorNavigation = useCallback(
    (path: string, navigation: EditorNavigation) => {
      token.current += 1;
      setEditorNavigation({ path, ...navigation, token: token.current });
    },
    [],
  );

  return { editorNavigation, requestEditorNavigation };
}
