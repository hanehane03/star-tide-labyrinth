import { balance, enemies, enemyList, items, trapList } from '../content/content.ts'
import type { Enemy, Floor, Item, Point, Room, Run } from '../core/model.ts'
import { choose, roll, weighted } from '../core/random.ts'
import { markFoundRelic } from '../core/relic-state.ts'
import { placeDungeonShop } from '../core/dungeon-shop.ts'
import { placeSpecial, type FloorPreview } from './special.ts'
import { dungeonLayout } from '../content/dungeon-layouts.ts'
import { closedChest, distance, inRoom, index, occupied, same, walkable } from './grid.ts'

export function item(uid: number, id: string, upgrade = 0): Item {
  const def = items[id]
  if (!def) throw new Error('不明な道具 ' + id)
  return { uid, id, upgrade, charges: def.kind === 'supply' ? def.charges ?? 1 : 1 }
}

const center = (r: Room): Point => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) })

export function spawnEnemy(run: Pick<Run, 'depth' | 'serial' | 'rng'>, point: Point, id?: string): Enemy {
  const def = id ? enemies[id] : weighted(run, enemyList.filter(entry => entry.min <= run.depth))
  return { ...point, id: def.id, uid: ++run.serial, hp: def.hp, statuses: {}, awake: def.trait !== 'mimic', stolen: 0 }
}

export function vacant(floor: Floor, point: Point): boolean {
  return walkable(floor, point) && !occupied(floor, point) && !closedChest(floor, point) &&
    !same(floor.exit, point) && (!floor.gate || !same(floor.gate, point))
}

export function generateFloor(run: Pick<Run, 'depth' | 'serial' | 'rng' | 'dungeon' | 'identification'>, preview?: FloorPreview): Floor {
  const layout = dungeonLayout(run.dungeon.id)
  const { width, height, columns, rows, dx, dy } = layout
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
  if (run.depth % 10 === 0 && run.depth < run.dungeon.floors) {
    floor.gate = center(farRooms.find(room => !same(center(room), floor.exit))!)
    floor.returnLimit = balance.returnMin + roll(run, balance.returnMax - balance.returnMin + 1)
  }

  const used = [floor.start, floor.exit, ...(floor.gate ? [floor.gate] : [])]
  const next = (allowStartRoom = false) => {
    const candidates = rooms.flatMap(room => {
      if (room === startRoom && !allowStartRoom) return []
      return Array.from({ length: room.w * room.h }, (_, i) => ({
        x: room.x + i % room.w, y: room.y + Math.floor(i / room.w),
      }))
    }).filter(p => !used.some(u => same(u, p)))
    const point = choose(run, candidates)
    used.push(point)
    return point
  }
  const available = Object.values(items).filter(def => def.min <= run.depth && def.weight > 0)
  const loot = available.filter(def => def.id !== 'aurora')
  const commonRelics = loot.filter(def => def.kind === 'relic')
  const treasure = available.filter(def => def.kind === 'relic')
  const drop = (id: string) => markFoundRelic(run, item(++run.serial, id, items[id].kind === 'relic' ? roll(run, 3) : 0))
  for (let i = 0; i < 5 + Math.floor(run.depth / 2) + layout.extraEnemies; i++) floor.enemies.push(spawnEnemy(run, next()))
  for (let i = 0; i < 8; i++) floor.ground.push({ ...next(), item: drop(weighted(run, loot).id) })
  floor.ground.push({ ...next(), item: drop(weighted(run, commonRelics).id) })
  if (run.depth === 1) {
    const beside = { x: floor.start.x + 1, y: floor.start.y }
    if (inRoom(startRoom, beside)) floor.ground.push({ ...beside, item: drop(run.dungeon.carry ? weighted(run, commonRelics).id : 'flint') })
    if (!run.dungeon.carry) {
      floor.ground.push({ x: floor.start.x - 1, y: floor.start.y, item: drop('salve') })
      floor.ground.push({ x: floor.start.x, y: floor.start.y - 1, item: drop('fruit') })
    }
  }
  for (let i = 0; i < layout.extraSupplies; i++) floor.ground.push({ ...next(), item: drop(i % 2 ? 'salve' : 'fruit') })
  for (let i = 0; i < 3; i++) floor.ground.push({ ...next(), gold: 3 + run.depth + roll(run, 9) })
  for (let i = 0; i < 3 + Math.floor(run.depth / 3); i++) {
    floor.traps.push({ ...next(), id: weighted(run, trapList.filter(def => def.min <= run.depth)).id, shown: false })
  }
  if (run.depth === 10 || roll(run, 3) === 0) {
    floor.chests.push({ ...next(), item: drop(weighted(run, treasure).id) })
  }
  placeDungeonShop(run, floor)
  placeSpecial(run, floor, preview)
  return floor
}
