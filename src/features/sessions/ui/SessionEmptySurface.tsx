import type { ComponentProps, RefObject } from "react";

import type { MonoLook } from "../../monos/model/mono";
import { MonoHeader } from "../../monos/ui/MonoHeader";
import { useLocale } from "../../../shared/lib/locale";
import type { Session } from "../model/session";
import { Composer } from "./Composer";
import { DiscussionEmpty } from "./DiscussionEmpty";
import { EmptySession } from "./EmptySession";
import { ProviderConnectionBanner } from "./ProviderConnectionBanner";

type Props = {
  session: Session;
  agent?: MonoLook;
  hasChatBackground: boolean;
  dockComposer: boolean;
  composerProps: ComponentProps<typeof Composer>;
  centeredRef: RefObject<HTMLDivElement | null>;
  onOpenProviderSettings?: () => void;
};

/** What an empty session shows: a greeting, a discussion, or the composer. */
export function SessionEmptySurface({
  session,
  agent,
  hasChatBackground,
  dockComposer,
  composerProps,
  centeredRef,
  onOpenProviderSettings,
}: Props) {
  const { t } = useLocale();
  if (agent) {
    return (
      <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
        <MonoHeader agent={agent} greeting />
      </div>
    );
  }
  if (session.inboxAsk) {
    return (
      <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
        <DiscussionEmpty message={t("discussion.empty.hint")} />
      </div>
    );
  }
  return (
    <EmptySession
      cwd={session.cwd}
      hasChatBackground={hasChatBackground}
      composer={
        dockComposer ? undefined : (
          <div ref={centeredRef} data-session-composer>
            <ProviderConnectionBanner
              harness={session.harness}
              onOpenSettings={onOpenProviderSettings}
            />
            <Composer key={session.id} {...composerProps} />
          </div>
        )
      }
    />
  );
}
