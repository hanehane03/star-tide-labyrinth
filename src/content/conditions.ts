export const conditionRules = {
  darknessRadius: 2,
  weaknessPercent: 75,
  newDuration: { paralysis: 2, seal: 4, darkness: 4, fear: 3, weakness: 4, delirium: 4 },
  contactChance: 22,
  bossLimit: 2,
} as const

export const conditionNotes = {
  paralysis: '動けない間もターンが進む。直接の被弾で解除。',
  seal: 'ミオの遺物発動と敵の特殊行動を止める。道具と通常攻撃は使える。',
  darkness: 'ミオの視界は2マスに縮まる。暗闇の敵は隣に来るまで見失う。',
  fear: '恐怖の相手に近づけない。横や後ろには動ける。',
  weakness: '攻撃・防御が一時的に75％に下がる。',
  delirium: 'ミオには敵と床の道具が違って見える。敵は判断を誤る。',
} satisfies Record<keyof typeof conditionRules.newDuration, string>
