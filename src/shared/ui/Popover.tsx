import { useContext } from "react";
import { NativePopupHost } from "./NativePopupHost";
import type { Props } from "./PopoverContract";
import { NativePopover } from "./PopoverNative";
import { WebPopover } from "./PopoverWeb";

export type { PopoverAnchor, PopoverDismissReason } from "./PopoverContract";
export { InDialog, popoverExitTiming } from "./PopoverContract";

/**
 * A menu, dropdown, or flyout that escapes its pane: portalled to the body so
 * no local stacking context can paint over it, placed against its anchor with
 * viewport flipping, and animated in from the anchored edge.
 */
export function Popover(props: Props) {
  const host = useContext(NativePopupHost);
  return host ? (
    <NativePopover {...props} host={host} />
  ) : (
    <WebPopover {...props} />
  );
}
