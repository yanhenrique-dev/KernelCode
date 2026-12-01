/** Structural readers shared by the question parser and answer readers. */

export function asRecord(
  value: unknown,
): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function stringField(
  rec: Record<string, unknown> | null | undefined,
  key: string,
): string | undefined {
  if (!rec) return undefined;
  const value = rec[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function ciEq(a?: string, b?: string): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.trim().toLowerCase() === b.trim().toLowerCase()
  );
}
