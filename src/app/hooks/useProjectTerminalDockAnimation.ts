import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  applyDockGridStyle,
  findProjectTerminal,
  isVerticalDock,
  type ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import { sameProjectPath } from "../../features/projects/model/recents";
import { beginLayoutTransition } from "../../shared/lib/layoutTransition";

type Options = {
  projectTerminalsRef: MutableRefObject<ProjectTerminalDock[]>;
  projectCwdRef: MutableRefObject<string>;
  monoViewIdRef: MutableRefObject<string | null>;
  onProjectTerminalSize: (size: number) => void;
  currentProjectDock?: ProjectTerminalDock;
  dockVisible: boolean;
  monoCovers: boolean;
  insetLayout: boolean;
  projectCwd: string;
};

/** Grid sizing and slide animation of the project terminal dock. */
export function useProjectTerminalDockAnimation({
  projectTerminalsRef,
  projectCwdRef,
  monoViewIdRef,
  onProjectTerminalSize,
  currentProjectDock,
  dockVisible,
  monoCovers,
  insetLayout,
  projectCwd,
}: Options) {
  const dockGridRef = useRef<HTMLDivElement>(null);
  const dockDragSize = useRef<number | null>(null);
  const paintDockSize = useCallback((size: number) => {
    const dock = findProjectTerminal(
      projectTerminalsRef.current,
      projectCwdRef.current,
    );
    const el = dockGridRef.current;
    if (!dock || !el || monoViewIdRef.current) return;
    dockDragSize.current = size;
    applyDockGridStyle(el, dock.side, size);
  }, [monoViewIdRef, projectCwdRef, projectTerminalsRef]);
  const commitDockSize = useCallback(
    (size: number) => {
      dockDragSize.current = null;
      onProjectTerminalSize(size);
    },
    [onProjectTerminalSize],
  );
  const dockWasOpen = useRef<{ path: string; open: boolean } | null>(null);
  const dockAnimation = useRef<{ key: string; stop: () => void } | null>(null);
  // The project whose dock stays rendered while it slides shut.
  const [dockClosing, setDockClosing] = useState<string | null>(null);
  const dockClosingShown =
    dockClosing != null &&
    !monoCovers &&
    !!currentProjectDock &&
    !currentProjectDock.open &&
    sameProjectPath(dockClosing, projectCwd);
  useLayoutEffect(() => {
    if (monoCovers) dockDragSize.current = null;
    if (dockDragSize.current != null) return;
    const el = dockGridRef.current;
    if (!el) return;
    const dock = currentProjectDock;
    const open = dockVisible && !monoCovers && !!dock;
    const side = dock && (open || dockClosingShown) ? dock.side : null;
    const size = dock?.size ?? 0;
    // Only a dock opening or closing in place slides; a project switch or a
    // mono covering the workspace shows or hides it at once.
    const previous = dockWasOpen.current;
    const inPlace = !!previous && sameProjectPath(previous.path, projectCwd);
    dockWasOpen.current = { path: projectCwd, open };
    const key = side ? `${open ? "open" : "close"}:${side}:${size}` : "";
    // Unrelated dock updates, like a terminal retitling itself, leave a
    // running slide alone.
    if (inPlace && dockAnimation.current?.key === key) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animates =
      insetLayout && !reduceMotion && typeof el.animate === "function";
    // Render the dock once more so it can slide out; the grid keeps its
    // track until then.
    if (animates && inPlace && previous.open && !open && dock && !monoCovers) {
      setDockClosing(projectCwd);
      return;
    }
    const host = el.querySelector<HTMLElement>(":scope > [data-dock-shown]");
    const vertical = side ? isVerticalDock(side) : true;
    // A reversal mid-slide starts from wherever the track currently is.
    const current = host
      ? vertical
        ? host.getBoundingClientRect().height
        : host.getBoundingClientRect().width
      : 0;
    const reversing = !!dockAnimation.current;
    dockAnimation.current?.stop();
    dockAnimation.current = null;
    applyDockGridStyle(el, side, size);
    const opening = open && inPlace && (!previous.open || reversing);
    const closing = !open && !!side;
    if (!side || !animates || !(opening || closing)) return;
    const section = host?.firstElementChild;
    if (!host || !(section instanceof HTMLElement)) return;
    // The terminal keeps its full size and rides the moving edge, so it fits
    // once instead of on every frame.
    const property = vertical ? "gridTemplateRows" : "gridTemplateColumns";
    const leading = side === "top" || side === "left";
    host.style.display = "flex";
    host.style.flexDirection = vertical ? "column" : "row";
    host.style.justifyContent = leading ? "flex-end" : "flex-start";
    section.style.flexShrink = "0";
    if (vertical) section.style.height = `${size}px`;
    else section.style.width = `${size}px`;
    const track = (px: number) =>
      leading ? `${px}px minmax(0, 1fr)` : `minmax(0, 1fr) ${px}px`;
    const from = reversing ? current : opening ? 0 : size;
    const endTransition = beginLayoutTransition();
    const animation = el.animate(
      [{ [property]: track(from) }, { [property]: track(opening ? size : 0) }],
      {
        duration: opening ? 240 : 200,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        fill: "forwards",
      },
    );
    // Mounting the terminal can hold up the next frame; the slide starts
    // once that frame is out, not partway through.
    animation.pause();
    const start = requestAnimationFrame(() => animation.play());
    const stop = () => {
      cancelAnimationFrame(start);
      animation.onfinish = null;
      animation.cancel();
      host.style.display = "";
      host.style.flexDirection = "";
      host.style.justifyContent = "";
      section.style.flexShrink = "";
      section.style.height = "";
      section.style.width = "";
      endTransition();
      if (dockAnimation.current?.stop === stop) dockAnimation.current = null;
      if (closing) setDockClosing(null);
    };
    // Both paths release the WAAPI fill: a closed dock that kept
    // `fill: forwards` could reopen with the collapsed track, because the
    // next open would inherit the last frame instead of starting a new one.
    animation.onfinish = stop;
    dockAnimation.current = { key, stop };
  }, [currentProjectDock, dockClosingShown, dockVisible, insetLayout, monoCovers, projectCwd]);
  useEffect(() => () => dockAnimation.current?.stop(), []);

  return { dockGridRef, paintDockSize, commitDockSize, dockClosingShown };
}
