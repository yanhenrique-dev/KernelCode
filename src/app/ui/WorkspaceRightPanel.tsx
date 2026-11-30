import { useId, type ComponentProps } from "react";

import {
  RIGHT_PANEL_WIDTH_MAX,
  RIGHT_PANEL_WIDTH_MIN,
} from "../../features/settings/model/appearance";

type Props = {
  closing: boolean;
  shown: boolean;
  resize: {
    width: number;
    dragging: boolean;
    onPointerDown: ComponentProps<"div">["onPointerDown"];
    onDoubleClick: ComponentProps<"div">["onDoubleClick"];
    setPaneWidth: (width: number) => void;
  };
  setRef: (element: HTMLDivElement | null) => void;
  setHost: (element: HTMLDivElement | null) => void;
  labels: { tools: string; resize: string };
};

/** The inset layout's project tools panel, with its drag handle on the left. */
export function WorkspaceRightPanel({
  closing,
  shown,
  resize,
  setRef,
  setHost,
  labels,
}: Props) {
  const panelId = useId();
  return (
    <div
      ref={setRef}
      id={panelId}
      inert={closing || undefined}
      className={
        shown
          ? "relative flex h-full shrink-0 flex-col overflow-hidden border-l border-stroke"
          : "hidden"
      }
    >
      <div
        ref={setHost}
        role="region"
        aria-label={labels.tools}
        className="flex min-h-0 flex-1 flex-col"
      />
      <div
        role="separator"
        aria-controls={panelId}
        aria-orientation="vertical"
        aria-label={labels.resize}
        aria-valuenow={resize.width}
        aria-valuemin={RIGHT_PANEL_WIDTH_MIN}
        aria-valuemax={RIGHT_PANEL_WIDTH_MAX}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.shiftKey ? 64 : 16;
          // The handle sits on the left edge: left widens the panel.
          resize.setPaneWidth(
            resize.width + (event.key === "ArrowLeft" ? step : -step),
          );
        }}
        className={`absolute inset-y-0 -left-px z-10 w-1.5 cursor-col-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
          resize.dragging ? "bg-content/15" : "hover:bg-content/10"
        }`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </div>
  );
}
