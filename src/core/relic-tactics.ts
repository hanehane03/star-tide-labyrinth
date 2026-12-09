import { enemies, items } from '../content/content.ts'
import { bosses } from '../content/bosses.ts'
import type { TacticAction, TacticCondition } from '../content/relic-tactics.ts'
import type { Enemy, Run } from './model.ts'
import { canStep, distance, inRoom } from '../world/grid.ts'
import { shallowAt } from '../world/flood.ts'
import { wornBag } from './profile.ts'

function equippedTactics(run: Run) {
  const gear = Object.values(run.player.gear)
  return run.player.inventory.flatMap(value => {
    const def = items[value.id]
    return gear.includes(value.uid) && def.kind === 'relic' && def.tactic ? [def.tactic] : []
  })
}

function fits(run: Run, enemy: Enemy, condition: TacticCondition) {
  const { floor, player: mio } = run
  const def = enemies[enemy.id]
  switch (condition) {
    case 'water': return shallowAt(floor, mio) || shallowAt(floor, enemy)
    case 'distant': return distance(mio, enemy) >= 3
    case 'wounded': return enemy.hp * 2 <= def.hp
    case 'armored': return def.trait === 'guard' || def.trait === 'mirror-shell'
    case 'crowded': return floor.enemies.filter(foe => foe.awake && foe.hp > 0 && canStep(floor, mio, foe)).length >= 2
    case 'undead': return def.trait === 'undead'
    case 'boss': return Object.hasOwn(bosses, enemy.id)
    case 'slow': return !!enemy.statuses.slow
    case 'fresh': return enemy.hp === def.hp
    case 'support': return def.trait === 'support' || def.trait === 'reef'
    case 'poisoned': return !!enemy.statuses.poison
    case 'bewildered': return !!(enemy.statuses.sleep || enemy.statuses.confuse)
    case 'afflicted': return !!(mio.statuses.poison || mio.statuses.confuse || mio.statuses.slow)
    case 'low-stars': return mio.stars <= 15
    case 'thief': return def.trait === 'steal' || def.trait === 'steal-item'
    case 'low-hp': return 3 * mio.hp <= mio.maxHp
    case 'passage': return !floor.rooms.some(room => inRoom(room, mio))
    case 'regen': return !!mio.statuses.regen
    case 'swift': return !!mio.statuses.haste
    case 'quick-foe': return def.trait === 'fast' || !!enemy.statuses.haste
  }
}

export function tacticBonus(run: Run, enemy: Enemy, action: TacticAction) {
  let highest = 0
  for (const tactic of equippedTactics(run)) {
    if (tactic.kind === action && tactic.amount > highest && fits(run, enemy, tactic.when)) highest = tactic.amount
  }
  return highest
}

export function returnSlots(run: Run) {
  const limit = run.floor.returnLimit
  if (limit === undefined) return
  return limit + Number(!!wornBag(run.player.inventory, run.player.gear)?.extraReturn ||
    equippedTactics(run).some(tactic => tactic.kind === 'slots'))
}
