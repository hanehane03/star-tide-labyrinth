export const bosses = {
  'astral-warden': {
    reward: 'orbit-shard', hpThreshold: 0.5, sleepLimit: 2,
    pattern: ['beam', 'burst'] as const,
    openingDelay: 2, recoveryTurns: 2,
  },
} as const

export type BossId = keyof typeof bosses
export const bossMoves = {
  beam: { name: '星環の光条', warningTurns: 1, power: 15 },
  burst: { name: '星環の余波', warningTurns: 2, power: 19 },
} as const
export type BossMove = keyof typeof bossMoves
