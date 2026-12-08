import type { Floor, Point } from '../core/model.ts'
import { choose, type Random } from '../core/random.ts'
import { distance, inRoom, index, same, walkable } from './grid.ts'

export const shallowWater = 2
export const shallowAt = (floor: Floor, at: Point) => walkable(floor, at) && floor.tiles[index(floor, at)] === shallowWater

export function dryShallows(floor: Floor, center: Point, radius: number) {
  let count = 0
  for (let i = 0; i < floor.tiles.length; i++) {
    if (floor.tiles[i] !== shallowWater || !floor.visible[i] ||
      distance(center, { x: i % floor.width, y: Math.floor(i / floor.width) }) > radius) continue
    floor.tiles[i] = 1
    count++
  }
  return count
}

export function floodRooms(floor: Floor, pools: number, random: Random) {
  const rooms = floor.rooms.filter(room => !inRoom(room, floor.start) && !inRoom(room, floor.exit) &&
    (!floor.gate || !inRoom(room, floor.gate)) && (!floor.shop || !inRoom(room, floor.shop.room)))
  for (let i = 0; i < pools && rooms.length; i++) {
    const room = choose(random, rooms)
    rooms.splice(rooms.indexOf(room), 1)
    const x = room.x + Math.floor(room.w / 2)
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      for (const point of [{ x, y }, { x: x - 1, y }]) {
        if (!floor.chests.some(chest => same(chest, point)) && !floor.traps.some(trap => same(trap, point))) {
          floor.tiles[index(floor, point)] = shallowWater
        }
      }
    }
  }
}
