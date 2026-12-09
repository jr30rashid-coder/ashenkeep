/** أنواع مشتركة لجميع أنظمة اللعبة */

export type TowerType = 'sniper' | 'flame' | 'frost' | 'storm';
export type EnemyType = 'skulker' | 'armored' | 'flyer' | 'giant' | 'boss';
export type QualityLevel = 'low' | 'medium' | 'high';
export type Difficulty = 'easy' | 'normal' | 'hard';

/** مراحل اللعبة */
export type GamePhase = 'menu' | 'prep' | 'combat' | 'paused' | 'won' | 'lost';

export interface TowerStats {
  cost: number;
  /** الضرر للإطلاق / الثانية للنار */
  damage: number;
  range: number;
  /** زمن التبريد بين الهجمات (ثانية) */
  cooldown: number;
  /** عدد أهداف البرق */
  chains?: number;
  /** مدة الإبطاء لبرج الصقيع */
  slowFactor?: number;
  slowDuration?: number;
}

export interface TowerLevel extends TowerStats {
  hp: number;
}

export interface EnemyStats {
  hp: number;
  speed: number;
  /** ضرر مباشر عند الوصول إلى النواة (لكل ثانية هجوم) */
  keepDps: number;
  /** الرماد الممنوح عند القتل */
  ash: number;
  /** XP للبطل */
  xp: number;
  /** يتجاهل المسار ويطير مباشرة */
  flying?: boolean;
  /** يهاجم الأبراج القريبة */
  attacksTowers?: boolean;
  /** مقاومة الضرر:0 = عادي، 0.35 = يتحمل 35% أقل */
  armor?: number;
  scale?: number;
}

export interface WaveGroup {
  type: EnemyType;
  count: number;
  /** تأخير ظهور أول عنصر من المجموعة (ثانية من بدء الموجة) */
  delay: number;
  /** فاصل بين كل عنصر وآخر */
  interval: number;
}

export interface WaveDef {
  groups: WaveGroup[];
  /** رسالة إعلان الموجة */
  banner: string;
  boss?: boolean;
}
