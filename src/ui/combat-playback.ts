import type { CombatEvent } from '../core/combat.ts'
import type { TrapEvent } from '../core/model.ts'

export const impactTime = 55
export const captionTime = 185
const beatLength = impactTime + captionTime

export interface CombatPlayback {
  start: number
  end: number
  speed: number
  beats: { event: CombatEvent; delay: number }[]
  traps: TrapEvent[]
}

export function combatPlayback(events: CombatEvent[], traps: TrapEvent[], start: number, speed = 1): CombatPlayback {
  const spacing = Math.min(88, 200 / Math.max(1, events.length - 1))
  const beats = events.map((event, i) => ({ event, delay: Math.round(i * spacing) / speed }))
  return { start, end: start + (beats.at(-1)?.delay ?? 0) + beatLength / speed, speed, beats, traps }
}
