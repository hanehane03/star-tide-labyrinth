import { corridor } from '../content/content.ts'
import type { Profile } from './model.ts'
import { hasDungeonClear } from './profile.ts'

export const costumes = {
  voyage: { name: '旅立ちの装い', description: '星潮航路から着ている、紺と琥珀の装い。' },
  moon: { name: '月灯りの装い', description: '月白の布と翡翠の飾り。星灯の回廊を踏破すると仕立てられる。' },
} as const
export type Costume = keyof typeof costumes
export const defaultCostume: Costume = 'voyage'

export function canWear(profile: Profile, id: Costume) {
  return id === 'voyage' || hasDungeonClear(profile.home, corridor.id) ||
    ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && profile.debug?.unlocked.includes('wardrobe:moon') === true)
}

export function wear(profile: Profile, id: Costume) {
  if (profile.run || !Object.hasOwn(costumes, id) || !canWear(profile, id)) return false
  if (id === defaultCostume) delete profile.home.costume
  else profile.home.costume = id
  return true
}
