export const specialFloors = {
  treasure: { name: '星宝の間', hint: '宝箱に良質な遺物が眠る。', tint: 0xe1c5ab },
  lair: { name: '魔物の巣', hint: '魔物が宝を囲んでいる。', tint: 0xd5a0ad },
  spring: { name: '星力の泉', hint: '入口の泉で星力を補給できる。', tint: 0x9bdddf },
  rest: { name: '凪の休息地', hint: '入口で一度だけ傷を癒やせる。', tint: 0xb1ddc1 },
  forge: { name: '星継ぎの跡地', hint: '合成に使える星器が残されている。', tint: 0xcfb1df },
  phantom: { name: '幻星の間', hint: '幻の遺物がどこかに眠る。', tint: 0xd6c3f1 },
  veil: { name: '薄明の霧', hint: '未発見の遺物は霧に隠れる。近くに識星の星符がある。', tint: 0xada8d1 },
  erosion: { name: '侵蝕の淀み', hint: '侵蝕した遺物が混じる。浄潮の星符を探そう。', tint: 0xb2a1c6 },
  tidepool: { name: '潮溜まりの回廊', hint: '浅瀬が広がる。灯塩を使うと乾いた足場が増える。', tint: 0x88c4d5 },
  mimics: { name: '偽宝の庭', hint: '宝箱に見えるものが動く。星弾を構えて進もう。', tint: 0xd5bd8e },
  armory: { name: '月弾の保管庫', hint: '異なる星弾が備蓄されている。敵に合わせて使い分けよう。', tint: 0xb2bfd9 },
} as const

export type SpecialFloorId = keyof typeof specialFloors
