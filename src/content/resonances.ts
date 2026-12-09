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
  | { kind: 'water-cover'; defense: number }
  | { kind: 'kill-undead'; hp: number }
  | { kind: 'salve-cure' }
  | { kind: 'entry-trace' }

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
  { id: 'shore-crossing', name: '潮越えの節', relics: ['marsh-pike', 'coil-boot'], effect: { kind: 'water-cover', defense: 2 } },
  { id: 'flame-chime', name: '火送りの鈴', relics: ['wick-shears', 'chime-fork'], effect: { kind: 'kill-undead', hp: 4 } },
  { id: 'tidal-salve', name: '潮薬の息', relics: ['topaz-ward', 'star-dropper'], effect: { kind: 'salve-cure' } },
  { id: 'night-soundings', name: '夜潮の測り歌', relics: ['forked-dowser', 'sky-sextant'], effect: { kind: 'entry-trace' } },
  { id: 'pillar-wake', name: '柱間の残光', relics: ['shingle-kite', 'two-tone-chalk'], effect: { kind: 'scout', radius: 4 } },
  { id: 'current-thread', name: '潮筋の結び目', relics: ['water-hook', 'tide-pitcher'], effect: { kind: 'water-cover', defense: 3 } },
  { id: 'mother-of-mist', name: '真珠母の霧', relics: ['nacre-hood', 'fern-wing'], effect: { kind: 'rest', hp: 2 } },
  { id: 'dusk-lullaby', name: '夕凪の子守歌', relics: ['dusk-pendulum', 'cicada-shell'], effect: { kind: 'kill-stars', every: 4, stars: 3 } },
  { id: 'needle-of-dawn', name: '暁を縫う糸', relics: ['sidereal-scope', 'dawn-spool'], effect: { kind: 'long-shot', distance: 5, damage: 5 } },
  { id: 'coals-under-snow', name: '雪下の残り火', relics: ['ember-fork', 'snow-mitt'], effect: { kind: 'echo', every: 4, percent: 40 } },
  { id: 'eclipse-path', name: '蝕を渡る足音', relics: ['eclipse-clasp', 'crescent-spur'], effect: { kind: 'on-warp', hp: 5 } },
  { id: 'seafarers-rhythm', name: '潮帰りの調べ', relics: ['homeward-ring', 'fish-chart', 'crescent-spur'], effect: { kind: 'entry-trace' } },
  { id: 'thorn-at-the-gate', name: '門前の根絡み', relics: ['ivy-grip', 'moon-roof'], effect: { kind: 'slow', every: 3, turns: 3 } },
  { id: 'mist-through-the-glass', name: '硝子越しの薬気', relics: ['plum-casket', 'jade-nautilus', 'crescent-plate'], effect: { kind: 'salve-cure' } },
  { id: 'ash-beacon', name: '灰間の灯台', relics: ['cinder-fang', 'cinder-sieve', 'amber-mask'], effect: { kind: 'kill-undead', hp: 5 } },
  { id: 'woven-flood', name: '織り潮の矢', relics: ['ebb-spool', 'pearl-fletch', 'ripple-stamp'], effect: { kind: 'shot-slow', every: 3, turns: 2 } },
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
    case 'water-cover': return `浅瀬にいる間、敵の近接・遠距離攻撃からのダメージを最大${effect.defense}軽減。`
    case 'kill-undead': return `不死系の敵を倒すとHPが${effect.hp}回復。`
    case 'salve-cure': return 'HPを回復する消耗品を使うと、毒・混乱・鈍足を解除。'
    case 'entry-trace': return '次の階に到着したとき、階段・踏破門の方角と距離が分かる。'
  }
}
