/**
 * Race-safe holder for a value that is updated optimistically and saved in
 * the background. Two writes can be in flight at once; when the older one
 * fails after the newer one landed, reverting it would clobber the newer
 * state. Every write carries a ticket, and a revert only applies while the
 * ticket is still the latest write.
 */

export type OptimisticTicket<T> = {
  version: number;
  previous: T;
};

export class OptimisticValue<T> {
  private version = 0;
  private current: T;

  constructor(initial: T) {
    this.current = initial;
  }

  get value(): T {
    return this.current;
  }

  /** Replaces the value wholesale, such as after loading from disk or IPC. */
  load(value: T): void {
    this.current = value;
  }

  /** Records an optimistic write and returns the ticket for its revert. */
  write(next: T): OptimisticTicket<T> {
    const previous = this.current;
    this.current = next;
    this.version += 1;
    return { version: this.version, previous };
  }

  /**
   * Rolls back to the value before this write, but only when no newer write
   * has landed since. Consumes the ticket: a revert also invalidates older
   * tickets, so an already-applied rollback cannot be replayed. Returns the
   * restored value, or undefined when the revert was superseded and the
   * newer state must stay.
   */
  revert(ticket: OptimisticTicket<T>): T | undefined {
    if (ticket.version !== this.version) return undefined;
    this.version += 1;
    this.current = ticket.previous;
    return this.current;
  }
}
