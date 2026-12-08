import { corridor, finalFloor, forgeRules, items } from '../content/content.ts'
import type { SpecialFloorId } from '../content/special-floors.ts'
import { lootWeight, type FloorBalance } from '../content/dungeon-balance.ts'
import type { Floor, Point, Profile, Room, Run } from '../core/model.ts'
import { choose, roll, weighted } from '../core/random.ts'
import { markFoundRelic } from '../core/relic-state.ts'
import { enemyPool, item, spawnEnemy, vacant } from './generate.ts'
import { add, directions, distance, inRoom, index, same, walkable } from './grid.ts'

type Generation = Pick<Run, 'rng' | 'serial' | 'depth' | 'dungeon' | 'identification'>
export type FloorPreview = { special?: SpecialFloorId; secret?: boolean }
const introductory: readonly SpecialFloorId[] = ['treasure', 'lair', 'spring', 'rest', 'forge', 'phantom']
const cardinal = directions.filter(dir => dir.x === 0 || dir.y === 0)
const points = (room: Room): Point[] => Array.from({ length: room.w * room.h }, (_, i) =>
  ({ x: room.x + i % room.w, y: room.y + Math.floor(i / room.w) }))

function setSpecial(run: Generation, floor: Floor, id: SpecialFloorId, random: { rng: number }, tuning: FloorBalance) {
  const places = floor.rooms.flatMap(points).filter(point => vacant(floor, point) && !same(floor.start, point) &&
    !floor.ground.some(pile => same(pile, point)) && !floor.traps.some(trap => same(trap, point)) &&
    (!floor.shop || !inRoom(floor.shop.room, point)))
  const treasure = (at: Point, id: string) => floor.chests.push({ ...at, item: markFoundRelic(run, item(++run.serial, id)) })
  if (id === 'treasure') {
    const rare = Object.values(items).filter(def => def.kind === 'relic' && def.weight && def.rarity >= 2 && def.min <= run.depth &&
      (!def.onlyIn || def.onlyIn === run.dungeon.id))
      .map(def => ({ id: def.id, weight: lootWeight({ ...def, weight: 1 }, tuning.loot) })).filter(def => def.weight > 0)
    for (const at of places.slice().sort((a, b) => distance(floor.start, b) - distance(floor.start, a)).slice(0, 2)) {
      if (rare.length) treasure(at, weighted(random, rare).id)
    }
  } else if (id === 'lair') {
    const room = floor.rooms.filter(room => !inRoom(room, floor.start) && !inRoom(room, floor.exit))
      .map(room => places.filter(at => inRoom(room, at))).sort((a, b) => b.length - a.length)[0]
    if (!room?.length) return
    const foes = enemyPool(run, tuning.enemies.weights)
    const extra = foes.length ? tuning.special.lairExtra : 0
    for (const at of room.slice(0, extra)) floor.enemies.push(spawnEnemy(run, at, weighted(run, foes).id))
    if (room[extra]) treasure(room[extra], 'crown')
  } else if (id === 'forge' || id === 'phantom') {
    const at = places.filter(at => distance(at, floor.start) >= 4)
    if (!at.length) return
    treasure(choose(random, at), id === 'forge' ? forgeRules.crucible : 'astrolabe')
  } else if (id === 'veil' || id === 'erosion' || id === 'tidepool') {
    const supply = id === 'veil' ? 'appraisal' : id === 'erosion' ? 'purification' : 'flare-salt'
    const at = places.slice().sort((a, b) => distance(a, floor.start) - distance(b, floor.start))[0]
    if (at) floor.ground.push({ ...at, item: item(++run.serial, supply) })
  } else if (id === 'mimics') {
    const candidates = places.filter(at => distance(at, floor.start) >= 4)
    for (let i = 0; candidates.length && i < tuning.special.mimics; i++) {
      const at = candidates.splice(roll(random, candidates.length), 1)[0]
      floor.enemies.push(spawnEnemy(run, at, 'mimic'))
    }
  } else if (id === 'armory') {
    const reserve = places.slice().sort((a, b) => distance(a, floor.start) - distance(b, floor.start))
    for (const shot of ['bolt', 'frost', 'fog']) {
      const at = reserve.shift()
      if (at) floor.ground.push({ ...at, item: item(++run.serial, shot) })
    }
  }
  floor.special = { id }
}

function section(floor: Floor, entrance: Point, direction: Point): Room | undefined {
  const next = add(entrance, direction)
  const room = {
    x: next.x - (direction.x < 0 ? 1 : 0), y: next.y - (direction.y < 0 ? 1 : 0), w: 2, h: 2,
  }
  if (room.x < 1 || room.y < 1 || room.x + room.w >= floor.width || room.y + room.h >= floor.height) return
  if (points(room).some(point => walkable(floor, point) ||
    cardinal.some(dir => walkable(floor, add(point, dir))))) return
  return room
}

function placeSecret(run: Generation, floor: Floor, random: { rng: number }, chance: number): boolean {
  if (floor.secret) return false
  const options = floor.tiles.flatMap((tile, i) => {
    if (!tile) return []
    const entry = { x: i % floor.width, y: Math.floor(i / floor.width) }
    if (floor.shop && inRoom(floor.shop.room, entry)) return []
    return cardinal.flatMap(dir => {
      const entrance = add(entry, dir)
      if (walkable(floor, entrance) || entrance.x < 1 || entrance.y < 1 ||
        entrance.x >= floor.width - 1 || entrance.y >= floor.height - 1) return []
      const room = section(floor, entrance, dir)
      return room ? [{ entrance, room }] : []
    })
  })
  if (!options.length) return false
  floor.secret = choose(random, options)
  const { room, entrance } = floor.secret
  const reward = points(room).sort((a, b) => distance(b, entrance) - distance(a, entrance))[0]
  const relic = roll(random, 100) < chance ? 'astrolabe' : run.depth >= 4 ? 'watch' : 'crown'
  floor.chests.push({ ...reward, item: markFoundRelic(run, item(++run.serial, relic)) })
  return true
}

export function placeSpecial(run: Generation, floor: Floor, tuning: FloorBalance, preview: FloorPreview = {}) {
  const random = { rng: (run.rng ^ 0x63d17cf2) >>> 0 }
  const { special } = tuning
  const table = (run.dungeon.specialFloors ?? (run.dungeon.id === corridor.id ? introductory : []))
    .map(id => ({ id, weight: special.weights[id] ?? 1 })).filter(entry => entry.weight > 0)
  const eligible = run.depth >= special.minDepth && !finalFloor(run.dungeon, run.depth)
  const id = preview.special ?? (eligible && table.length && roll(random, 100) < special.chance
    ? weighted(random, table).id : undefined)
  if (id) setSpecial(run, floor, id, random, tuning)
  if (preview.secret || (eligible && roll(random, 100) < special.secretChance)) placeSecret(run, floor, random, special.secretRelicChance)
}

export function openSecret(floor: Floor, player: Point, radius: number): boolean {
  const secret = floor.secret
  if (!secret || secret.opened || distance(secret.entrance, player) > radius) return false
  secret.opened = true
  for (const tile of [secret.entrance, ...points(secret.room)]) floor.tiles[index(floor, tile)] = 1
  return true
}

export function exploration(profile: Profile) {
  return profile.home.exploration ??= { floors: [], secretRooms: 0 }
}

export function recordSpecialFloor(profile: Profile) {
  const special = profile.run?.floor.special
  if (special && !exploration(profile).floors.includes(special.id)) exploration(profile).floors.push(special.id)
}
