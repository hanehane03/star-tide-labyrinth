import { statusNames, type Effect } from '../content/content.ts'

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
    case 'cure': return '状態異常を解除する。'
    case 'status': return `${{ self: 'ミオ', enemy: '隣接する敵', area: '周囲の敵' }[effect.target]}に${effect.power}ターンの${statusNames[effect.status]}。`
    default: return ''
  }
}
