export const specialFloors = {
  treasure: { name: '星宝の間', hint: '宝箱に良質な遺物が眠る。', tint: 0xe1c5ab },
  lair: { name: '魔物の巣', hint: '魔物が宝を囲んでいる。', tint: 0xd5a0ad },
  spring: { name: '星力の泉', hint: '入口の泉で星力を補給できる。', tint: 0x9bdddf },
  rest: { name: '凪の休息地', hint: '入口で一度だけ傷を癒やせる。', tint: 0xb1ddc1 },
  forge: { name: '星継ぎの跡地', hint: '合成に使える星器が残されている。', tint: 0xcfb1df },
  phantom: { name: '幻星の間', hint: '幻の遺物がどこかに眠る。', tint: 0xd6c3f1 },
} as const

export type SpecialFloorId = keyof typeof specialFloors
export const specialRules = {
  minDepth: 3, floorChance: 12, secretChance: 9, lairExtra: 4, starRecovery: 32,
  restRecovery: 20, secretRelicChance: 12,
} as const
