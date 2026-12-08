/**
 * Level registry access (docs/03 §2: data grows, systems do not).
 *
 * A level is a plain data file; the FSM reads it and never knows which level it is
 * playing. Level 2 and 3 arrive in P6 as sibling files.
 */
export { LEVEL1, chapterForWave, intensityForWave, type Chapter, type LevelDef } from './level1.js';

import { LEVEL1, type LevelDef } from './level1.js';

export const LEVELS: readonly LevelDef[] = [LEVEL1];

export function levelById(id: string): LevelDef | undefined {
  return LEVELS.find((level) => level.id === id);
}
