/** Byte-budgeted LRU shared by the background worker caches. */
export class ByteLruCache<T> {
  private entries = new Map<string, T>();
  private total = 0;

  constructor(
    private readonly limit: number,
    private readonly sizeOf: (value: T) => number,
  ) {}

  /** A bad measurement must not poison the budget or evict every entry. */
  private size(value: T): number {
    const measured = this.sizeOf(value);
    return Number.isFinite(measured) && measured > 0 ? measured : 0;
  }

  get(key: string): T | undefined {
    const value = this.entries.get(key);
    if (value === undefined) return undefined;
    // A hit becomes the newest entry.
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, value: T): void {
    this.delete(key);
    this.entries.set(key, value);
    this.total += this.size(value);
    for (const [oldKey, oldValue] of this.entries) {
      if (this.total <= this.limit) break;
      this.total -= this.size(oldValue);
      this.entries.delete(oldKey);
    }
  }

  delete(key: string): void {
    const value = this.entries.get(key);
    if (value === undefined) return;
    this.total -= this.size(value);
    this.entries.delete(key);
  }

  keys(): IterableIterator<string> {
    return this.entries.keys();
  }

  get sizeBytes(): number {
    return this.total;
  }
}
