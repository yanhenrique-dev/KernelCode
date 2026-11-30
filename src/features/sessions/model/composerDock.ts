/**
 * Whether the composer docks to the bottom of the session.
 *
 * An open side pane is deliberately not one of the inputs. It used to be:
 * splitting an empty session docked the composer, so opening a file or the
 * commands panel made it jump from the center to the bottom while the
 * greeting vanished in the same frame. The split still shows its own pane
 * header; the invitation stays centered until a message actually starts the
 * turn.
 */
export type ComposerDockInput = {
  /** A remote session is still painting its first frame. */
  remoteSessionLoading: boolean;
  /** The turn is being drafted from an edited resend. */
  draftBlock: boolean;
  /** The session has no transcript yet. */
  isEmpty: boolean;
  /** An inbox question replaced the transcript. */
  inboxAsk: boolean;
  /** A Mono agent reads like a chat and always docks. */
  agent: boolean;
};

export function composerDocks({
  remoteSessionLoading,
  draftBlock,
  isEmpty,
  inboxAsk,
  agent,
}: ComposerDockInput): boolean {
  if (remoteSessionLoading) return true;
  if (draftBlock) return false;
  return !isEmpty || inboxAsk || agent;
}
