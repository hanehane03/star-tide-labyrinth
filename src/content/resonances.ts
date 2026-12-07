type Effect =
  | { kind: 'echo'; every: number; percent: number }
  | { kind: 'on-kill'; hp: number }
  | { kind: 'scout'; radius: number }
  | { kind: 'slow'; every: number; turns: number }
  | { kind: 'rest'; hp: number }
  | { kind: 'food-cure' }

export interface Resonance {
  id: string
  name: string
  relics: readonly [string, string] | readonly [string, string, string]
  effect: Effect
}

export const resonances: readonly Resonance[] = [
  { id: 'night-ember', name: '宵火の連刃', relics: ['flint', 'dagger'], effect: { kind: 'echo', every: 3, percent: 50 } },
  { id: 'requiem', name: '星葬の鐘', relics: ['flint', 'dagger', 'bell'], effect: { kind: 'on-kill', hp: 3 } },
  { id: 'tidal-lantern', name: '潮路の灯', relics: ['compass', 'lantern'], effect: { kind: 'scout', radius: 4 } },
  { id: 'mirror-dream', name: '夢返し', relics: ['lens', 'mirror'], effect: { kind: 'slow', every: 3, turns: 3 } },
  { id: 'still-tide', name: '凪の鼓動', relics: ['shield', 'bell'], effect: { kind: 'rest', hp: 2 } },
  { id: 'clean-current', name: '深潮の浄脈', relics: ['orb', 'fossil'], effect: { kind: 'food-cure' } },
]

export function describeResonance({ effect }: Resonance) {
  switch (effect.kind) {
    case 'echo': return `${effect.every}の倍数ターンに近接攻撃を当てると、威力${effect.percent}％で追撃。`
    case 'on-kill': return `敵を倒すとHPが${effect.hp}回復。`
    case 'scout': return `ターン経過で周囲${effect.radius}マスの罠を発見。`
    case 'slow': return `${effect.every}の倍数ターンに近接攻撃を当てると、敵を${effect.turns}ターン鈍足にする。`
    case 'rest': return `星力があるとき、足踏みでHPが${effect.hp}回復。睡眠中は発動しない。`
    case 'food-cure': return '星果や遺物で星力を回復する行動で、毒と鈍足を解除。'
  }
}
