/**
 * Uniform spatial hash for targeting and proximity queries.
 *
 * Cell size follows docs/03 §4 (2u). The grid buckets are pre-allocated and reused;
 * no allocation happens during a query.
 */
export interface Point2D {
  x: number;
  z: number;
}

export class SpatialHash<T extends Point2D> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly scratch: T[] = [];

  constructor(cellSize = 2) {
    if (!(cellSize > 0)) throw new Error('SpatialHash cellSize must be > 0');
    this.cellSize = cellSize;
  }

  private key(x: number, z: number): string {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    return `${cx}:${cz}`;
  }

  clear(): void {
    for (const bucket of this.cells.values()) bucket.length = 0;
  }

  insert(item: T): void {
    const key = this.key(item.x, item.z);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(item);
  }

  rebuild(items: Iterable<T>): void {
    this.clear();
    for (const item of items) this.insert(item);
  }

  /** Returns a reused array of candidates in cells overlapping the query circle. */
  query(x: number, z: number, radius: number): readonly T[] {
    this.scratch.length = 0;
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(`${cx}:${cz}`);
        if (!bucket) continue;
        for (const item of bucket) this.scratch.push(item);
      }
    }
    return this.scratch;
  }

  /**
   * Returns the reused scratch array after clearing it. Lets the hot loop fill the
   * grid WITHOUT materialising an array of live enemies each frame (zero GC).
   */
  beginRebuild(): T[] {
    this.clear();
    this.scratch.length = 0;
    return this.scratch;
  }

  /** Number of items in the last query result (valid until the next query). */
  get lastQueryCount(): number {
    return this.scratch.length;
  }

  get cellCount(): number {
    return this.cells.size;
  }

  get itemCount(): number {
    let total = 0;
    for (const bucket of this.cells.values()) total += bucket.length;
    return total;
  }
}
