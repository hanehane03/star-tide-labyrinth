type Bar = readonly [bass: number, ...melody: number[]]
interface Arrangement {
  name: string
  scene: string
  seconds: number
  pulses: readonly number[]
  bass: 'sine' | 'triangle'
  strikes: readonly number[]
  bars: readonly Bar[]
}

// MIDI pitches. The last bar of each piece resolves directly into its first bass note.
export const newTracks = {
  'blue-ruins': { name: '波文の小径', scene: '蒼潮の遺跡', seconds: 3.6, bass: 'sine', pulses: [0.28, 0.88, 1.58, 2.48], strikes: [0],
    bars: [[43, 67, 74, 71, 74], [40, 64, 71, 76, 79], [36, 67, 72, 76, 74], [38, 69, 74, 76, 69],
      [43, 67, 71, 74, 78], [40, 76, 71, 67, 66], [36, 64, 67, 72, 76], [38, 74, 69, 66, 69]] },
  'moon-maze': { name: '薄月と迷い路', scene: '月影の迷宮', seconds: 4.2, bass: 'sine', pulses: [0.43, 1.08, 2.14, 2.92], strikes: [0],
    bars: [[38, 65, 69, 76, 77], [34, 62, 65, 72, 74], [41, 69, 72, 76, 79], [33, 64, 67, 73, 76],
      [38, 77, 76, 69, 65], [34, 74, 72, 69, 65], [43, 67, 70, 74, 75], [33, 76, 73, 67, 69]] },
  'astral-sanctum': { name: '石の天球儀', scene: '星環の祭殿', seconds: 3.4, bass: 'triangle', pulses: [0.14, 0.70, 1.52, 2.30], strikes: [0],
    bars: [[40, 59, 66, 71, 78], [43, 62, 69, 74, 81], [36, 60, 67, 71, 76], [35, 63, 66, 69, 75],
      [40, 59, 64, 71, 76], [45, 64, 67, 72, 79], [36, 60, 64, 67, 71], [35, 63, 69, 75, 78]] },
  'coral-boss': { name: '逆潮の門衛', scene: '珊瑚礁の潮衛', seconds: 2.8, bass: 'triangle', pulses: [0.23, 0.69, 1.28, 2.04], strikes: [0, 0.96, 1.90],
    bars: [[36, 60, 67, 63, 70], [37, 61, 68, 64, 71], [39, 63, 70, 70, 75], [43, 62, 67, 74, 71],
      [36, 67, 72, 75, 79], [34, 65, 70, 73, 77], [38, 65, 68, 74, 77], [43, 71, 68, 74, 77]] },
  'vault-boss': { name: '闇を量る刻', scene: '灰翼・天球蛇・夜硝子のボス戦', seconds: 2.6, bass: 'triangle', pulses: [0.20, 0.53, 1.13, 1.72], strikes: [0, 0.74, 1.54],
    bars: [[33, 57, 64, 70, 69], [34, 58, 65, 71, 70], [40, 64, 67, 71, 74], [32, 56, 64, 71, 75],
      [33, 60, 64, 69, 76], [41, 65, 69, 72, 77], [38, 62, 65, 69, 74], [40, 56, 62, 68, 71]] },
} satisfies Record<string, Arrangement>

export type NewTrack = keyof typeof newTracks

export function frequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12)
}
