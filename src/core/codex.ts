import { items } from '../content/content.ts'
import type { Status } from '../content/content.ts'
import type { Home, Item, Profile, Run } from './model.ts'
import { isUnknown } from './relic-state.ts'
import { index, walkable } from '../world/grid.ts'

export const terrain = {
  rooms: ['石畳と通路', '八方向に進める。壁の角はすり抜けられない。'],
  stairs: ['下り階段', '下の階に進むと、元の階へは戻れない。'],
  chest: ['宝箱', '隣接して調べると開けられる。'],
  gate: ['帰還星門', '指定した道具を持って星灯の港へ戻れる。'],
  shop: ['灯商いの店', '床から商品を手に取り、店主に星貨で支払う。'],
  secret: ['隠し部屋', '刻印の近くで素振りするか、探索能力で見つける。'],
  shallows: ['深星の浅瀬', '歩いて入ると星力を消費する。水辺の遺物があれば消費を防げる。'],
} as const
export type TerrainId = keyof typeof terrain
export interface CataloguedItem { count: number; highest: number; used?: true; returned?: true }
export interface Codex {
  items: Record<string, CataloguedItem>
  enemies: Record<string, number>
  enemyPlaces?: Record<string, Record<string, number[]>>
  traps: string[]
  terrain: TerrainId[]
  fusions?: string[]
  conditions?: Status[]
}

const empty = (): Codex => ({ items: {}, enemies: {}, traps: [], terrain: [], fusions: [] })
export const codex = (home: Home): Codex => home.codex ??= empty()

export function catalogueDefeat(home: Home, run: Run, enemyId: string) {
  const book = codex(home)
  book.enemies[enemyId] = (book.enemies[enemyId] ?? 0) + 1
  const places = book.enemyPlaces ??= {}
  const dungeons = places[enemyId] ??= {}
  const dungeonId = run.dungeon.id
  if (!Object.hasOwn(dungeons, dungeonId)) dungeons[dungeonId] = []
  const floors = dungeons[dungeonId]
  if (!floors.includes(run.depth)) floors.push(run.depth)
}

export function catalogueItem(home: Home, value: Item, run?: Run, stage?: 'used' | 'returned') {
  if (!Object.hasOwn(items, value.id) || isUnknown(run, value)) return
  const book = codex(home)
  const entry = book.items[value.id] ??= { count: 0, highest: value.upgrade }
  if (value.catalogued !== value.id || entry.count === 0) {
    entry.count++
    value.catalogued = value.id
  }
  entry.highest = Math.max(entry.highest, value.upgrade)
  if (stage) entry[stage] = true
}

export function catalogueTerrain(home: Home, id: TerrainId) {
  const terrain = codex(home).terrain
  if (!terrain.includes(id)) terrain.push(id)
}

export function catalogueFusion(home: Home, id: string) {
  const recipes = codex(home).fusions ??= []
  if (!recipes.includes(id)) recipes.push(id)
}

export function catalogueTrap(home: Home, id: string) {
  const traps = codex(home).traps
  if (!traps.includes(id)) traps.push(id)
}

export function catalogueCondition(home: Home, status: Status) {
  const conditions = codex(home).conditions ??= []
  if (!conditions.includes(status)) conditions.push(status)
}

export function catalogueFloor(profile: Profile, run: Run) {
  const know = (id: TerrainId) => catalogueTerrain(profile.home, id)
  const { floor } = run
  const known = (point: { x: number; y: number }) => floor.known[index(floor, point)] === 1
  know('rooms')
  if (known(floor.exit)) know('stairs')
  if (floor.gate && known(floor.gate)) know('gate')
  if (floor.shop && (known(floor.shop.room) ||
    floor.enemies.some(enemy => enemy.uid === floor.shop!.keeper && known(enemy)))) know('shop')
  if (floor.secret?.opened) know('secret')
  if (floor.chests.some(chest => walkable(floor, chest) && known(chest))) know('chest')
  for (const trap of floor.traps) {
    if (trap.shown) catalogueTrap(profile.home, trap.id)
  }
}

export function readableCodex(home: Home): Codex {
  const book = home.codex ? structuredClone(home.codex) : empty()
  for (const value of [...home.carry, ...home.warehouse]) {
    if (value.unidentified) continue
    const entry = book.items[value.id] ??= { count: 0, highest: value.upgrade }
    if (value.catalogued !== value.id) entry.count++
    entry.highest = Math.max(entry.highest, value.upgrade)
  }
  return book
}
