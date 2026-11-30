export type CatalogFailureReason =
  | "no-binary"
  | "unsupported-version"
  | "models-empty"
  | "parse-error"
  | "probe-failed";

/** A probe failure with a reason the UI can translate. */
export class CatalogError extends Error {
  readonly reason: CatalogFailureReason;
  constructor(reason: CatalogFailureReason, message: string) {
    super(message);
    this.name = "CatalogError";
    this.reason = reason;
  }
}
