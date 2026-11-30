import { useCallback, useState } from "react";
import { errorMessage } from "./formatError";

/**
 * The busy/error envelope shared by the connection panels: clear the previous
 * error, mark the button busy, run one action, report a failure and always
 * release the button. The component keeps its own error state (load failures
 * write to it too) and its own guards; `onError` runs before the message is
 * displayed, matching the old inline `catch` blocks (for example clearing a
 * stale "connected" flag).
 */
export function useAsyncAction(setError: (message: string | null) => void) {
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<void>, onError?: () => void) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (cause) {
        onError?.();
        setError(errorMessage(cause));
      } finally {
        setBusy(false);
      }
    },
    [setError],
  );

  return { busy, run };
}
