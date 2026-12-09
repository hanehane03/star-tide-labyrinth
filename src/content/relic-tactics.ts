export const tacticConditions = {
  water: 'ミオか相手が浅瀬にいる時',
  distant: '相手が3マス以上離れている時',
  wounded: '相手のHPが半分以下の時',
  armored: '殻や盾で身を守る相手に',
  crowded: '敵2体以上に隣接している時',
  undead: '霊火の敵に',
  boss: 'ボスに',
  slow: '相手が鈍足の時',
  fresh: '相手のHPが満タンの時',
  support: '味方を回復する敵に',
  poisoned: '相手が毒の時',
  bewildered: '相手が睡眠か混乱の時',
  afflicted: 'ミオが毒・混乱・鈍足の時',
  'low-stars': 'ミオの星力が15以下の時',
  thief: '盗みを行う敵に',
  'low-hp': 'ミオのHPが1/3以下の時',
  passage: 'ミオが部屋の外の通路にいる時',
  regen: 'ミオが再生中の時',
  swift: 'ミオが倍速の時',
  'quick-foe': '相手が高速型か倍速の時',
} as const

export type TacticCondition = keyof typeof tacticConditions
export type TacticAction = 'melee' | 'guard' | 'shot' | 'throw'
export type RelicTactic = { kind: 'slots' } | { kind: TacticAction; when: TacticCondition; amount: number }
const labels: Record<TacticAction, string> = { melee: '近接ダメージ', guard: '通常攻撃からの防御', shot: '星弾ダメージ', throw: '投擲ダメージ' }

export function describeTactic(tactic: RelicTactic) {
  if (tactic.kind === 'slots') return '装備中、途中帰還の選択枠を1個増やす。同じ効果は重複しない。'
  return `${tacticConditions[tactic.when]}、${labels[tactic.kind]} ＋${tactic.amount}。`
}
