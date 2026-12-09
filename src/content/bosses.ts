export const bosses = {
  'astral-warden': {
    reward: 'orbit-shard', hpThreshold: 0.5, sleepLimit: 2,
    pattern: ['beam', 'burst'] as const,
    openingDelay: 2, recoveryTurns: 2, retreatRange: 0,
  },
  'lunar-oracle': {
    reward: 'lunar-lens', hpThreshold: 0.5, sleepLimit: 2,
    pattern: ['cross', 'ring'] as const,
    openingDelay: 2, recoveryTurns: 2, retreatRange: 2,
  },
  'coral-sentry': {
    reward: 'heart-of-coral', hpThreshold: 0.6, sleepLimit: 2,
    pattern: ['undertow', 'swell'] as const,
    openingDelay: 2, recoveryTurns: 3, retreatRange: 0,
  },
  'silent-vesper': {
    reward: 'vesper-feather', hpThreshold: 0.55, sleepLimit: 2,
    pattern: ['candle-cross', 'last-prayer'] as const,
    openingDelay: 3, recoveryTurns: 3, retreatRange: 2,
  },
  'orrery-serpent': {
    reward: 'serpent-orrery', hpThreshold: 0.5, sleepLimit: 2,
    pattern: ['meridian', 'gear-sweep'] as const,
    openingDelay: 3, recoveryTurns: 2, retreatRange: 0, advance: true,
  },
  'nightglass-keeper': {
    reward: 'void-crescent', hpThreshold: 0.45, sleepLimit: 2,
    pattern: ['void-slash', 'star-rend'] as const,
    openingDelay: 3, recoveryTurns: 2, retreatRange: 1, advance: true,
  },
} as const

export type BossId = keyof typeof bosses
export const bossMoves = {
  beam: { name: '星環の光条', warningTurns: 1, power: 15, tint: 0xffb15a },
  burst: { name: '星環の余波', warningTurns: 2, power: 19, tint: 0xff7b9d },
  cross: { name: '月鏡の十字光', warningTurns: 2, power: 17, tint: 0xff7b9d },
  ring: { name: '月影の輪', warningTurns: 1, power: 20, tint: 0xff7b9d, fromBoss: true },
  undertow: { name: '澪筋の逆流', warningTurns: 1, power: 17, tint: 0x9cdeff, status: 'slow' },
  swell: { name: '珊瑚潮の大波', warningTurns: 2, power: 22, tint: 0x7ee1ce, fromBoss: true },
  'candle-cross': { name: '消灯の斜光', warningTurns: 2, power: 16, tint: 0xf8c5f5, fromBoss: true },
  'last-prayer': { name: '夜祷の封蝋', warningTurns: 2, power: 18, tint: 0xffc2a1, status: 'confuse' },
  meridian: { name: '星針の子午線', warningTurns: 3, power: 20, tint: 0xf5cc78 },
  'gear-sweep': { name: '六星の歯車', warningTurns: 2, power: 23, tint: 0xa5def3, fromBoss: true },
  'void-slash': { name: '夜硝子の裂け目', warningTurns: 1, power: 19, tint: 0xcaacfe },
  'star-rend': { name: '星力の空洞', warningTurns: 2, power: 20, tint: 0xf08ab0, drain: 12 },
} as const
export type BossMove = keyof typeof bossMoves
