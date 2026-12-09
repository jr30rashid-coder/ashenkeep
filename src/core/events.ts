/** ناقل أحداث بسيط (EventBus) */

export interface GameEvents {
  toast: { text: string; kind?: 'info' | 'good' | 'bad' | 'boss' };
  waveStart: { wave: number; banner: string };
  bossSpawn: void;
  phaseChange: { phase: string };
  ashChange: { ash: number };
  keepHp: { hp: number; max: number };
  heroChanged: void;
  towerBuilt: { kind: string };
  towerUpgraded: { level: number };
  towerSold: void;
  enemyKilled: { type: string };
  victory: void;
  defeat: void;
  abilityUsed: { id: string };
  cooldowns: { id: string; remaining: number; total: number }[];
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

class EventBus {
  private handlers = new Map<string, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(event: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(event as string);
    if (!set) {
      set = new Set();
      this.handlers.set(event as string, set);
    }
    set.add(handler as Handler<never>);
    return () => set!.delete(handler as Handler<never>);
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(event as string);
    if (!set) return;
    for (const h of set) (h as Handler<K>)(payload);
  }
}

export const bus = new EventBus();
