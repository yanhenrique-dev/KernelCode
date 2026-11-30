export type CliReceipt = {
  signature: string;
  promise: Promise<unknown>;
};

export const CLI_RECEIPT_LIMIT = 256;

export function receiptKey(sessionId: string, requestId: string): string {
  return `${sessionId}:${requestId}`;
}

/**
 * The app namespace's receipt table. A retried request ID must observe the
 * first promise instead of running the action twice; failed actions are
 * forgotten so the CLI can retry them, and the table keeps a bounded history.
 */
export class CliReceipts {
  private readonly entries = new Map<string, CliReceipt>();

  get size(): number {
    return this.entries.size;
  }

  get(key: string): CliReceipt | undefined {
    return this.entries.get(key);
  }

  remember(key: string, receipt: CliReceipt): void {
    this.entries.set(key, receipt);
    if (this.entries.size <= CLI_RECEIPT_LIMIT) return;
    const oldest = this.entries.keys().next().value;
    if (oldest !== undefined) this.entries.delete(oldest);
  }

  forget(key: string, promise: Promise<unknown>): void {
    if (this.entries.get(key)?.promise === promise) this.entries.delete(key);
  }
}
