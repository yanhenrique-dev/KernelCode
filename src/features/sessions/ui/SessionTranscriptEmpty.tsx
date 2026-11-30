import type { ComponentProps, RefObject } from "react";

import type { MonoLook } from "../../monos/model/mono";
import type { Session } from "../model/session";
import type { Composer } from "./Composer";
import { SessionEmptySurface } from "./SessionEmptySurface";

type Props = {
  session: Session;
  agent?: MonoLook;
  hasChatBackground: boolean;
  dockComposer: boolean;
  composerProps: ComponentProps<typeof Composer>;
  centeredRef: RefObject<HTMLDivElement | null>;
  onOpenProviderSettings?: () => void;
};

/** The empty-session slot: greeting, discussion hint or centered composer. */
export function SessionTranscriptEmpty({
  session,
  agent,
  hasChatBackground,
  dockComposer,
  composerProps,
  centeredRef,
  onOpenProviderSettings,
}: Props) {
  return (
    <SessionEmptySurface
      session={session}
      agent={agent}
      hasChatBackground={hasChatBackground}
      dockComposer={dockComposer}
      composerProps={composerProps}
      centeredRef={centeredRef}
      onOpenProviderSettings={onOpenProviderSettings}
    />
  );
}
