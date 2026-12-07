import { balance } from '../content/content.ts'
import type { Home, Profile } from './model.ts'

export const trainingRules = {
  hp: { name: '最大HP', base: balance.baseHP, cap: 5, step: 2, initialCost: 4, costStep: 2 },
  attack: { name: '基礎攻撃', base: balance.baseAttack, cap: 4, step: 1, initialCost: 6, costStep: 3 },
  defense: { name: '基礎防御', base: balance.baseDefense, cap: 4, step: 1, initialCost: 6, costStep: 3 },
  stars: { name: '最大星力', base: balance.initialStars, cap: 5, step: 5, initialCost: 5, costStep: 2 },
} as const

export type TrainingStat = keyof typeof trainingRules
export type TrainingRanks = Partial<Record<TrainingStat, number>>
export const trainingStats = Object.keys(trainingRules) as TrainingStat[]
export const trainingBonus = (ranks: TrainingRanks | undefined, stat: TrainingStat) =>
  (ranks?.[stat] ?? 0) * trainingRules[stat].step

export function trainingOffer(home: Home, stat: TrainingStat) {
  const def = trainingRules[stat]
  const rank = home.training?.[stat] ?? 0
  const before = def.base + trainingBonus(home.training, stat)
  const capped = rank >= def.cap
  const cost = capped ? 0 : def.initialCost + def.costStep * rank
  return { ...def, rank, before, after: before + (capped ? 0 : def.step), capped, cost }
}

export function train(profile: Profile, stat: TrainingStat) {
  if (profile.run || !Object.hasOwn(trainingRules, stat)) return false
  const { home } = profile
  const offer = trainingOffer(home, stat)
  if (offer.capped || home.shards < offer.cost) return false
  const ranks = home.training ??= {}
  ranks[stat] = offer.rank + 1
  home.shards -= offer.cost
  return true
}
