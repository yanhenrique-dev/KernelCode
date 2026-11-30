import { useLayoutEffect, type RefObject } from "react";
import { paneBody } from "./paneSlideModel";

/**
 * Fades a file pane in once its body has mounted. The slide defers the body
 * until it has arrived, so loading the file never holds up the animation.
 */
export function usePaneReveal(
  revealPanes: RefObject<Set<string>>,
  treeRef: RefObject<HTMLDivElement | null>,
): void {
  useLayoutEffect(() => {
    if (!revealPanes.current.size) return;
    const tree = treeRef.current;
    const ids = [...revealPanes.current];
    revealPanes.current.clear();
    if (!tree) return;
    const fades: Animation[] = [];
    for (const child of tree.children) {
      if (!(child instanceof HTMLElement)) continue;
      const paneId = child.dataset.paneId;
      if (paneId === undefined || !ids.includes(paneId)) continue;
      const animation = paneBody(child)?.animate?.(
        [{ opacity: 0 }, { opacity: 1 }],
        {
          duration: 180,
          easing: "ease-out",
          fill: "backwards",
        },
      );
      if (animation) fades.push(animation);
    }
    // Held on its first frame until the editor's mount is out of the way.
    for (const animation of fades) animation.pause();
    requestAnimationFrame(() => {
      for (const animation of fades) animation.play();
    });
  });
}
