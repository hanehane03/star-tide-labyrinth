import type { BossEncounter, Point, Run } from './model.ts'
import { distance } from '../world/grid.ts'

export const sealClosed = (run: Pick<Run, 'floor'>) => !!run.floor.boss && !run.floor.boss.defeated

export function inBossDanger(point: Point, attack: NonNullable<BossEncounter['attack']>) {
  switch (attack.move) {
    case 'beam': return point.y === attack.center.y
    case 'burst': return distance(point, attack.center) <= 1
    case 'cross': return point.y === attack.center.y || point.x === attack.center.x
    case 'ring': return distance(point, attack.center) === 2
  }
}
