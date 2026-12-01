import { CircleDashed, CircleHelp, Minus, X } from "../../../shared/ui/icons";
import type { ToolCallState } from "../model/transcriptActivity";

/** The leading mark on an activity row, including the live spinner. */
export function ActivityToolIcon({
  state,
  live = false,
  question = false,
}: {
  state: ToolCallState;
  live?: boolean;
  question?: boolean;
}) {
  if (question) {
    return (
      <CircleHelp aria-hidden
        className={`size-3.5 shrink-0 ${state === "pending" ? "text-content/40" : "text-content/50"}`}
        strokeWidth={1.75}
      />
    );
  }
  if (state === "pending") {
    return (
      <CircleDashed aria-hidden
        className={`size-3.5 shrink-0 text-content/40 ${live ? "zen-tool-spin" : ""}`}
        strokeWidth={1.75}
      />
    );
  }

  return (
    <Minus aria-hidden className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
  );
}

/** Failure stays marked. Running and success do not get a trailing icon. */
export function ToolCallStatusIcon({ state }: { state: ToolCallState }) {
  if (state === "rejected") {
    return <X aria-hidden className="size-3.5 shrink-0 text-red-400" strokeWidth={2} />;
  }
  return null;
}

/** The leading mark on a standalone tool call, outside the activity trail. */
export function ToolCallIcon({
  state,
  question = false,
}: {
  state: ToolCallState;
  question?: boolean;
}) {
  if (question) {
    return (
      <CircleHelp aria-hidden
        className={`size-3.5 shrink-0 ${state === "pending" ? "text-content/40" : "text-content/50"}`}
        strokeWidth={1.75}
      />
    );
  }
  if (state === "rejected") {
    return <X aria-hidden className="size-3.5 shrink-0 text-red-400" strokeWidth={2} />;
  }
  if (state === "pending") {
    return (
      <CircleDashed aria-hidden
        className="size-3.5 shrink-0 text-content/40"
        strokeWidth={1.75}
      />
    );
  }
  return null;
}
