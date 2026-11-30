import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { OptimisticValue } from "../model/optimisticPrefs";
import { errorMessage } from "./formatError";

/**
 * Load a value once, then let the user edit it with optimistic updates.
 * Every write goes through `update` (a recipe over the current value); if the
 * matching save fails, the value snaps back to what preceded that write,
 * unless a newer write landed in between. Pass `enabled: false` to defer the
 * load (e.g. until a collapsed card opens); writes before the first successful
 * load are queued, never applied to the fallback, so a read failure cannot
 * overwrite what is stored.
 */
export function useOptimisticPrefs<T>({
  load,
  save,
  fallback,
  enabled = true,
}: {
  load: () => Promise<T>;
  save: (next: T, previous: T) => Promise<void>;
  /** Shown until the first load settles (or forever if it fails). */
  fallback: T;
  /** When false, the load waits; flip to true to pull. */
  enabled?: boolean;
}): {
  value: T;
  loaded: boolean;
  error: string | null;
  update: (recipe: (previous: T) => T) => void;
} {
  // The loaders are inline closures; keep their identities out of the effects
  // so a parent's re-render cannot restart the load or drop a stale save.
  const loadRef = useRef(load);
  loadRef.current = load;
  const saveRef = useRef(save);
  saveRef.current = save;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const holderRef = useRef<OptimisticValue<T> | null>(null);
  if (holderRef.current === null) {
    holderRef.current = new OptimisticValue(fallback);
  }

  const [value, setValue] = useState(holderRef.current.value);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedRef = useRef(false);
  const failedRef = useRef(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  // A click that lands before the first successful load: apply it to the
  // stored value once that value arrives, instead of discarding it or
  // applying it to the fallback.
  const pendingRef = useRef<((previous: T) => T)[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commit = useCallback((recipe: (previous: T) => T) => {
    const holder = holderRef.current!;
    const ticket = holder.write(recipe(holder.value));
    setValue(holder.value);
    saveRef.current(holder.value, ticket.previous).catch((cause: unknown) => {
      const restored = holder.revert(ticket);
      if (restored !== undefined && mountedRef.current) {
        setValue(restored);
        setError(errorMessage(cause));
      }
    });
  }, []);

  const attempt = useCallback(() => {
    if (!enabledRef.current || loadedRef.current || inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    loadRef
      .current()
      .then((next) => {
        if (!mountedRef.current) return;
        const holder = holderRef.current!;
        holder.load(next);
        loadedRef.current = true;
        failedRef.current = false;
        setError(null);
        const pending = pendingRef.current;
        pendingRef.current = [];
        if (pending.length > 0) {
          commit((previous) =>
            pending.reduce((value, recipe) => recipe(value), previous),
          );
        } else setValue(next);
        setLoaded(true);
      })
      .catch((cause: unknown) => {
        if (!mountedRef.current) return;
        // Stay unloaded: `update` keeps queueing instead of saving a
        // fallback over the document that could not be read.
        failedRef.current = true;
        setError(errorMessage(cause));
      })
      .finally(() => {
        inFlightRef.current = false;
      });
  }, [commit]);

  useEffect(() => {
    attempt();
  }, [attempt, enabled]);

  // A transient IPC/read failure usually clears on the next focus; retry then
  // instead of leaving the card inert until the page is reopened.
  useEffect(() => {
    const retry = () => {
      if (!failedRef.current) return;
      failedRef.current = false;
      attempt();
    };
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [attempt]);

  const update = useCallback(
    (recipe: (previous: T) => T) => {
      if (!enabledRef.current) return;
      if (!loadedRef.current) {
        pendingRef.current.push(recipe);
        attempt();
        return;
      }
      commit(recipe);
    },
    [attempt, commit],
  );

  return { value, loaded, error, update };
}
