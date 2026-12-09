import { bosses, type BossId } from '../content/bosses.ts'
import type { Floor, Run } from '../core/model.ts'
import { spawnEnemy } from './generate.ts'
import { shallowWater } from './flood.ts'

const arena = [
  '###########',
  '#.........#',
  '#.........#',
  '#..#...#..#',
  '#.........#',
  '#.........#',
  '#.........#',
  '#..#...#..#',
  '#.........#',
  '#.........#',
  '###########',
]
const lunarArena = [
  '###########',
  '#.........#',
  '#.........#',
  '#.#.....#.#',
  '#.........#',
  '#.........#',
  '#.........#',
  '#..#...#..#',
  '#.........#',
  '#.........#',
  '###########',
]
const arenas: Record<BossId, readonly string[]> = {
  'astral-warden': arena,
  'lunar-oracle': lunarArena,
  'coral-sentry': [
    '###########', '#.........#', '#.~~.~~...#', '#.~~.~~...#', '#.........#',
    '#..~...~..#', '#..~...~..#', '#...~~~...#', '#.........#', '#.........#', '###########',
  ],
  'silent-vesper': [
    '###########', '#.........#', '#...#.....#', '#.#.....#.#', '#.........#',
    '#..#...#..#', '#.........#', '#.#.....#.#', '#.........#', '#.........#', '###########',
  ],
  'orrery-serpent': [
    '###########', '#.........#', '#..#...#..#', '#.........#', '#.........#',
    '#.#.....#.#', '#.........#', '#...#.#...#', '#.........#', '#.........#', '###########',
  ],
  'nightglass-keeper': [
    '###########', '#.........#', '#.#.....#.#', '#.##......#', '#.........#',
    '#.........#', '#......##.#', '#.#.......#', '#.........#', '#.........#', '###########',
  ],
}

export function generateArena(run: Pick<Run, 'depth' | 'serial' | 'rng'>, bossId: BossId): Floor {
  const map = arenas[bossId]
  const width = map[0].length
  const height = map.length
  const boss = spawnEnemy(run, { x: 5, y: 4 }, bossId)
  return {
    width, height, tiles: map.flatMap(row => Array.from(row, t => t === '#' ? 0 : t === '~' ? shallowWater : 1)),
    rooms: [{ x: 1, y: 1, w: width - 2, h: height - 2 }],
    start: { x: 5, y: 8 }, exit: { x: 5, y: 1 },
    enemies: [boss], ground: [], traps: [], chests: [],
    known: Array<number>(width * height).fill(0), visible: Array<number>(width * height).fill(0),
    boss: { id: bossId, uid: boss.uid, ready: bosses[bossId].openingDelay },
  }
}
