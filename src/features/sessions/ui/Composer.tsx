import type { ComposerProps } from "./ComposerContract";
import { useComposerHandlers } from "./ComposerHandlers";
import { useComposerState } from "./ComposerState";
import { ComposerView } from "./ComposerView";

// Compatibility bridge for callers importing this action from the composer.
export { ComposerAction } from "./ComposerAction";

/** The composer entry point: state, handlers and the surface they feed. */
export function Composer(props: ComposerProps) {
  const state = useComposerState(props);
  const handlers = useComposerHandlers(props, state);
  return (
    <ComposerView composerProps={props} state={state} handlers={handlers} />
  );
}
