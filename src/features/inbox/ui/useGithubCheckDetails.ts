import { useEffect, useState } from "react";
import {
  fetchGithubCheckDetails,
  type GithubCheckDetails,
} from "../model/githubPrChecks";

/**
 * Loads the optional job details for one expanded check row. Routine polls
 * refresh the same job while keeping the previous details mounted.
 */
export function useGithubCheckDetails({
  expanded,
  cwd,
  repo,
  jobId,
  detailsKey,
  refreshToken,
}: {
  expanded: boolean;
  cwd: string;
  repo: string;
  jobId: string | null;
  detailsKey: string;
  refreshToken: unknown;
}) {
  const [details, setDetails] = useState<GithubCheckDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setDetails(null);
  }, [detailsKey]);
  useEffect(() => {
    if (!expanded || !jobId || !cwd) return;
    let active = true;
    setLoading(true);
    setError(null);
    // Routine polls keep evidence mounted while fetching updated job steps.
    fetchGithubCheckDetails(cwd, repo, jobId)
      .then(
        (result) => {
          if (active) setDetails(result);
        },
        (reason: unknown) => {
          if (active)
            setError(reason instanceof Error ? reason.message : String(reason));
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [expanded, cwd, repo, jobId, detailsKey, refreshToken, retry]);
  return {
    details,
    error,
    loading,
    retry: () => setRetry((value) => value + 1),
  };
}
