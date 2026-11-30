import { useState, type ReactNode } from "react";

import { useMenuPointerIntent } from "../hooks/useMenuPointerIntent";
import { SlidingMenuHighlight } from "./SlidingMenuHighlight";

type Props = {
  /** Key of the highlighted row. Rows carry `data-menu-row="<key>"`. */
  activeKey: string | null;
  onActive: (index: number, row: HTMLElement) => void;
  children: ReactNode;
  className?: string;
};

/**
 * A vertical menu list with the sliding highlight.
 *
 * The wrapper owns the positioned container and the pointer intent, so a menu
 * only needs to put `data-menu-row` on its rows. Hover moves the pill; the
 * rows themselves stay transparent and keyboard selection is unchanged.
 */
export function SlidingMenuList({
  activeKey,
  onActive,
  children,
  className = "",
}: Props) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const intent = useMenuPointerIntent(container, onActive);
  return (
    <div
      ref={setContainer}
      className={`relative isolate ${className}`}
      {...intent}
    >
      <SlidingMenuHighlight activeKey={activeKey} container={container} />
      {children}
    </div>
  );
}
