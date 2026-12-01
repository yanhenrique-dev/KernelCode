import {
  createContext,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type Ref,
} from "react";
import type { PopoverAlign, PopoverSide } from "../lib/popover";

/**
 * A trigger element, a live ref to one, a rect already in viewport
 * coordinates, or a bare point for context menus.
 */
export type PopoverAnchor =
  | HTMLElement
  | { current: HTMLElement | null }
  | DOMRect
  | { x: number; y: number }
  | null;

export type PopoverDismissReason = "outside" | "escape";

export type Props = Omit<ComponentPropsWithoutRef<"div">, "style"> & {
  anchor: PopoverAnchor;
  /**
   * Positions the surface against a larger container while `anchor` still
   * owns outside-click dismissal. The context meter uses it to sit in the
   * composer bar while its panel opens above the whole composer.
   */
  placementAnchor?: PopoverAnchor;
  side?: PopoverSide;
  align?: PopoverAlign;
  gap?: number;
  padding?: number;
  width?: number;
  minHeight?: number;
  maxHeight?: number;
  /** Viewport band covered by the window chrome; default 0. */
  topInset?: number;
  /** Defaults to true. Disable for intrinsic-height surfaces like context menus. */
  constrainHeight?: boolean;
  /** Defaults to `LAYER.popover`; a flyout off an open popover wants higher. */
  layer?: number;
  /** Drops the glass frame and keeps only placement and the content animation. */
  bare?: boolean;
  /** Corner radius of the glass frame. Defaults to `rounded-xl`. */
  rounded?: string;
  style?: CSSProperties;
  autoFocus?: boolean;
  /**
   * Controlled visibility. Keep the popover mounted and flip this to false to
   * animate it out in place. Without it the parent keeps the historical
   * conditional render; `Popover` then fades a snapshot of the frame as the
   * parent unmounts it.
   */
  open?: boolean;
  /** Wiring this in hands Popover the outside-click and Escape handling. */
  onDismiss?: (reason: PopoverDismissReason) => void;
  dismissOnEscape?: boolean;
  /** A pointer landing inside anything matching this selector is not outside. */
  ignore?: string;
  ref?: Ref<HTMLDivElement>;
};

/**
 * Set by a modal dialog, so popovers opened from its controls float above it
 * and Escape closes them rather than the dialog.
 */
export const InDialog = createContext(false);
InDialog.displayName = "InDialog";

/**
 * How long the fade-out runs before the frame leaves the DOM. Tests assert the
 * DOM right after a close and have no compositor, so they unmount at once;
 * `popoverExitTiming` lets the fade test opt into the real delay.
 */
export const popoverExitTiming = {
  ms: import.meta.env.MODE === "test" ? 0 : 180,
};
