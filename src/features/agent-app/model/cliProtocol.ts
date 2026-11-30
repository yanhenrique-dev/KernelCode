/** A control request forwarded from the CLI bridge into the webview. */
export type CliRequest = {
  id: string;
  namespace: string;
  sessionId: string;
  requestId: string;
  action: string;
  input: Record<string, unknown>;
};

export const CLI_NAMESPACE = {
  control: "control",
  app: "app",
} as const;

export type CliNamespace = (typeof CLI_NAMESPACE)[keyof typeof CLI_NAMESPACE];

export const CLI_ERRORS = {
  unknownNamespace: "Unknown CLI namespace",
  unavailableSession: "This session cannot use the KernelCode app CLI",
  receiptConflict: "Request ID was already used with different input",
} as const;

/**
 * The control namespace is answered by the orchestrator; every other request
 * must be an app request. Keeping the guard here preserves the exact error.
 */
export function cliNamespace(namespace: string): CliNamespace {
  if (namespace === CLI_NAMESPACE.control) return CLI_NAMESPACE.control;
  if (namespace === CLI_NAMESPACE.app) return CLI_NAMESPACE.app;
  throw new Error(CLI_ERRORS.unknownNamespace);
}

/** The action and input a request ID was first used with. */
export function signatureOf(
  action: string,
  input: Record<string, unknown>,
): string {
  return JSON.stringify([action, input]);
}
