export const MAX_LEVEL = 50;

/** Total XP required to reach a level. Level 1 = 0 XP, level 2 = 40, level 50 = 96,040. */
export function xpToReach(level: number): number {
  return Math.floor(40 * (level - 1) ** 2);
}

export function levelForXp(xp: number): number {
  for (let level = MAX_LEVEL; level >= 2; level--) {
    if (xp >= xpToReach(level)) return level;
  }
  return 1;
}
