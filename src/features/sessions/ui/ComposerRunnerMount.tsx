import { useEffect, useState, type RefObject } from "react";
import { loadComposerRunner } from "../../settings/model/settings";
import { ComposerRunner } from "./ComposerRunner";

type Props = {
  boxRef: RefObject<HTMLDivElement | null>;
  cwd: string;
  busy: boolean;
  enabled: boolean;
  remote: boolean;
  runnerEnabled: boolean;
};

/** Mounts the optional runner dock and keeps its visibility with the turn. */
export function ComposerRunnerMount({
  boxRef,
  cwd,
  busy,
  enabled,
  remote,
  runnerEnabled,
}: Props) {
  const [live, setLive] = useState(() => busy && loadComposerRunner());

  useEffect(() => {
    if (!runnerEnabled) {
      setLive(false);
      return;
    }
    if (busy) setLive(true);
  }, [busy, runnerEnabled]);

  if (!live || !runnerEnabled || remote) return null;

  return (
    <ComposerRunner
      boxRef={boxRef}
      cwd={cwd}
      busy={busy}
      enabled={enabled}
      onExited={() => setLive(false)}
    />
  );
}
