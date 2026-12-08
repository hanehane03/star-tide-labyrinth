import type { Point } from '../core/model.ts'
import { directions, same } from '../world/grid.ts'

export function strikeDirection(from: Point, to: Point): Point {
  const x = to.x - from.x
  const y = to.y - from.y
  const length = Math.hypot(x, y) || 1
  return { x: x / length, y: y / length }
}

export function strikeFacing(from: Point, to: Point): number {
  const direction = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) }
  return directions.findIndex(heading => same(heading, direction))
}

export const mioAttackDuration = 150

export function attackFrame(facing: number, age: number, reduced = false) {
  const row = reduced ? 1 : age < 38 ? 0 : age < 94 ? 1 : 2
  return row * directions.length + facing
}
