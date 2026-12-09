import { statusNames, type Bag, type Effect } from '../content/content.ts'

export function describeEffect(effect: Effect): string {
  switch (effect.type) {
    case 'strike': return `隣接する敵1体に ${effect.power} ダメージ。`
    case 'sweep': return `隣接する敵すべてに ${effect.power} ダメージ。`
    case 'heal': return `HPを ${effect.power} 回復。`
    case 'drain': return `敵に ${effect.power} ダメージを与えて自身のHPを回復。`
    case 'food': return `星力を ${effect.power} 回復。`
    case 'guard': return `短時間、防御が ${effect.power} 上がる。`
    case 'dry': return `周囲${effect.power}マスの見えている浅瀬を乾かす。`
    case 'dawn-heal': return `HPを${effect.power}回復。毒・混乱・鈍足中は${effect.power * 2}回復し、毒を解除。`
    case 'warp': return '離れた部屋へ転移する。'
    case 'reveal': return 'この階の地形と罠を発見する。'
    case 'trace': return '階段または踏破門への方角と距離が分かる。'
    case 'snuff': return '周囲の敵の倍速と再生を解く。'
    case 'appraise-pack': return `手荷物の未識別遺物を最大${effect.power}点識別。`
    case 'purge-worn': return '装備中の侵蝕遺物1点を解除。'
    case 'restore-worn': return '装備中の遺物1点の負の強化値を＋0へ戻す。'
    case 'blood-haste': return `HP4で${effect.power}ターン倍速。HP4以下では使用できない。`
    case 'reveal-local': return `周囲${effect.power}マスの罠を発見する。`
    case 'disarm': return `発見済みの近くの罠を最大${effect.power}つ消す。`
    case 'shove': return effect.pull ? '直線上の敵を引き寄せる。' : '隣の敵を吹き飛ばす。'
    case 'mix': return effect.effects.map(describeEffect).join(' ')
    case 'cure': return '状態異常を解除する。'
    case 'status': return `${{ self: 'ミオ', enemy: '隣接する敵', area: '周囲の敵' }[effect.target]}に${effect.power}ターンの${statusNames[effect.status]}。`
    default: return ''
  }
}

export function describeBag(def: Bag) {
  return [`所持上限 ${def.capacity} 枠。`,
    def.floatLimit ? `手荷物が${def.floatLimit}個以下なら浅瀬で星力を消費しない。` : '',
    def.mealBonus ? `消耗品による星力回復 ＋${def.mealBonus}。` : '',
    def.salveBonus ? `消耗品によるHP回復 ＋${def.salveBonus}。` : '',
    def.trapReduction ? `直接ダメージを受ける罠のダメージ −${def.trapReduction}。` : '',
    def.anchor ? '吹き飛ばしと風見による位置交換を防ぐ。' : '',
    def.extraReturn ? '途中帰還の選択枠 ＋1。同じ効果は重複しない。' : ''].filter(Boolean).join(' ')
}
