import type { Floor, Point, Room } from '../core/model.ts'

export const directions: readonly Point[] = [
  { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 1, y: -1 },
  { x: 0, y: -1 }, { x: -1, y: -1 }, { x: -1, y: 0 }, { x: -1, y: 1 },
]
export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
export const distance = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const offset = (a: Point, b: Point): Point => ({ x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) })
export const index = (f: Floor, p: Point) => p.y * f.width + p.x
export const inside = (f: Floor, p: Point) => Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < f.width && p.y < f.height
export const walkable = (f: Floor, p: Point) => inside(f, p) && f.tiles[index(f, p)] > 0
export const inRoom = (room: Room, p: Point) => p.x >= room.x && p.x < room.x + room.w && p.y >= room.y && p.y < room.y + room.h
export const occupied = (f: Floor, p: Point) => f.enemies.some(enemy => same(enemy, p))
export const closedChest = (f: Floor, p: Point) => f.chests.some(chest => same(chest, p))
export const canStep = (f: Floor, from: Point, to: Point) => distance(from, to) === 1 && walkable(f, to)
  && walkable(f, { x: from.x, y: to.y }) && walkable(f, { x: to.x, y: from.y })

export function route(f: Floor, start: Point, end: Point, allowed: (p: Point) => boolean): Point[] {
  if (same(start, end) || !walkable(f, end) || !allowed(end)) return []
  const parents = new Map<number, Point | null>([[index(f, start), null]])
  const queue = [start]
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]
    for (const dir of directions) {
      const to = add(from, dir)
      const key = index(f, to)
      if (parents.has(key) || !canStep(f, from, to) || !allowed(to)) continue
      parents.set(key, from)
      if (same(to, end)) {
        const path = [to]
        let previous = from
        while (!same(start, previous)) {
          path.push(previous)
          previous = parents.get(index(f, previous))!
        }
        return path.reverse()
      }
      queue.push(to)
    }
  }
  return []
}

function lineVisible(f: Floor, from: Point, to: Point) {
  const steps = distance(from, to)
  let previous = from
  for (let step = 1; step <= steps; step++) {
    const next = {
      x: Math.round(from.x + (to.x - from.x) * step / steps),
      y: Math.round(from.y + (to.y - from.y) * step / steps),
    }
    if (next.x !== previous.x && next.y !== previous.y &&
      (!walkable(f, { x: next.x, y: previous.y }) || !walkable(f, { x: previous.x, y: next.y }))) return false
    if (step < steps && !walkable(f, next)) return false
    previous = next
  }
  return true
}

export function sight(f: Floor, player: Point): void {
  const room = f.rooms.find(value => inRoom(value, player))
  f.visible.fill(0)
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      const p = { x, y }
      if ((room && inRoom({ x: room.x - 1, y: room.y - 1, w: room.w + 2, h: room.h + 2 }, p))
        || (distance(p, player) <= 2 && lineVisible(f, player, p))) {
        f.visible[index(f, p)] = 1
        f.known[index(f, p)] = 1
      }
    }
  }
}

export function safePath(f: Floor, player: Point, to: Point): Point[] {
  return route(f, player, to, p => {
    const k = index(f, p)
    return f.known[k] === 1 && (!f.visible[k] || (!occupied(f, p) && !closedChest(f, p))) &&
      !f.traps.some(t => t.shown && same(p, t))
  })
}
