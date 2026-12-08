import type { Actor, Enemy, Point } from './model.ts'

export type Fighter = { at: Point } & ({ kind: 'mio' } | { kind: 'enemy'; uid: number; id: string })

export interface CombatEvent {
  attacker?: Fighter
  target: Fighter
  damage: number
  melee?: boolean
  critical?: boolean
  defeated?: boolean
  trap?: true
}

export function fighter(actor: Actor | Enemy): Fighter {
  const at = { x: actor.x, y: actor.y }
  return 'uid' in actor ? { at, kind: 'enemy', uid: actor.uid, id: actor.id } : { at, kind: 'mio' }
}
