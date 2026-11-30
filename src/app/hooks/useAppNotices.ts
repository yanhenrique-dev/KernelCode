import { useRef, useState } from "react";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";

/**
 * App-level notices: installed update prompt, "What's new" card and the list
 * of projects whose removal left files behind.
 *
 * The What's-new ref feeds shortcuts and the archive guard, which read it
 * synchronously and must not re-register their listeners on every change.
 */
export function useAppNotices(installedUpdate: InstalledUpdate | null) {
  const [updateNotice, setUpdateNotice] = useState(installedUpdate);
  const [whatsNewVersion, setWhatsNewVersion] = useState<string | null>(null);
  const [failedProjectRemoval, setFailedProjectRemoval] = useState<
    string[] | null
  >(null);
  const whatsNewVersionRef = useRef(whatsNewVersion);
  whatsNewVersionRef.current = whatsNewVersion;

  return {
    updateNotice,
    setUpdateNotice,
    whatsNewVersion,
    setWhatsNewVersion,
    whatsNewVersionRef,
    failedProjectRemoval,
    setFailedProjectRemoval,
  };
}
