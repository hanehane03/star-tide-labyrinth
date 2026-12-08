import type { BossEncounter, Point, Run } from './model.ts'
import { distance } from '../world/grid.ts'

export const sealClosed = (run: Pick<Run, 'floor'>) => !!run.floor.boss && !run.floor.boss.defeated

export function inBossDanger(point: Point, attack: NonNullable<BossEncounter['attack']>) {
  return attack.move === 'beam' ? point.y === attack.center.y : distance(point, attack.center) <= 1
}
