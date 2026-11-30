import { useEffect, useState } from "react";
import { subscribeInboxSeen } from "./inboxSeenStore";

/** Only the React tick needs the framework; the store itself stays framework-free. */
export * from "./inboxSeenStore";

export function useInboxSeenTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeInboxSeen(() => setTick((value) => value + 1)), []);
  return tick;
}
