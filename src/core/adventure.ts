import { blueRuins, corridor, enemies, moonMaze } from '../content/content.ts'
import type { Home, Outcome, Profile, Report, Run } from './model.ts'
import { hasDungeonClear } from './profile.ts'

export type FallCause = 'hunger' | 'poison' | `enemy:${string}`
export interface AdventureEntry extends Report { dungeon: string; milliseconds: number; cause?: FallCause }
export interface DungeonStats { attempts: number; depth: number; bestTurns?: number }
export interface Journal {
  outcomes: Record<Outcome, number>
  dungeons: Record<string, DungeonStats>
  history: AdventureEntry[]
  milliseconds: number
  shards: number
  title?: string
  earned?: string[]
}

export const journalRules = { history: 30, idleMilliseconds: 60_000, kills: 20, upgrade: 10, shards: 30 } as const
const emptyJournal = (): Journal => ({
  outcomes: { clear: 0, return: 0, death: 0 }, dungeons: {}, history: [], milliseconds: 0, shards: 0,
})
export const journal = (home: Home): Journal => home.journal ??= emptyJournal()
export const readJournal = (home: Home): Journal => home.journal ?? emptyJournal()

export function noteJourney(profile: Profile, run: Run) {
  const book = journal(profile.home)
  if (!Object.hasOwn(book.dungeons, run.dungeon.id)) book.dungeons[run.dungeon.id] = { attempts: 0, depth: 0 }
  const stat = book.dungeons[run.dungeon.id]
  if (run.journey !== run.dungeon.id) {
    stat.attempts++
    run.journey = run.dungeon.id
  }
  stat.depth = Math.max(stat.depth, run.depth)
  return stat
}

export function closeJourney(profile: Profile, run: Run, report: Report) {
  const stat = noteJourney(profile, run)
  const book = journal(profile.home)
  book.outcomes[report.outcome]++
  const milliseconds = run.elapsed ?? 0
  book.milliseconds += milliseconds
  book.shards += report.shards
  if (report.outcome === 'clear') stat.bestTurns = Math.min(stat.bestTurns ?? report.turn, report.turn)
  const entry: AdventureEntry = { ...report, dungeon: run.dungeon.id, milliseconds }
  if (report.outcome === 'death' && run.fall) entry.cause = run.fall
  book.history = [entry, ...book.history].slice(0, journalRules.history)
}

export function totalKills(home: Home) {
  return Object.values(home.codex?.enemies ?? {}).reduce((sum, count) => sum + count, 0)
}

export function highestUpgrade(home: Home) {
  return Math.max(0, ...Object.values(home.codex?.items ?? {}).map(entry => entry.highest),
    ...home.carry.map(item => item.upgrade), ...home.warehouse.map(item => item.upgrade))
}

interface Achievement { id: string; title: string; hint: string; done: (home: Home) => boolean; hidden?: true }
export const achievements: readonly Achievement[] = [
  { id: 'first-return', title: '帰り星', hint: '探索の途中から生還する。', done: home => Boolean(home.journal?.outcomes.return) },
  { id: 'first-clear', title: '星灯の先達', hint: '星灯の回廊を踏破する。', done: home => hasDungeonClear(home, corridor.id) },
  { id: 'blue-ruins', title: '蒼潮の踏破者', hint: '蒼潮の遺跡を踏破する。', done: home => hasDungeonClear(home, blueRuins.id) },
  { id: 'moon-maze', title: '月影を越えて', hint: '月影の迷宮を踏破する。', done: home => hasDungeonClear(home, moonMaze.id) },
  { id: 'resonance', title: '星の聞き手', hint: '遺物の共鳴を発見する。', done: home => Boolean(home.resonances?.length) },
  { id: 'secret', title: '壁の向こうの星', hint: '隠し部屋を見つける。', done: home => Boolean(home.exploration?.secretRooms), hidden: true },
  { id: 'hunter', title: '潮路の守り手', hint: `敵を累計${journalRules.kills}体討伐する。`,
    done: home => totalKills(home) >= journalRules.kills },
  { id: 'artisan', title: '星打ち', hint: `強化値＋${journalRules.upgrade}の遺物を記録する。`,
    done: home => highestUpgrade(home) >= journalRules.upgrade },
  { id: 'shards', title: '星片の蒐集家', hint: `星片を累計${journalRules.shards}個獲得する。`,
    done: home => (home.journal?.shards ?? 0) >= journalRules.shards },
]

export const hasAchievement = (home: Home, entry: Achievement) => home.journal?.earned?.includes(entry.id) === true || entry.done(home)

export function recordAchievements(home: Home) {
  const known = home.journal?.earned ?? []
  const earned = achievements.filter(entry => !known.includes(entry.id) && entry.done(home)).map(entry => entry.id)
  if (earned.length) journal(home).earned = [...known, ...earned]
}

export function chooseTitle(home: Home, id: string) {
  if (id && !achievements.some(entry => entry.id === id && hasAchievement(home, entry))) return false
  recordAchievements(home)
  if (id) journal(home).title = id
  else if (home.journal) delete home.journal.title
  return true
}

export function currentTitle(home: Home) {
  return achievements.find(entry => entry.id === home.journal?.title && hasAchievement(home, entry))?.title
}

export function fallLabel(cause: FallCause | undefined) {
  if (cause === 'hunger') return '星力切れ'
  if (cause === 'poison') return '毒'
  return cause ? enemies[cause.slice('enemy:'.length)]?.name ?? '不明' : '不明'
}
