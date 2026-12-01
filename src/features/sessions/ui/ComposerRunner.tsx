import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { RUNNER_SIZE } from "../model/composerRunner";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { composerRunnerAppearance } from "./ComposerRunnerAppearance";
import { startComposerRunnerAnimation } from "./ComposerRunnerAnimation";

type Props = {
  boxRef: RefObject<HTMLElement | null>;
  cwd: string;
  busy: boolean;
  enabled?: boolean;
  onExited: () => void;
};

/** Project pixel mascot running the composer's top ledge while a turn is live. */
export function ComposerRunner({
  boxRef,
  cwd,
  busy,
  enabled = true,
  onExited,
}: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  const spriteRef = useRef<HTMLDivElement>(null);
  const coinsRef = useRef<HTMLDivElement>(null);
  const starsRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(busy);
  const enabledRef = useRef(enabled);
  const onExitedRef = useRef(onExited);
  const wakeRef = useRef(() => {});
  busyRef.current = busy;
  enabledRef.current = enabled;
  onExitedRef.current = onExited;

  const appearance = useMemo(() => composerRunnerAppearance(cwd), [cwd]);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const sprite = spriteRef.current;
    const coinLayer = coinsRef.current;
    const starLayer = starsRef.current;
    if (!layer || !sprite || !coinLayer || !starLayer) return;
    return startComposerRunnerAnimation({
      boxRef,
      layer,
      sprite,
      coinLayer,
      starLayer,
      busyRef,
      enabledRef,
      onExitedRef,
      wakeRef,
    });
  }, [boxRef]);

  useEffect(() => wakeRef.current(), [busy, enabled]);

  return createPortal(
    <div
      ref={layerRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 overflow-visible"
      style={{ display: "none" }}
    >
      <div ref={coinsRef} className="absolute inset-0" />
      <div
        ref={spriteRef}
        className="absolute top-0 left-0 origin-bottom drop-shadow-[0_1px_0_rgba(0,0,0,0.45)] will-change-transform"
        style={{
          width: RUNNER_SIZE,
          height: RUNNER_SIZE,
          transform:
            "translate3d(var(--runner-x, -64px), var(--runner-y, -64px), 0) scaleX(var(--runner-facing, 1))",
          clipPath: "inset(0 0 var(--runner-clip, 0px) 0)",
        }}
      >
        <ProjectMascot
          project={appearance.project}
          name={appearance.name}
          color={appearance.color}
          className="size-4"
          active
        />
      </div>
      <div ref={starsRef} className="absolute inset-0" />
    </div>,
    document.body,
  );
}
