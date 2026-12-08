import type { Dungeon, EnemyDef, ItemDef, TrapDef } from './content.ts'
import type { SpecialFloorId } from './special-floors.ts'

type ById<T> = Readonly<Partial<Record<string, T>>>
type DropRates = { normal: number; scavenging: number }
export type FloorBalance = {
  loot: {
    draws: number; bonusDraws: number; guaranteedRelics: number; supportDraws: number
    smallRoomArea: number; smallRoomLimit: number; roomLimit: number
    entranceRelic: boolean; bareEntrance: readonly string[]; fixedSupplies: readonly string[]
    kindWeights: Readonly<Record<ItemDef['kind'], number>>
    rarityWeights: Readonly<Partial<Record<number, number>>>; itemWeights: ById<number>
  }
  enemies: { initial: number; depthStep: number; respawnEvery: number; respawnDistance: number; xpById: ById<number> }
  drops: DropRates & { normalByEnemy: ById<number>; scavengingByEnemy: ById<number> }
  traps: { initial: number; depthStep: number; activationById: ById<number> }
  special: {
    minDepth: number; chance: number; secretChance: number; weights: Readonly<Partial<Record<SpecialFloorId, number>>>
    lairExtra: number; starRecovery: number; restRecovery: number; secretRelicChance: number
  }
  progression: { xpBase: number; xpGrowth: number; levelCap: number; hpGrowth: number }
  recovery: { hpEvery: number; hpBase: number; hpLevelStep: number; menderBonus: number }
  hunger: { every: number; cost: number; rationIntervalMultiplier: number; emptyDamage: number; enemyDrain: number }
  gold: {
    floorPiles: number; floorBase: number; perDepth: number; floorRandom: number
    enemyChance: number; enemyBase: number; enemyRandom: number; theftLimit: number
  }
  shards: { clear: number; first: number }
}

export const defaultFloorBalance: FloorBalance = {
  loot: {
    draws: 6, bonusDraws: 0, guaranteedRelics: 1, supportDraws: 1,
    smallRoomArea: 16, smallRoomLimit: 2, roomLimit: 3, entranceRelic: true,
    bareEntrance: ['flint', 'salve', 'fruit'], fixedSupplies: [],
    kindWeights: { relic: 1, supply: 1, bag: 1 }, rarityWeights: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }, itemWeights: {},
  },
  enemies: { initial: 5, depthStep: 2, respawnEvery: 45, respawnDistance: 5, xpById: {} },
  drops: { normal: 26, scavenging: 52, normalByEnemy: {}, scavengingByEnemy: {} },
  traps: { initial: 3, depthStep: 3, activationById: {} },
  special: { minDepth: 3, chance: 12, secretChance: 9, weights: {},
    lairExtra: 4, starRecovery: 32, restRecovery: 20, secretRelicChance: 12 },
  progression: { xpBase: 9, xpGrowth: 6, levelCap: 99, hpGrowth: 5 },
  recovery: { hpEvery: 6, hpBase: 1, hpLevelStep: 4, menderBonus: 2 },
  hunger: { every: 10, cost: 1, rationIntervalMultiplier: 2, emptyDamage: 1, enemyDrain: 9 },
  gold: { floorPiles: 3, floorBase: 3, perDepth: 1, floorRandom: 9,
    enemyChance: 34, enemyBase: 2, enemyRandom: 5, theftLimit: 12 },
  shards: { clear: 3, first: 4 },
}

export type FloorBalanceOverrides = Omit<{ [Group in keyof FloorBalance]?: Partial<FloorBalance[Group]> }, 'loot'> & {
  loot?: Partial<Omit<FloorBalance['loot'], 'kindWeights'>> & { kindWeights?: Partial<FloorBalance['loot']['kindWeights']> }
}
export type DungeonBalance = {
  all?: FloorBalanceOverrides
  floors?: readonly { from: number; through: number; values: FloorBalanceOverrides }[]
}

export const dungeonBalances: Readonly<Partial<Record<string, DungeonBalance>>> = {
  'blue-ruins': { all: { enemies: { initial: 7 }, shards: { clear: 9, first: 6 } } },
  'moon-maze': { all: { loot: { fixedSupplies: ['fruit', 'salve'] }, shards: { clear: 12, first: 8 } } },
  'astral-sanctum': { all: { shards: { clear: 2, first: 3 } } },
}

function merge(base: FloorBalance, values?: FloorBalanceOverrides): FloorBalance {
  if (!values) return base
  return {
    loot: values.loot ? { ...base.loot, ...values.loot,
      kindWeights: { ...base.loot.kindWeights, ...values.loot.kindWeights },
      rarityWeights: { ...base.loot.rarityWeights, ...values.loot.rarityWeights },
      itemWeights: { ...base.loot.itemWeights, ...values.loot.itemWeights } } : base.loot,
    enemies: values.enemies ? { ...base.enemies, ...values.enemies,
      xpById: { ...base.enemies.xpById, ...values.enemies.xpById } } : base.enemies,
    drops: values.drops ? { ...base.drops, ...values.drops,
      normalByEnemy: { ...base.drops.normalByEnemy, ...values.drops.normalByEnemy },
      scavengingByEnemy: { ...base.drops.scavengingByEnemy, ...values.drops.scavengingByEnemy } } : base.drops,
    traps: values.traps ? { ...base.traps, ...values.traps,
      activationById: { ...base.traps.activationById, ...values.traps.activationById } } : base.traps,
    special: values.special ? { ...base.special, ...values.special,
      weights: { ...base.special.weights, ...values.special.weights } } : base.special,
    progression: values.progression ? { ...base.progression, ...values.progression } : base.progression,
    recovery: values.recovery ? { ...base.recovery, ...values.recovery } : base.recovery,
    hunger: values.hunger ? { ...base.hunger, ...values.hunger } : base.hunger,
    gold: values.gold ? { ...base.gold, ...values.gold } : base.gold,
    shards: values.shards ? { ...base.shards, ...values.shards } : base.shards,
  }
}

export function resolveFloorBalance(dungeon: Pick<Dungeon, 'id' | 'reward'>, depth: number,
  profiles = dungeonBalances): FloorBalance {
  const profile = profiles[dungeon.id]
  const defaults = dungeon.reward ? merge(defaultFloorBalance, { shards: dungeon.reward }) : defaultFloorBalance
  let balance = merge(defaults, profile?.all)
  for (const rule of profile?.floors ?? []) {
    if (depth >= rule.from && depth <= rule.through) balance = merge(balance, rule.values)
  }
  return balance
}

export function floorCount(base: number, step: number, depth: number) {
  return base + (step > 0 ? Math.floor(depth / step) : 0)
}

export function lootWeight(def: ItemDef, loot: FloorBalance['loot']) {
  const intrinsic = loot.itemWeights[def.id] ?? def.weight
  const rarity = def.kind === 'relic' ? (loot.rarityWeights[def.rarity] ?? 1) : 1
  return intrinsic * loot.kindWeights[def.kind] * rarity
}

export const experienceRequired = (level: number, progression: FloorBalance['progression']) =>
  progression.xpBase + (level - 1) * progression.xpGrowth

export const enemyExperience = (def: EnemyDef, balance: FloorBalance) => balance.enemies.xpById[def.id] ?? def.xp

export function enemyDropChance(def: EnemyDef, balance: FloorBalance, scavenging: boolean) {
  const { drops } = balance
  return scavenging ? drops.scavengingByEnemy[def.id] ?? drops.scavenging : drops.normalByEnemy[def.id] ?? drops.normal
}

export const trapActivationChance = (def: TrapDef, balance: FloorBalance) =>
  balance.traps.activationById[def.id] ?? def.chance
