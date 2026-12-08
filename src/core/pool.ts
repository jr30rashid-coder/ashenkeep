/**
 * Allocation-free object pool.
 *
 * The hot simulation loop must not allocate (docs/03 §4): enemies, projectiles,
 * death shards and damage numbers all come from pre-allocated pools.
 */
export interface Poolable {
  active: boolean;
}

export class Pool<T extends Poolable> {
  private readonly items: T[] = [];
  private readonly free: number[] = [];
  private readonly factory: () => T;

  constructor(factory: () => T, preallocate = 0) {
    this.factory = factory;
    for (let i = 0; i < preallocate; i += 1) {
      const item = factory();
      item.active = false;
      this.items.push(item);
      this.free.push(i);
    }
  }

  /** Total capacity ever allocated (live + free). */
  get capacity(): number {
    return this.items.length;
  }

  /** Items currently handed out. */
  get activeCount(): number {
    return this.items.length - this.free.length;
  }

  acquire(): T {
    const index = this.free.pop();
    if (index === undefined) {
      const item = this.factory();
      item.active = true;
      this.items.push(item);
      return item;
    }
    const item = this.items[index];
    if (item === undefined) throw new Error(`Pool index ${index} out of range`);
    item.active = true;
    return item;
  }

  release(item: T): void {
    if (!item.active) return;
    item.active = false;
    const index = this.items.indexOf(item);
    if (index >= 0) this.free.push(index);
  }

  /** Releases everything; keeps capacity so no reallocation happens next round. */
  releaseAll(): void {
    this.free.length = 0;
    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i];
      if (item !== undefined) item.active = false;
      this.free.push(i);
    }
  }

  /** Iterates only live items. Mutation during iteration is not supported. */
  forEachActive(visit: (item: T) => void): void {
    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i];
      if (item !== undefined && item.active) visit(item);
    }
  }

  /** Read-only view of all slots; callers must check `active`. */
  get slots(): readonly T[] {
    return this.items;
  }
}
