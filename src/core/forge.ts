import { forgeRecipes, forgeRules, items, relicRules, type Ability } from '../content/content.ts'
import type { ForgeRequest, Item, Profile } from './model.ts'
import { removeGear } from './profile.ts'
import { bound, isUnknown, knownErosion } from './relic-state.ts'
import { recordResonances } from './resonance.ts'
import { catalogueFusion, catalogueItem } from './codex.ts'

interface ForgePlan {
  base: Item
  result: Item
  material?: Item
  tool?: Item
  shards: number
  blocked?: string
}

export function abilities(item: Item): Ability[] {
  const def = items[item.id]
  return def.kind === 'relic' ? [def.passive, ...(item.inherited ?? [])] : []
}

export function sockets(item: Item): number {
  const def = items[item.id]
  return def.kind === 'relic' ? def.sockets + (item.socketBonus ?? 0) : 0
}

export function fusionOptions(base: Item, material: Item) {
  const recipe = forgeRecipes.find(({ pair: [first, second] }) =>
    (base.id === first && material.id === second) || (base.id === second && material.id === first))
  const outputId = recipe?.result ?? base.id
  const output = items[outputId]
  if (output.kind !== 'relic') throw new Error('合成先に遺物の定義がありません。')
  const kept = abilities(base).filter(ability => ability !== output.passive)
  const choices = abilities(material).filter(ability => ability !== output.passive && !kept.includes(ability))
  return { outputId, kept, choices, available: sockets({ ...base, id: outputId }) - kept.length }
}

export function previewForge(profile: Profile, request: ForgeRequest): ForgePlan | { error: string } {
  const player = profile.run?.player
  const inventory = player?.inventory ?? profile.home.carry
  const base = inventory.find(value => value.uid === request.base)
  if (!base || items[base.id].kind !== 'relic') return { error: '手荷物から遺物を選んでください。' }
  if (isUnknown(profile.run, base)) return { error: '識別してから加工してください。' }
  const result = { ...base }
  const plan: ForgePlan = { base, result, shards: 0 }

  if (request.type === 'cleanse') {
    if (player) return { error: '星片での侵蝕解除は星の工房で行います。' }
    if (!knownErosion(base)) return { error: '侵蝕が判明した遺物を選んでください。' }
    delete result.eroded
    plan.shards = relicRules.workshopCleanse
  } else if (request.type === 'enhance') {
    if (player) return { error: '星片での強化は星の工房で行います。' }
    if (base.upgrade >= forgeRules.maxUpgrade) return { error: '強化上限に達しています。' }
    result.upgrade++
    plan.shards = forgeRules.upgradeBase + Math.floor(Math.max(0, base.upgrade) / forgeRules.upgradeStep)
  } else if (request.type === 'expand') {
    plan.tool = inventory.find(value => value.uid === request.tool && value.id === forgeRules.socketStone)
    if (!plan.tool) return { error: '手荷物に開枠の星晶が必要です。' }
    if ((base.socketBonus ?? 0) >= forgeRules.maxExpansion) return { error: '拡張上限に達しています。' }
    result.socketBonus = (base.socketBonus ?? 0) + 1
  } else {
    const material = inventory.find(value => value.uid === request.material)
    if (!material || material === base || items[material.id].kind !== 'relic') return { error: '別の遺物を素材に選んでください。' }
    if (isUnknown(profile.run, material)) return { error: '識別済みの素材を選んでください。' }
    const gear = player?.gear ?? profile.home.gear
    if (bound(gear, material)) return { error: '侵蝕中の装備は素材にできません。' }
    if (material.locked) return { error: '保護中の遺物は素材にできません。' }
    plan.material = material
    const { outputId, kept, choices, available } = fusionOptions(base, material)
    if (outputId !== base.id && bound(gear, base)) return { error: '侵蝕中の装備は特殊合成で作り替えられません。' }
    if (base.locked && outputId !== base.id) return { error: '特殊合成で姿が変わる遺物の保護を解除してください。' }
    if (new Set(request.inherit).size !== request.inherit.length || request.inherit.some(ability => !choices.includes(ability))) {
      return { error: '素材から継承できる能力を選んでください。' }
    }
    if (request.inherit.length > available) return { error: '空いている継承枠に収まるよう選んでください。' }
    result.id = outputId
    result.upgrade = Math.min(forgeRules.maxUpgrade, Math.max(forgeRules.minUpgrade, base.upgrade + material.upgrade))
    const inherited = [...kept, ...choices.filter(ability => request.inherit.includes(ability))]
    if (inherited.length) result.inherited = inherited
    else delete result.inherited
    if (player) {
      plan.tool = inventory.find(value => value.uid === request.tool && value.id === forgeRules.crucible)
      if (!plan.tool) return { error: '手荷物に星継ぎの星器が必要です。' }
    } else {
      plan.shards = outputId !== base.id ? forgeRules.specialCost : forgeRules.normalCost
    }
    if (outputId === base.id && result.upgrade === base.upgrade && !request.inherit.length) {
      plan.blocked = 'この組み合わせでは遺物の性能が変わりません。'
    }
  }

  if (plan.shards > profile.home.shards) plan.blocked = '星片が足りません。'
  return plan
}

export function applyForge(profile: Profile, request: ForgeRequest): boolean {
  const plan = previewForge(profile, request)
  if ('error' in plan || plan.blocked) return false
  const owner = profile.run?.player ?? profile.home
  const inventory = profile.run?.player.inventory ?? profile.home.carry
  const consumed = new Set([plan.material?.uid, plan.tool?.uid])
  const next = inventory.filter(value => !consumed.has(value.uid)).map(value => value === plan.base ? plan.result : value)
  if (plan.result.id !== plan.base.id) {
    catalogueItem(profile.home, plan.base, profile.run)
    catalogueFusion(profile.home, plan.result.id)
  }
  if (plan.material) catalogueItem(profile.home, plan.material, profile.run)
  if (plan.material) removeGear(owner, plan.material.uid)
  if (profile.run) profile.run.player.inventory = next
  else profile.home.carry = next
  catalogueItem(profile.home, plan.result, profile.run)
  if (plan.tool) catalogueItem(profile.home, plan.tool, profile.run, 'used')
  profile.home.shards -= plan.shards
  recordResonances(profile)
  return true
}
