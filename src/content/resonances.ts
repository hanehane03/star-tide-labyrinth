type Effect =
  | { kind: 'echo'; every: number; percent: number }
  | { kind: 'on-kill'; hp: number }
  | { kind: 'scout'; radius: number }
  | { kind: 'slow'; every: number; turns: number }
  | { kind: 'rest'; hp: number }
  | { kind: 'food-cure' }
  | { kind: 'kill-stars'; every: number; stars: number }
  | { kind: 'long-shot'; distance: number; damage: number }
  | { kind: 'shot-slow'; every: number; turns: number }
  | { kind: 'on-warp'; hp: number }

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
  { id: 'sewing-moon', name: '月縫い', relics: ['lens', 'wake-needle'], effect: { kind: 'slow', every: 2, turns: 2 } },
  { id: 'stellar-angle', name: '星環の照準', relics: ['orbit-shard', 'goggles'], effect: { kind: 'long-shot', distance: 4, damage: 4 } },
  { id: 'tide-provision', name: '潮からの糧', relics: ['compass', 'fossil'], effect: { kind: 'kill-stars', every: 3, stars: 2 } },
  { id: 'sewing-angle', name: '錨星の糸', relics: ['forge-spindle', 'goggles'], effect: { kind: 'shot-slow', every: 3, turns: 3 } },
  { id: 'far-wing', name: '帰り波の翼', relics: ['wing', 'forge-mariner'], effect: { kind: 'on-warp', hp: 5 } },
  { id: 'shore-mist', name: '澄んだ岸辺', relics: ['undertow-sigil', 'orb', 'bell'], effect: { kind: 'food-cure' } },
  { id: 'lunar-prism', name: '月面の星路', relics: ['lunar-lens', 'lens', 'orbit-shard'], effect: { kind: 'long-shot', distance: 6, damage: 5 } },
  { id: 'woven-mist', name: '夜霧の糸', relics: ['night-silk', 'lunar-lens'], effect: { kind: 'shot-slow', every: 2, turns: 2 } },
]

export function describeResonance({ effect }: Resonance) {
  switch (effect.kind) {
    case 'echo': return `${effect.every}の倍数ターンに近接攻撃を当てると、威力${effect.percent}％で追撃。`
    case 'on-kill': return `敵を倒すとHPが${effect.hp}回復。`
    case 'scout': return `ターン経過で周囲${effect.radius}マスの罠を発見。`
    case 'slow': return `${effect.every}の倍数ターンに近接攻撃を当てると、敵を${effect.turns}ターン鈍足にする。`
    case 'rest': return `星力があるとき、足踏みでHPが${effect.hp}回復。睡眠中は発動しない。`
    case 'food-cure': return '星果や遺物で星力を回復する行動で、毒と鈍足を解除。'
    case 'kill-stars': return `${effect.every}の倍数ターンに敵を倒すと星力が${effect.stars}回復。`
    case 'long-shot': return `星弾が${effect.distance}マス以上飛ぶと威力＋${effect.damage}。`
    case 'shot-slow': return `${effect.every}の倍数ターンに星弾を当てると敵を鈍足${effect.turns}ターン。`
    case 'on-warp': return `転移するとHPが${effect.hp}回復。`
  }
}
