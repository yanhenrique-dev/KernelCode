import { useEffect } from "react";
import type { RefObject } from "react";

export function useComposerFocus({
  ref,
  focused,
  disabled,
  question,
  busy,
  focusToken,
}: {
  ref: RefObject<HTMLTextAreaElement | null>;
  focused: boolean | undefined;
  disabled: boolean;
  question: unknown;
  busy: boolean;
  focusToken: unknown;
}) {
  useEffect(() => {
    if (!focused || disabled) return;

    const composer = ref.current?.closest("[data-composer]");
    const activeComposer = document.activeElement?.closest("[data-composer]");
    const activeComposerHidden = activeComposer?.closest(
      '[aria-hidden="true"], [inert]',
    );
    // Inactive workspace tabs stay mounted, so focus can still be sitting in
    // their composer when a new session becomes active. Only preserve focus
    // for another composer that is still visible (for example, a split pane).
    if (activeComposer && activeComposer !== composer && !activeComposerHidden)
      return;

    if (
      composer?.querySelector(
        "[data-skill-picker], [data-session-folder-picker], [data-mention-picker], [data-mcp-picker], [data-composer-plus], [data-question-form]",
      )
    )
      return;
    // Model/access/branch/settings/file pickers render through a portal into
    // document.body (see Popover.tsx), so they never appear under this
    // composer's own DOM subtree — check the whole document for those.
    if (
      document.querySelector(
        "[data-model-picker], [data-access-picker], [data-model-settings], [data-file-picker], [data-branch-picker]",
      )
    )
      return;
    // Pane activation already positions the composer. Native focus scrolling
    // otherwise walks the entire workspace and can move transcript ancestors.
    if (ref.current && document.activeElement !== ref.current)
      ref.current.focus({ preventScroll: true });
  }, [disabled, focused, question, busy, focusToken, ref]);
}
