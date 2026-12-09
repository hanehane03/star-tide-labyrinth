import type { Point, Run } from '../core/model.ts'
import { distance, index, inside, same } from '../world/grid.ts'
import { shallowWater } from '../world/flood.ts'
import { enemyVisible } from '../core/perception.ts'

export function miniMap(canvas: HTMLCanvasElement, run: Run) {
  const factor = canvas.width > 100 ? 8 : 3
  const { floor, player } = run
  canvas.width = floor.width * factor
  canvas.height = floor.height * factor
  const ctx = canvas.getContext('2d')!
  const dot = (p: Point, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(p.x * factor, p.y * factor, factor, factor)
  }
  floor.tiles.forEach((cell, k) => {
    if (floor.known[k]) dot({ x: k % floor.width, y: Math.floor(k / floor.width) },
      cell === shallowWater ? '#398d9f' : cell ? '#537285' : '#25324a')
  })
  const isVisible = (p: Point) => floor.visible[index(floor, p)] === 1
  for (const p of floor.ground) if (isVisible(p)) dot(p, '#e4bd70')
  for (const p of floor.traps) if (p.shown && floor.known[index(floor, p)]) dot(p, '#b98acd')
  for (const p of floor.enemies) if (enemyVisible(run, p)) dot(p, p.awake ? '#ec7a91' : '#e4bd70')
  if (floor.known[index(floor, floor.exit)]) dot(floor.exit, '#aff39f')
  if (floor.gate && floor.known[index(floor, floor.gate)]) dot(floor.gate, '#6cacff')
  dot(player, '#e8fcf7')
}

export function inspectable(run: Run, point: Point) {
  return inside(run.floor, point) && (run.floor.known[index(run.floor, point)] === 1 || distance(run.player, point) === 1)
}

export function standingOnLoot(run: Run) {
  return run.floor.ground.some(pile => same(pile, run.player))
}
