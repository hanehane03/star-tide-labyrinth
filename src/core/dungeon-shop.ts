import { items } from '../content/content.ts'
import type { Enemy, Floor, Home, Point, Run } from './model.ts'
import { roll } from './random.ts'
import { isUnknown, markFoundRelic } from './relic-state.ts'
import { harborStock, salePrice, shopSale } from './shop.ts'
import { item, spawnEnemy, vacant } from '../world/generate.ts'
import { distance, inRoom, same } from '../world/grid.ts'
import { catalogueItem } from './codex.ts'

export const dungeonShopRules = { minFloor: 3, chance: 12, stock: 3, unknownPrice: 28, maxPursuers: 1 } as const
type Generation = Pick<Run, 'rng' | 'serial' | 'depth' | 'dungeon' | 'identification'>
const stockIds = ['salve', 'fruit', 'antidote', 'upgrade', 'mirror', 'appraisal', 'purification', 'fossil', 'wing']

function roomPoints(room: Floor['rooms'][number]): Point[] {
  return Array.from({ length: room.w * room.h }, (_, i) => ({ x: room.x + i % room.w, y: room.y + Math.floor(i / room.w) }))
}

export function placeDungeonShop(run: Generation, floor: Floor, forced = false): boolean {
  const random = { rng: (run.rng ^ 0x41a9ced6) >>> 0 }
  if (floor.shop || (!forced && (run.depth < dungeonShopRules.minFloor || roll(random, 100) >= dungeonShopRules.chance))) return false
  const choices = floor.rooms.filter(room => !inRoom(room, floor.start) && !inRoom(room, floor.exit) &&
    (!floor.gate || !inRoom(room, floor.gate)) && (room.w - 1) * (room.h - 1) > dungeonShopRules.stock)
  if (!choices.length) return false
  const room = choices[roll(random, choices.length)]
  floor.enemies = floor.enemies.filter(value => !inRoom(room, value))
  floor.ground = floor.ground.filter(value => !inRoom(room, value))
  floor.chests = floor.chests.filter(value => !inRoom(room, value))
  floor.traps = floor.traps.filter(value => !inRoom(room, value))
  const places = roomPoints(room).filter(point => point.x !== room.x && point.y !== room.y)
  const take = () => places.splice(roll(random, places.length), 1)[0]
  const keeper = spawnEnemy(run, take(), 'shopkeeper')
  floor.enemies.push(keeper)
  const goods = stockIds.filter(id => items[id].min <= run.depth)
  const stock = Array.from({ length: dungeonShopRules.stock }, () => {
    const id = goods[roll(random, goods.length)]
    const value = markFoundRelic(run, item(++run.serial, id))
    const price = value.unidentified ? dungeonShopRules.unknownPrice
      : harborStock.find(entry => entry.id === id)?.price ?? salePrice(value) * 2
    floor.ground.push({ ...take(), item: value })
    return { uid: value.uid, price }
  })
  floor.shop = { room, keeper: keeper.uid, stock }
  return true
}

export const isNeutralKeeper = (run: Run, enemy: Enemy) => run.floor.shop?.keeper === enemy.uid && !run.floor.shop.wanted
export const shopWanted = (run: Run) => run.floor.shop?.wanted === true
export const shopInside = (run: Run, at: Point = run.player) => !!run.floor.shop && inRoom(run.floor.shop.room, at)
export const shopOpen = (run: Run) => shopInside(run) && !shopWanted(run) && run.floor.enemies.some(enemy => enemy.uid === run.floor.shop?.keeper)

export function unpaidPrice(run: Run, uid: number): number | undefined {
  return !shopWanted(run) ? run.floor.shop?.stock.find(entry => entry.uid === uid)?.price : undefined
}

export function shopDebt(run: Run): number {
  return run.player.inventory.reduce((sum, entry) => sum + (unpaidPrice(run, entry.uid) ?? 0), 0)
}

export function leavingWithDebt(run: Run, to: Point) {
  return shopInside(run) && !shopInside(run, to) && shopDebt(run) > 0
}

export const shopBlocksReturn = (run: Run) => shopWanted(run) || shopDebt(run) > 0

export function raiseAlarm(run: Run): boolean {
  const shop = run.floor.shop
  if (!shop || shop.wanted) return false
  shop.wanted = true
  const nearby = run.floor.rooms.flatMap(roomPoints)
    .filter(point => distance(point, run.player) >= 2 && !same(point, run.player) && vacant(run.floor, point))
    .sort((a, b) => distance(a, run.player) - distance(b, run.player))
  for (const point of nearby.slice(0, dungeonShopRules.maxPursuers)) run.floor.enemies.push(spawnEnemy(run, point, 'pursuer'))
  return true
}

export function settleDungeonShop(run: Run): boolean {
  if (!shopOpen(run)) return false
  const amount = shopDebt(run)
  if (!amount || run.player.gold < amount) return false
  const held = new Set(run.player.inventory.map(entry => entry.uid))
  run.player.gold -= amount
  run.floor.shop!.stock = run.floor.shop!.stock.filter(entry => !held.has(entry.uid))
  return true
}

export function sellInDungeon(home: Home, run: Run, uid: number): boolean {
  if (!shopOpen(run) || unpaidPrice(run, uid) !== undefined) return false
  const quote = shopSale(run.player.inventory, run.player.gear, uid)
  if ('error' in quote || isUnknown(run, quote.held) || !Number.isSafeInteger(run.player.gold + quote.price)) return false
  catalogueItem(home, quote.held, run)
  run.player.inventory = quote.next
  run.player.gear = quote.gear
  run.player.gold += quote.price
  return true
}
