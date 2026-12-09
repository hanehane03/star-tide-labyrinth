import type { BossEncounter, Point, Run } from './model.ts'
import { distance } from '../world/grid.ts'

export const sealClosed = (run: Pick<Run, 'floor'>) => !!run.floor.boss && !run.floor.boss.defeated

export function inBossDanger(point: Point, attack: NonNullable<BossEncounter['attack']>) {
  switch (attack.move) {
    case 'beam': return point.y === attack.center.y
    case 'burst': return distance(point, attack.center) <= 1
    case 'cross': return point.y === attack.center.y || point.x === attack.center.x
    case 'ring': return distance(point, attack.center) === 2
    case 'undertow': return point.x === attack.center.x
    case 'swell': {
      const range = distance(point, attack.center)
      return range >= 2 && range <= 3
    }
    case 'candle-cross': return Math.abs(point.x - attack.center.x) === Math.abs(point.y - attack.center.y)
    case 'last-prayer': return Math.abs(point.x - attack.center.x) + Math.abs(point.y - attack.center.y) <= 2
    case 'meridian': return Math.abs(point.x - attack.center.x) <= 1
    case 'gear-sweep': return distance(point, attack.center) === 1 || distance(point, attack.center) === 3
    case 'void-slash': return point.x - point.y === attack.center.x - attack.center.y
    case 'star-rend': return distance(point, attack.center) <= 2 && (point.x + point.y) % 2 === (attack.center.x + attack.center.y) % 2
  }
}
