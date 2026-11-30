/**
 * A provider delete that never reached the server: the harness could not even
 * resolve where the session lives. Reopening the session is the reconnect.
 */
export class ProviderDeleteUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderDeleteUnavailableError";
  }
}

export type ProviderDeleteFailure = {
  unreachable: boolean;
  missingBaseUrl?: boolean;
  detail: string;
};

/**
 * Classify a failed provider delete for the confirmation dialog. Anything that
 * stopped before the provider confirmed the delete leaves the session in place,
 * so both flavors read as "nothing was deleted" with a different hint.
 */
export function providerDeleteFailure(error: unknown): ProviderDeleteFailure {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    unreachable: true,
    ...(error instanceof ProviderDeleteUnavailableError
      ? { missingBaseUrl: true }
      : {}),
    detail,
  };
}
