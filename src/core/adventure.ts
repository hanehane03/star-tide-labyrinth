import { bags, blueRuins, corridor, dungeons, enemies, forgeRecipes, items, moonMaze, type Dungeon } from '../content/content.ts'
import { bosses } from '../content/bosses.ts'
import { resonances } from '../content/resonances.ts'
import { specialFloors } from '../content/special-floors.ts'
import type { Home, Outcome, Profile, Report, Run } from './model.ts'
import { hasDungeonClear } from './profile.ts'

export type FallCause = 'hunger' | 'poison' | 'collapse' | `enemy:${string}`
export interface AdventureEntry extends Report { dungeon: string; milliseconds: number; cause?: FallCause }
export interface DungeonStats { attempts: number; depth: number; bestTurns?: number; clears?: number; returns?: number }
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
  if (report.outcome === 'clear') {
    stat.clears = dungeonOutcome(profile.home, run.dungeon.id, 'clear') + 1
    stat.bestTurns = Math.min(stat.bestTurns ?? report.turn, report.turn)
  }
  if (report.outcome === 'return') stat.returns = dungeonOutcome(profile.home, run.dungeon.id, 'return') + 1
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

export interface Achievement { id: string; title: string; hint: string; done: (home: Home) => boolean; hidden?: true }
const originalAchievements: readonly Achievement[] = [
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

function dungeonOutcome(home: Home, id: string, outcome: 'clear' | 'return') {
  const book = home.journal
  const stat = book?.dungeons[id]
  const count = outcome === 'clear' ? stat?.clears : stat?.returns
  return count ?? Math.max(outcome === 'clear' && stat?.bestTurns !== undefined ? 1 : 0,
    book?.history.filter(entry => entry.dungeon === id && entry.outcome === outcome).length ?? 0)
}

function dungeonAchievements(dungeon: Dungeon): Achievement[] {
  const { id, name, floors, endless } = dungeon
  const result: Achievement[] = [{
    id: `return-${id}`, title: `${name}からの帰り星`, hint: `${name}から途中帰還する。`,
    done: home => dungeonOutcome(home, id, 'return') > 0,
  }]
  if (floors > 1 || endless) {
    const goal = endless ? 20 : Math.ceil(floors / 2)
    result.push({ id: `reach-${id}`, title: `${name}の道標`, hint: `${name}の${goal}Fに到達する。`,
      done: home => (home.journal?.dungeons[id]?.depth ?? 0) >= goal })
  }
  if (!endless) {
    if (![corridor.id, blueRuins.id, moonMaze.id].includes(id)) {
      result.push({ id: `clear-${id}`, title: `${name}の踏破者`, hint: `${name}を踏破する。`, done: home => hasDungeonClear(home, id) })
    }
    result.push({ id: `master-${id}`, title: `${name}の案内人`, hint: `${name}を3回踏破する。`,
      done: home => dungeonOutcome(home, id, 'clear') >= 3 })
  }
  return result
}

const collection = (home: Home, kind: 'relic' | 'supply', phase?: 'used' | 'returned') =>
  Object.entries(home.codex?.items ?? {}).filter(([id, entry]) => items[id]?.kind === kind && (!phase ? entry.count > 0 : entry[phase])).length

type CollectionGoal = { slug: string; names: [string, string, string]; levels: [number, number, number]; what: string; count: (h: Home) => number }
const collectionGoals: CollectionGoal[] = [
  { slug: 'relic-seen', names: ['遺物の手ほどき', '潮の目利き', '星庫の鑑定人'], levels: [5, 15, 25], what: '遺物を発見', count: h => collection(h, 'relic') },
  { slug: 'relic-use', names: ['遺物の試し手', '星器の使い手', '遺物の熟練者'], levels: [3, 10, 18], what: '遺物を使用', count: h => collection(h, 'relic', 'used') },
  { slug: 'relic-return', names: ['星の持ち帰り人', '潮の収集家', '星庫の守り手'], levels: [3, 10, 20], what: '遺物を持ち帰る', count: h => collection(h, 'relic', 'returned') },
  { slug: 'supply-use', names: ['道具の使い分け', '探索の支度人', '備えの達人'], levels: [3, 8, 15], what: '消耗品を使用', count: h => collection(h, 'supply', 'used') },
  { slug: 'enemy-types', names: ['迷宮の見習い', '魔物に詳しい者', '潮路の討伐者'], levels: [4, 8, 14], what: '敵を討伐', count: h => Object.values(h.codex?.enemies ?? {}).filter(n => n > 0).length },
  { slug: 'trap-types', names: ['足元を見る者', '刻印を読む者', '罠の観察者'], levels: [3, 6, 9], what: '罠を発見', count: h => h.codex?.traps.length ?? 0 },
]

export const achievements: readonly Achievement[] = [
  ...originalAchievements,
  ...dungeons.flatMap(dungeonAchievements),
  ...resonances.map((recipe): Achievement => ({ id: `resonance-${recipe.id}`, title: `${recipe.name}の奏者`,
    hint: `共鳴「${recipe.name}」を発見する。`, hidden: true, done: home => home.resonances?.includes(recipe.id) === true })),
  ...Object.entries(specialFloors).map(([id, room]): Achievement => ({ id: `special-${id}`, title: `${room.name}の来訪者`,
    hint: `${room.name}を発見する。`, hidden: true, done: home => home.exploration?.floors.some(floor => floor === id) === true })),
  ...forgeRecipes.map((recipe): Achievement => ({ id: `fusion-${recipe.result}`, title: `${items[recipe.result].name}の作り手`,
    hint: `${items[recipe.result].name}を特殊合成する。`, hidden: true, done: home => home.codex?.fusions?.includes(recipe.result) === true })),
  ...Object.keys(bosses).map((id): Achievement => ({ id: `boss-${id}`, title: `${enemies[id].name}を越えて`,
    hint: `${enemies[id].name}を討伐する。`, hidden: true, done: home => (home.codex?.enemies[id] ?? 0) > 0 })),
  ...collectionGoals.flatMap(goal => goal.levels.map((level, i) => ({
    id: `${goal.slug}-${level}`, title: goal.names[i], hint: `${level}種類の${goal.what}。`, done: (home: Home) => goal.count(home) >= level,
  }))),
  { id: 'bank-100', title: '港の預け人', hint: '保管中の星貨を100枚にする。', done: home => home.bank >= 100 },
  { id: 'bank-1000', title: '港の金庫番', hint: '保管中の星貨を1000枚にする。', done: home => home.bank >= 1000 },
  { id: 'shards-75', title: '星片の積み手', hint: '星片を累計75個獲得する。', done: home => (home.journal?.shards ?? 0) >= 75 },
  { id: 'shards-150', title: '星片の蔵主', hint: '星片を累計150個獲得する。', done: home => (home.journal?.shards ?? 0) >= 150 },
  { id: 'endless-100', title: '百階の足跡', hint: '無限回廊100Fに到達する。', done: home => (home.journal?.dungeons['endless-corridor']?.depth ?? 0) >= 100 },
  { id: 'endless-200', title: '二百階の旅人', hint: '無限回廊200Fに到達する。', done: home => (home.journal?.dungeons['endless-corridor']?.depth ?? 0) >= 200 },
  { id: 'bag-collection', title: '旅荷の選び手', hint: '収納装備をすべて見つける。', done: home => bags.every(def => home.codex?.items[def.id]?.count) },
  { id: 'fusion-collection', title: '星継ぎの伝承者', hint: 'すべての特殊合成を発見する。', hidden: true,
    done: home => forgeRecipes.every(recipe => home.codex?.fusions?.includes(recipe.result)) },
  { id: 'returned-legend', title: '伝説を運んだ者', hint: '伝説の遺物を持ち帰る。', hidden: true,
    done: home => Object.entries(home.codex?.items ?? {}).some(([id, entry]) => entry.returned && items[id]?.kind === 'relic' && items[id].rarity === 4) },
  { id: 'returned-phantom', title: '幻を港へ', hint: '幻の遺物を持ち帰る。', hidden: true,
    done: home => Object.entries(home.codex?.items ?? {}).some(([id, entry]) => entry.returned && items[id]?.kind === 'relic' && items[id].rarity === 5) },
]

export const hasAchievement = (home: Home, entry: Achievement) => home.journal?.earned?.includes(entry.id) === true || entry.done(home)

export function recordAchievements(home: Home) {
  const known = new Set(home.journal?.earned)
  const earned = achievements.filter(entry => !known.has(entry.id) && entry.done(home)).map(entry => entry.id)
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
  if (cause === 'collapse') return '長時間滞在の強制退出（検証）'
  return cause ? enemies[cause.slice('enemy:'.length)]?.name ?? '不明' : '不明'
}
