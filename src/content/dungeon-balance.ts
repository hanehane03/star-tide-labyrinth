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
  enemies: { initial: number; depthStep: number; respawnEvery: number; respawnDistance: number; xpById: ById<number>; weights: ById<number> }
  drops: DropRates & { normalByEnemy: ById<number>; scavengingByEnemy: ById<number> }
  traps: { initial: number; depthStep: number; activationById: ById<number>; weights: ById<number> }
  special: {
    minDepth: number; chance: number; secretChance: number; weights: Readonly<Partial<Record<SpecialFloorId, number>>>
    lairExtra: number; starRecovery: number; restRecovery: number; secretRelicChance: number
    tidePools: number; tideCost: number; mimics: number
  }
  progression: { xpBase: number; xpGrowth: number; levelCap: number; hpGrowth: number }
  recovery: { hpEvery: number; hpBase: number; hpLevelStep: number; menderBonus: number }
  hunger: { every: number; cost: number; rationIntervalMultiplier: number; emptyDamage: number; enemyDrain: number }
  gold: {
    floorPiles: number; floorBase: number; perDepth: number; depthCap: number; floorRandom: number
    enemyChance: number; enemyBase: number; enemyRandom: number; theftLimit: number
  }
  shards: { clear: number; first: number }
  terrain: { pools: number; waterCost: number }
}

export const defaultFloorBalance: FloorBalance = {
  loot: {
    draws: 6, bonusDraws: 0, guaranteedRelics: 1, supportDraws: 1,
    smallRoomArea: 16, smallRoomLimit: 2, roomLimit: 3, entranceRelic: true,
    bareEntrance: ['flint', 'salve', 'fruit'], fixedSupplies: [],
    kindWeights: { relic: 1, supply: 1, bag: 1 }, rarityWeights: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }, itemWeights: {},
  },
  enemies: { initial: 5, depthStep: 2, respawnEvery: 45, respawnDistance: 5, xpById: {}, weights: {} },
  drops: { normal: 26, scavenging: 52, normalByEnemy: {}, scavengingByEnemy: {} },
  traps: { initial: 3, depthStep: 3, activationById: {}, weights: {} },
  special: { minDepth: 3, chance: 12, secretChance: 9, weights: {},
    lairExtra: 4, starRecovery: 32, restRecovery: 20, secretRelicChance: 12, tidePools: 4, tideCost: 1, mimics: 3 },
  progression: { xpBase: 9, xpGrowth: 6, levelCap: 99, hpGrowth: 5 },
  recovery: { hpEvery: 6, hpBase: 1, hpLevelStep: 4, menderBonus: 2 },
  hunger: { every: 10, cost: 1, rationIntervalMultiplier: 2, emptyDamage: 1, enemyDrain: 9 },
  gold: { floorPiles: 3, floorBase: 3, perDepth: 1, depthCap: Number.MAX_SAFE_INTEGER, floorRandom: 9,
    enemyChance: 34, enemyBase: 2, enemyRandom: 5, theftLimit: 12 },
  shards: { clear: 3, first: 4 },
  terrain: { pools: 0, waterCost: 0 },
}

export type FloorBalanceOverrides = Omit<{ [Group in keyof FloorBalance]?: Partial<FloorBalance[Group]> }, 'loot'> & {
  loot?: Partial<Omit<FloorBalance['loot'], 'kindWeights'>> & { kindWeights?: Partial<FloorBalance['loot']['kindWeights']> }
}
export type DungeonBalance = {
  all?: FloorBalanceOverrides
  floors?: readonly { from: number; through: number; values: FloorBalanceOverrides }[]
}

export const dungeonBalances: Readonly<Partial<Record<string, DungeonBalance>>> = {
  'blue-ruins': { all: { enemies: { initial: 7 }, shards: { clear: 9, first: 6 },
    drops: { normalByEnemy: { 'caged-current': 12 }, scavengingByEnemy: { 'caged-current': 24 } } } },
  'moon-maze': { all: { loot: { fixedSupplies: ['fruit', 'salve'] }, shards: { clear: 12, first: 8 } } },
  'astral-sanctum': { all: { shards: { clear: 2, first: 3 } } },
  'drowned-sanctum': {
    all: {
      enemies: { initial: 6, depthStep: 4, respawnEvery: 40, weights: { 'tide-healer': 20, 'needle-fish': 18, ink: 16, armor: 4 } },
      traps: { initial: 3, depthStep: 4, weights: { hunger: 19, venom: 14, shift: 3 }, activationById: { hunger: 75 } },
      loot: { itemWeights: { fruit: 20, berry: 12, 'calm-sand': 8 } },
      drops: { normalByEnemy: { 'weft-matron': 55 }, scavengingByEnemy: { 'weft-matron': 75 } },
      terrain: { pools: 2, waterCost: 1 }, shards: { clear: 16, first: 10 },
    },
    floors: [
      { from: 11, through: 30, values: { terrain: { pools: 3 } } },
      { from: 31, through: 50, values: { terrain: { pools: 4 },
        enemies: { respawnEvery: 35, weights: { 'tide-healer': 24, 'needle-fish': 24 } } } },
    ],
  },
  'primordial-spire': {
    all: {
      enemies: { initial: 6, depthStep: 7, respawnEvery: 40, weights: { bat: 20, wisp: 6, 'needle-fish': 12 } },
      traps: { initial: 3, depthStep: 8, weights: { 'calling-bell': 8, 'rust-bed': 9 } },
      loot: { draws: 5, itemWeights: { fruit: 19, berry: 12 } },
      gold: { depthCap: 18 },
      shards: { clear: 26, first: 14 },
    },
    floors: [
      { from: 25, through: 49, values: { enemies: { weights: { 'tide-healer': 15, 'needle-fish': 18, bat: 8 } } } },
      { from: 50, through: 99, values: { enemies: { respawnEvery: 32, weights: { armor: 25, tick: 21, 'tide-healer': 17 } },
        loot: { supportDraws: 2, rarityWeights: { 2: 2, 3: 2 }, itemWeights: { salve: 18, 'forge-crucible': 8 } } } },
      { from: 69, through: 99, values: {
        drops: { normalByEnemy: { 'winding-key': 8 }, scavengingByEnemy: { 'winding-key': 16 } } } },
    ],
  },
  'void-abyss': {
    all: {
      enemies: { initial: 4, depthStep: 8, respawnEvery: 44, weights: { slime: 20, crab: 9, bat: 7 } },
      traps: { initial: 2, depthStep: 9, weights: { 'mist-rune': 10, hunger: 10 } },
      loot: { draws: 6, fixedSupplies: ['fruit'], itemWeights: { salve: 20, fruit: 22, appraisal: 10, purification: 9 } },
      gold: { depthCap: 16 },
      shards: { clear: 30, first: 18 },
    },
    floors: [
      { from: 20, through: 49, values: { enemies: { weights: { spore: 22, ink: 21, thief: 18 } } } },
      { from: 50, through: 99, values: { enemies: { respawnEvery: 36, weights: { mimic: 10, ink: 25, 'needle-fish': 18 } },
        loot: { rarityWeights: { 3: 1, 4: 1 }, itemWeights: { 'forge-slot': 2, 'forge-crucible': 4 } } } },
      { from: 82, through: 99, values: {
        drops: { normalByEnemy: { 'echo-cinder': 7 }, scavengingByEnemy: { 'echo-cinder': 14 } } } },
    ],
  },
  'endless-corridor': {
    all: { enemies: { initial: 6, depthStep: 8, respawnEvery: 38 },
      traps: { initial: 3, depthStep: 10 }, gold: { floorBase: 12, perDepth: 0 },
      loot: { itemWeights: { berry: 14, fruit: 22, tonic: 11 } }, shards: { clear: 0, first: 0 } },
    floors: [
      { from: 40, through: Number.MAX_SAFE_INTEGER, values: {
        enemies: { initial: 12, depthStep: 0, respawnEvery: 32, weights: { armor: 20, ink: 20, 'tide-healer': 14, 'needle-fish': 16 } },
        traps: { initial: 8, depthStep: 0 },
        loot: { supportDraws: 2, rarityWeights: { 2: 2, 3: 2 }, itemWeights: { salve: 22, tonic: 14 } } } },
      { from: 95, through: Number.MAX_SAFE_INTEGER, values: {
        drops: { normalByEnemy: { 'prism-imp': 6 }, scavengingByEnemy: { 'prism-imp': 12 } } } },
    ],
  },
  'silent-sanctum': {
    all: { enemies: { initial: 4, depthStep: 4, respawnEvery: 55 }, traps: { initial: 2, depthStep: 4 },
      loot: { supportDraws: 2, fixedSupplies: ['salve'], itemWeights: { salve: 26, tonic: 16, dew: 12 } },
      recovery: { hpEvery: 0 }, shards: { clear: 10, first: 6 } },
  },
  'lunar-altar': { all: { enemies: { initial: 5, weights: { 'glint-guard': 22, wisp: 17 } },
    loot: { itemWeights: { salve: 24, bolt: 13, fruit: 22 } },
    drops: { normalByEnemy: { 'lantern-toad': 9 }, scavengingByEnemy: { 'lantern-toad': 18 } },
    shards: { clear: 11, first: 7 } } },
}

function merge(base: FloorBalance, values?: FloorBalanceOverrides): FloorBalance {
  if (!values) return base
  return {
    loot: values.loot ? { ...base.loot, ...values.loot,
      kindWeights: { ...base.loot.kindWeights, ...values.loot.kindWeights },
      rarityWeights: { ...base.loot.rarityWeights, ...values.loot.rarityWeights },
      itemWeights: { ...base.loot.itemWeights, ...values.loot.itemWeights } } : base.loot,
    enemies: values.enemies ? { ...base.enemies, ...values.enemies,
      xpById: { ...base.enemies.xpById, ...values.enemies.xpById },
      weights: { ...base.enemies.weights, ...values.enemies.weights } } : base.enemies,
    drops: values.drops ? { ...base.drops, ...values.drops,
      normalByEnemy: { ...base.drops.normalByEnemy, ...values.drops.normalByEnemy },
      scavengingByEnemy: { ...base.drops.scavengingByEnemy, ...values.drops.scavengingByEnemy } } : base.drops,
    traps: values.traps ? { ...base.traps, ...values.traps,
      activationById: { ...base.traps.activationById, ...values.traps.activationById },
      weights: { ...base.traps.weights, ...values.traps.weights } } : base.traps,
    special: values.special ? { ...base.special, ...values.special,
      weights: { ...base.special.weights, ...values.special.weights } } : base.special,
    progression: values.progression ? { ...base.progression, ...values.progression } : base.progression,
    recovery: values.recovery ? { ...base.recovery, ...values.recovery } : base.recovery,
    hunger: values.hunger ? { ...base.hunger, ...values.hunger } : base.hunger,
    gold: values.gold ? { ...base.gold, ...values.gold } : base.gold,
    shards: values.shards ? { ...base.shards, ...values.shards } : base.shards,
    terrain: values.terrain ? { ...base.terrain, ...values.terrain } : base.terrain,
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
