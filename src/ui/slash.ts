import type Phaser from 'phaser'
import type { Point } from '../core/model.ts'

export const swingDuration = 120

export function drawSlash(g: Phaser.GameObjects.Graphics, at: Point, heading: Point, age: number,
  color: number, reduced: boolean, critical = false) {
  if (age < 30 || age >= 105) return
  const progress = reduced ? 0.45 : (age - 30) / 75
  const alpha = reduced ? 0.85 : 1 - progress
  const point = (along: number, side: number) => ({
    x: at.x + along * heading.x - side * heading.y,
    y: at.y + along * heading.y + side * heading.x,
  })
  const origin = point(10, -7 + 7 * progress)
  const crest = point(25 + 5 * progress, -2 + 7 * progress)
  const tip = point(24, 10 + 3 * progress)
  g.lineStyle(critical ? 4 : 3, color, alpha).beginPath()
    .moveTo(origin.x, origin.y).lineTo(crest.x, crest.y).lineTo(tip.x, tip.y).strokePath()
    .lineStyle(1, 0xfff4e5, alpha * 0.95).lineBetween(crest.x, crest.y, tip.x, tip.y)
}
