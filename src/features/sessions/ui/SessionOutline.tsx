import type { RefObject } from "react";

import type { MonoLook } from "../../monos/model/mono";
import { useMessageOutline } from "../../settings/model/displayPrefs";
import type { Block } from "../model/session";
import { PromptOutline } from "./PromptOutline";

type Props = {
  blocks: Block[];
  agent?: MonoLook;
  scope: RefObject<HTMLDivElement | null>;
  scroller: HTMLDivElement | null;
  visible: boolean;
  revealBlock: (blockId: string) => boolean;
};

/** Prompt marks beside the transcript; a Mono's endless chat has none. */
export function SessionOutline({
  blocks,
  agent,
  scope,
  scroller,
  visible,
  revealBlock,
}: Props) {
  const showOutline = useMessageOutline();
  if (agent || !showOutline) return null;
  return (
    <PromptOutline
      blocks={blocks}
      scope={scope}
      scroller={scroller}
      visible={visible}
      revealBlock={revealBlock}
    />
  );
}
