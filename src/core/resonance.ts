import { resonances } from '../content/resonances.ts'
import type { Item, Player, Profile } from './model.ts'
import { isUnknown } from './relic-state.ts'

const relicSlots = ['attack', 'defense', 'ability'] as const

export function equippedResonances(inventory: Item[], gear: Player['gear'], run?: Profile['run']) {
  const equipped = new Set(relicSlots.flatMap(slot => {
    const item = inventory.find(value => value.uid === gear[slot])
    return item && !isUnknown(run, item) ? [item.id] : []
  }))
  if (equipped.size < 2) return []
  return resonances.filter(recipe => recipe.relics.every(id => equipped.has(id)))
}

export function activeResonances(profile: Profile) {
  return equippedResonances(profile.run?.player.inventory ?? profile.home.carry,
    profile.run?.player.gear ?? profile.home.gear, profile.run)
}

export function recordResonances(profile: Profile) {
  const found = new Set(profile.home.resonances ?? [])
  const first = activeResonances(profile).filter(recipe => !found.has(recipe.id))
  if (first.length) profile.home.resonances = [...found, ...first.map(recipe => recipe.id)]
  return first
}
