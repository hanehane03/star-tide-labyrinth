import { enemies } from '../content/content.ts'
import { distance, index } from '../world/grid.ts'
import type { Enemy, Run } from './model.ts'

export function enemyVisible(run: Run, enemy: Enemy) {
  return run.floor.visible[index(run.floor, enemy)] === 1 &&
    (enemies[enemy.id].trait !== 'veil' || distance(run.player, enemy) <= 2 ||
      enemy.hp < enemies[enemy.id].hp || Object.values(enemy.statuses).some(turns => turns > 0))
}
