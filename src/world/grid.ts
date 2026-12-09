import type { Actor, Floor, Point, Room } from '../core/model.ts'
import { conditionRules } from '../content/conditions.ts'

type Grid = Pick<Floor, 'width' | 'height' | 'tiles'>

export const directions: readonly Point[] = [
  { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 1, y: -1 },
  { x: 0, y: -1 }, { x: -1, y: -1 }, { x: -1, y: 0 }, { x: -1, y: 1 },
]
export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
export const distance = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const offset = (a: Point, b: Point): Point => ({ x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) })
export const index = (f: Grid, p: Point) => p.y * f.width + p.x
export const inside = (f: Grid, p: Point) => Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < f.width && p.y < f.height
export const walkable = (f: Grid, p: Point) => inside(f, p) && f.tiles[index(f, p)] > 0
export const inRoom = (room: Room, p: Point) => p.x >= room.x && p.x < room.x + room.w && p.y >= room.y && p.y < room.y + room.h
export const occupied = (f: Floor, p: Point) => f.enemies.some(enemy => same(enemy, p))
export const closedChest = (f: Floor, p: Point) => f.chests.some(chest => same(chest, p))
export const canStep = (f: Grid, from: Point, to: Point) => distance(from, to) === 1 && walkable(f, to)
  && walkable(f, { x: from.x, y: to.y }) && walkable(f, { x: to.x, y: from.y })

interface PathStep { point: Point; previous?: PathStep }
interface Visit extends PathStep { steps: number }

function tracePath(last?: PathStep): Point[] {
  const path: Point[] = []
  for (let step = last; step?.previous; step = step.previous) path.push(step.point)
  return path.reverse()
}

function search(f: Grid, start: Point, end: Point, allowed: (p: Point) => boolean) {
  if (same(start, end) || !walkable(f, end) || !allowed(end)) return undefined
  const first = { point: start, steps: 0 }
  const visits = new Map<number, Visit>([[index(f, start), first]])
  const queue: Visit[] = [first]
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]
    for (const dir of directions) {
      const to = add(from.point, dir)
      const key = index(f, to)
      if (visits.has(key) || !canStep(f, from.point, to) || !allowed(to)) continue
      const visit = { point: to, steps: from.steps + 1, previous: from }
      visits.set(key, visit)
      queue.push(visit)
      if (same(to, end)) return { destination: visit, visits, queue }
    }
  }
  return undefined
}

export function route(f: Floor, start: Point, end: Point, allowed: (p: Point) => boolean): Point[] {
  return tracePath(search(f, start, end, allowed)?.destination)
}

interface RankedStep extends PathStep { heading: number; deviation: number; bends: number }

function better(a: RankedStep, b: RankedStep | undefined): boolean {
  return !b || a.deviation < b.deviation || (a.deviation === b.deviation && a.bends < b.bends)
}

function straightest(f: Grid, start: Point, end: Point, result: NonNullable<ReturnType<typeof search>>): Point[] {
  const { destination, visits, queue } = result
  const ranked = new Map<Visit, RankedStep[]>([[queue[0], [{ point: start, heading: -1, deviation: 0, bends: 0 }]]])
  const dx = end.x - start.x
  const dy = end.y - start.y

  // Only link consecutive BFS levels. Keep one best prefix per incoming direction,
  // since changing directions is scored against the preceding step.
  for (const visit of queue.slice(1)) {
    if (visit !== destination && visit.steps >= destination.steps) continue
    const { point } = visit
    // The divisor for perpendicular distance is the same everywhere on this route.
    const offLine = Math.abs(dx * (point.y - start.y) - dy * (point.x - start.x))
    const choices: RankedStep[] = []
    for (const [heading, dir] of directions.entries()) {
      const from = { x: point.x - dir.x, y: point.y - dir.y }
      if (!inside(f, from) || !canStep(f, from, point)) continue
      const predecessor = visits.get(index(f, from))
      if (!predecessor || predecessor.steps !== visit.steps - 1) continue
      let best: RankedStep | undefined
      for (const previous of ranked.get(predecessor) ?? []) {
        const candidate: RankedStep = {
          point, heading, previous,
          deviation: previous.deviation + offLine,
          bends: previous.bends + Number(previous.heading >= 0 && previous.heading !== heading),
        }
        if (better(candidate, best)) best = candidate
      }
      if (best) choices.push(best)
    }
    ranked.set(visit, choices)
  }

  let best: RankedStep | undefined
  for (const candidate of ranked.get(destination) ?? []) {
    if (better(candidate, best)) best = candidate
  }
  return tracePath(best)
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

export function sight(f: Floor, player: Point & Partial<Pick<Actor, 'statuses'>>): void {
  const darkness = player.statuses?.darkness
  const room = !darkness && f.rooms.find(value => inRoom(value, player))
  const reach = darkness ? conditionRules.darknessRadius : 2
  f.visible.fill(0)
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      const p = { x, y }
      if ((room && inRoom({ x: room.x - 1, y: room.y - 1, w: room.w + 2, h: room.h + 2 }, p))
        || (distance(p, player) <= reach && lineVisible(f, player, p))) {
        f.visible[index(f, p)] = 1
        f.known[index(f, p)] = 1
      }
    }
  }
}

export function shortestPath(f: Grid, player: Point, to: Point, allowed: (p: Point) => boolean = () => true): Point[] {
  const result = search(f, player, to, allowed)
  return result ? straightest(f, player, to, result) : []
}

export function safePath(f: Floor, player: Point, to: Point): Point[] {
  return shortestPath(f, player, to, p => {
    const k = index(f, p)
    return f.known[k] === 1 && (!f.visible[k] || (!occupied(f, p) && !closedChest(f, p))) &&
      !f.traps.some(t => t.shown && same(p, t))
  })
}
