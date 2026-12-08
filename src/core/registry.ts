/**
 * Generic Registry (docs/01 §2.7, docs/03 §2 rule 2).
 *
 * Adding a tower, enemy, boon or warden is a data entry, never a branch inside
 * src/sim/systems. Definitions are frozen on registration so no system can
 * mutate balance at runtime.
 */
export interface Identifiable {
  readonly id: string;
}

export class Registry<T extends Identifiable> {
  private readonly entries = new Map<string, T>();
  private readonly label: string;

  constructor(label: string) {
    this.label = label;
  }

  get name(): string {
    return this.label;
  }

  get size(): number {
    return this.entries.size;
  }

  register(def: T): this {
    if (!def.id) throw new Error(`${this.label}: definition is missing an id`);
    if (this.entries.has(def.id)) {
      throw new Error(`${this.label}: duplicate id "${def.id}"`);
    }
    this.entries.set(def.id, Object.freeze(def));
    return this;
  }

  registerMany(defs: readonly T[]): this {
    for (const def of defs) this.register(def);
    return this;
  }

  get(id: string): T | undefined {
    return this.entries.get(id);
  }

  /** Throws instead of returning undefined; use at call sites where the id is trusted. */
  require(id: string): T {
    const def = this.entries.get(id);
    if (!def) throw new Error(`${this.label}: unknown id "${id}"`);
    return def;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  ids(): readonly string[] {
    return [...this.entries.keys()];
  }

  all(): readonly T[] {
    return [...this.entries.values()];
  }

  filter(predicate: (def: T) => boolean): readonly T[] {
    return this.all().filter(predicate);
  }

  clear(): void {
    this.entries.clear();
  }
}
