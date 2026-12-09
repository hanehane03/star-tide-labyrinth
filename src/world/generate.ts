import { appearsAt, balance, enemies, enemyList, finalFloor, items, trapList, type EnemyDef } from '../content/content.ts'
import type { Enemy, Floor, Item, Point, Room, Run } from '../core/model.ts'
import { choose, roll, weighted } from '../core/random.ts'
import { markFoundRelic, startingIdentification } from '../core/relic-state.ts'
import { placeDungeonShop } from '../core/dungeon-shop.ts'
import { placeSpecial, type FloorPreview } from './special.ts'
import { dungeonLayout } from '../content/dungeon-layouts.ts'
import { floorCount, lootWeight, resolveFloorBalance, type FloorBalance } from '../content/dungeon-balance.ts'
import { generateArena } from './arena.ts'
import { floodRooms } from './flood.ts'
import { endlessRules } from '../content/endgame.ts'
import { closedChest, distance, inRoom, index, occupied, same, walkable } from './grid.ts'

export function item(uid: number, id: string, upgrade = 0): Item {
  const def = items[id]
  if (!def) throw new Error('不明な道具 ' + id)
  return { uid, id, upgrade, charges: def.kind === 'supply' ? def.charges ?? 1 : 1 }
}

const center = (r: Room): Point => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) })

export function enemyPool(run: Pick<Run, 'depth' | 'dungeon'>, weights: FloorBalance['enemies']['weights']) {
  return (enemyList as readonly EnemyDef[]).filter(entry => appearsAt(entry, run.dungeon.id, run.depth) &&
    (!entry.habitats || entry.habitats.includes(run.dungeon.id)))
    .map(entry => ({ ...entry, weight: weights[entry.id] ?? entry.weight })).filter(entry => entry.weight > 0)
}

export function spawnEnemy(run: Pick<Run, 'serial'>, point: Point, id: string): Enemy {
  const def = enemies[id]
  return { ...point, id: def.id, uid: ++run.serial, hp: def.hp, statuses: {}, awake: def.trait !== 'mimic', stolen: 0 }
}

export function vacant(floor: Floor, point: Point): boolean {
  return walkable(floor, point) && !occupied(floor, point) && !closedChest(floor, point) &&
    !same(floor.exit, point) && (!floor.gate || !same(floor.gate, point))
}

export function generateFloor(run: Pick<Run, 'depth' | 'serial' | 'rng' | 'dungeon' | 'identification'>, preview?: FloorPreview): Floor {
  const { boss, bossId, endless } = run.dungeon
  const lastFloor = finalFloor(run.dungeon, run.depth)
  if (boss && bossId && lastFloor) return generateArena(run, bossId)
  const { width, height, columns, rows, dx, dy } = dungeonLayout(run.dungeon.id)
  const tuning = resolveFloorBalance(run.dungeon, run.depth)
  const cells = width * height
  const rooms: Room[] = []
  const floor: Floor = {
    width, height, tiles: Array<number>(cells).fill(0), rooms,
    start: { x: 1, y: 1 }, exit: { x: 1, y: 1 }, enemies: [], ground: [], traps: [], chests: [],
    known: Array<number>(cells).fill(0), visible: Array<number>(cells).fill(0),
  }
  const carve = (x: number, y: number) => { floor.tiles[index(floor, { x, y })] = 1 }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const r: Room = {
        x: 1 + col * dx + roll(run, 3), y: 1 + row * dy + roll(run, 2),
        w: 4 + roll(run, 3), h: 3 + roll(run, 3),
      }
      rooms.push(r)
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) carve(x, y)
      }
    }
  }
  const join = (a: Point, b: Point) => {
    const corner = roll(run, 2) === 0 ? { x: a.x, y: b.y } : { x: b.x, y: a.y }
    for (const [from, to] of [[a, corner], [corner, b]]) {
      for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
        for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) carve(x, y)
      }
    }
  }
  for (let i = 1; i < rooms.length; i++) {
    const links = [i >= columns ? i - columns : -1, i % columns ? i - 1 : -1].filter(value => value >= 0)
    const parent = choose(run, links)
    join(center(rooms[parent]), center(rooms[i]))
    if (links.length === 2 && roll(run, 4) === 0) join(center(rooms[links.find(link => link !== parent)!]), center(rooms[i]))
  }
  const startRoom = choose(run, rooms)
  floor.start = center(startRoom)
  const farRooms = [...rooms].sort((a, b) => distance(center(b), floor.start) - distance(center(a), floor.start))
  floor.exit = center(choose(run, farRooms.slice(0, 3)))
  if (run.depth % (endless ? endlessRules.returnEvery : 10) === 0 && !lastFloor) {
    floor.gate = center(farRooms.find(room => !same(center(room), floor.exit))!)
    floor.returnLimit = balance.returnMin + roll(run, balance.returnMax - balance.returnMin + 1)
  }

  const candidates = rooms.filter(room => room !== startRoom).flatMap(room =>
    Array.from({ length: room.w * room.h }, (_, i) => ({ room, at: { x: room.x + i % room.w, y: room.y + Math.floor(i / room.w) } })))
    .filter(({ at }) => !same(at, floor.exit) && (!floor.gate || !same(at, floor.gate)))
  const next = (random: { rng: number } = run): Point | undefined =>
    candidates.length ? candidates.splice(roll(random, candidates.length), 1)[0].at : undefined
  const roomLoot = new Map<Room, number>()
  const nextLoot = (random: { rng: number }) => {
    const choices = candidates.filter(({ room }) =>
      (roomLoot.get(room) ?? 0) < (room.w * room.h <= tuning.loot.smallRoomArea ? tuning.loot.smallRoomLimit : tuning.loot.roomLimit))
    if (!choices.length) return
    const choice = choose(random, choices)
    candidates.splice(candidates.indexOf(choice), 1)
    roomLoot.set(choice.room, (roomLoot.get(choice.room) ?? 0) + 1)
    return choice.at
  }
  const available = Object.values(items).filter(def => appearsAt(def, run.dungeon.id, run.depth))
    .map(def => ({ ...def, weight: lootWeight(def, tuning.loot) })).filter(def => def.weight > 0)
  const loot = available.filter(def => def.id !== 'aurora')
  const commonRelics = loot.filter(def => def.kind === 'relic')
  const supplies = loot.filter(def => def.kind === 'supply' && ['heal', 'dawn-heal', 'food', 'feast'].includes(def.effect.type))
  const reserved = supplies.length ? Math.min(tuning.loot.draws, tuning.loot.supportDraws) : 0
  const treasure = available.filter(def => def.kind === 'relic')
  const drop = (id: string, random: { rng: number } = run) =>
    markFoundRelic(run, item(++run.serial, id, items[id].kind === 'relic' ? roll(random, 3) : 0))
  const placeLoot = (count: number, pool: typeof available, random: { rng: number } = run) => {
    if (!pool.length) return
    for (let i = 0; i < count; i++) {
      const at = nextLoot(random)
      if (!at) break
      floor.ground.push({ ...at, item: drop(weighted(random, pool).id, random) })
    }
  }
  const foePool = enemyPool(run, tuning.enemies.weights)
  for (let i = 0; foePool.length && i < floorCount(tuning.enemies.initial, tuning.enemies.depthStep, run.depth); i++) {
    const at = next()
    if (!at) break
    floor.enemies.push(spawnEnemy(run, at, weighted(run, foePool).id))
  }
  placeLoot(tuning.loot.draws - reserved, loot)
  placeLoot(tuning.loot.guaranteedRelics, commonRelics)
  if (run.depth === 1) {
    const beside = { x: floor.start.x + 1, y: floor.start.y }
    if (run.dungeon.carry) {
      if (tuning.loot.entranceRelic && commonRelics.length && inRoom(startRoom, beside)) {
        floor.ground.push({ ...beside, item: drop(weighted(run, commonRelics).id) })
      }
    } else {
      const places = [beside, { x: floor.start.x - 1, y: floor.start.y }, { x: floor.start.x, y: floor.start.y - 1 }]
      for (const [i, at] of places.entries()) {
        const id = tuning.loot.bareEntrance[i]
        if (id && inRoom(startRoom, at)) floor.ground.push({ ...at, item: drop(id) })
      }
    }
  }
  for (const id of tuning.loot.fixedSupplies) {
    const at = nextLoot(run)
    if (!at) break
    floor.ground.push({ ...at, item: drop(id) })
  }
  const gold = tuning.gold
  for (let i = 0; i < gold.floorPiles; i++) {
    const at = next()
    if (!at) break
    floor.ground.push({ ...at, gold: gold.floorBase + Math.min(run.depth, gold.depthCap) * gold.perDepth + roll(run, gold.floorRandom) })
  }
  const eligibleTraps = trapList.filter(def => appearsAt(def, run.dungeon.id, run.depth) &&
    (def.effect !== 'pit' || !finalFloor(run.dungeon, run.depth)))
    .map(def => ({ ...def, weight: tuning.traps.weights[def.id] ?? def.weight })).filter(def => def.weight > 0)
  for (let i = 0; i < floorCount(tuning.traps.initial, tuning.traps.depthStep, run.depth); i++) {
    const at = next()
    if (!at || !eligibleTraps.length) break
    floor.traps.push({ ...at, id: weighted(run, eligibleTraps).id, shown: false })
  }
  if (run.depth === 10 || roll(run, 3) === 0) {
    const at = treasure.length ? next() : undefined
    if (at) floor.chests.push({ ...at, item: drop(weighted(run, treasure).id) })
  }
  placeDungeonShop(run, floor)
  placeSpecial(run, floor, tuning, preview)
  // Reserve vital supplies outside the shop, using a separate random stream.
  for (let i = candidates.length - 1; i >= 0; i--) {
    const { at } = candidates[i]
    if ((floor.shop && inRoom(floor.shop.room, at)) || occupied(floor, at) || closedChest(floor, at) ||
      floor.ground.some(pile => same(pile, at))) candidates.splice(i, 1)
  }
  const extras = { rng: (run.rng ^ 0x0ef64ae5) >>> 0 }
  placeLoot(reserved, supplies, extras)
  placeLoot(tuning.loot.bonusDraws, loot, extras)
  if (endless && run.depth % endlessRules.milestone === 0) {
    const at = next()
    if (at) floor.chests.push({ ...at, item: drop(endlessRules.reward) })
  }
  const kind = floor.special?.id
  const pools = kind === 'tidepool' ? tuning.special.tidePools : tuning.terrain.pools
  if (pools > 0) floodRooms(floor, pools, { rng: (run.rng ^ 0xbae51058) >>> 0 })
  if (kind === 'veil' || kind === 'erosion') {
    const shopStock = new Set(floor.shop?.stock.map(value => value.uid))
    const relics = [...floor.ground, ...floor.chests].flatMap(pile =>
      pile.item && items[pile.item.id].kind === 'relic' && !shopStock.has(pile.item.uid) ? [pile.item] : [])
    if (kind === 'veil') {
      run.identification ??= startingIdentification({ ...run.dungeon, identification: 'none' }, run.rng)
      for (const value of relics) if (!run.identification!.known.includes(value.id)) value.unidentified = true
    } else {
      for (const value of relics.filter(value => !value.eroded).slice(0, 2)) value.eroded = true
    }
  }
  return floor
}
