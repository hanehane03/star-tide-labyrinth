import { conditionRules } from '../content/conditions.ts'
import { distance } from '../world/grid.ts'
import type { Actor, Enemy, Point, Run } from './model.ts'

export function inactiveTurns(actor: Actor) {
  return Math.max(actor.statuses.sleep ?? 0, actor.statuses.paralysis ?? 0)
}

export function weakened(power: number, actor: Actor) {
  return actor.statuses.weakness ? Math.floor(power * conditionRules.weaknessPercent / 100) : power
}

export function fearSource(run: Run, actor: Actor) {
  if (!actor.statuses.fear) return undefined
  if (actor !== run.player) return run.player
  const visible = (enemy: Enemy) => enemy.awake && enemy.hp > 0
  if (typeof actor.fearOf === 'number') return run.floor.enemies.find(enemy => enemy.uid === actor.fearOf && visible(enemy))
  return run.floor.enemies.filter(visible).sort((a, b) => distance(actor, a) - distance(actor, b))[0]
}

export function canApproach(run: Run, actor: Actor, point: Point) {
  const source = fearSource(run, actor)
  return !source || distance(point, source) >= distance(actor, source)
}

export function clearParalysis(actor: Actor) {
  if (!actor.statuses.paralysis) return false
  delete actor.statuses.paralysis
  return true
}
