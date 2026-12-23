/** Linear undo/redo stack of immutable snapshots. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(
    private current: T,
    private limit = 200,
  ) {}

  get value(): T {
    return this.current;
  }
  /** Every snapshot that can still be reached. */
  all(): T[] {
    return [...this.past, this.current, ...this.future];
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: T, equals: (a: T, b: T) => boolean = (a, b) => a === b): boolean {
    if (equals(this.current, next)) return false;
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = next;
    this.future = [];
    return true;
  }

  /** Replace current without creating an undo step (e.g. typing coalescing). */
  replace(next: T): void {
    this.current = next;
  }

  undo(): T | undefined {
    const prev = this.past.pop();
    if (prev === undefined) return undefined;
    this.future.push(this.current);
    this.current = prev;
    return prev;
  }

  redo(): T | undefined {
    const next = this.future.pop();
    if (next === undefined) return undefined;
    this.past.push(this.current);
    this.current = next;
    return next;
  }

  reset(value: T): void {
    this.past = [];
    this.future = [];
    this.current = value;
  }
}
