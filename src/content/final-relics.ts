import type { Ability, Effect, Relic, Status } from './content.ts'
import { conditionRules } from './conditions.ts'
import type { RelicTactic } from './relic-tactics.ts'

export const finalRelicAtlases = ['finalRelicsShore', 'finalRelicsCurrent', 'finalRelicsGloam', 'finalRelicsNight'] as const
export type FinalRelicAtlas = typeof finalRelicAtlases[number]

const hit = (when: Extract<RelicTactic, { when: string }>['when'], amount: number): RelicTactic => ({ kind: 'melee', when, amount })
const guard = (when: Extract<RelicTactic, { when: string }>['when'], amount: number): RelicTactic => ({ kind: 'guard', when, amount })
const shot = (when: Extract<RelicTactic, { when: string }>['when'], amount: number): RelicTactic => ({ kind: 'shot', when, amount })
const thrown = (when: Extract<RelicTactic, { when: string }>['when'], amount: number): RelicTactic => ({ kind: 'throw', when, amount })
const ail = (status: 'slow' | 'sleep' | 'poison' | 'confuse' | 'regen' | 'haste', power: number, target: 'enemy' | 'area' | 'self'): Effect =>
  ({ type: 'status', status, power, target })

type Spec = [id: string, name: string, dungeon: string, min: number, rarity: number, attack: number, defense: number,
  sockets: number, passive: Ability, effect: Effect, tactic: RelicTactic, lore: string, options?: { max?: number; dropOnly?: true; strikeStars?: number }]
const groups: readonly Spec[][] = [
  [
    ['wick-key', '灯籠守の鍵', 'star-lantern', 1, 0, 2, 1, 3, 'scout', { type: 'trace' }, guard('passage', 2), '古い通路の灯籠を一つずつ開けて回った鍵。', { max: 4 }],
    ['spindle-lamp', '巻火の灯', 'star-lantern', 2, 0, 1, 2, 3, 'ration', { type: 'reveal-local', power: 4 }, shot('passage', 2), '火は芯に巻き付き、細い廊下にだけ光を伸ばす。'],
    ['cinder-tongs', '灰の炉鋏', 'star-lantern', 3, 1, 3, 0, 3, 'hurl', { type: 'strike', power: 10 }, thrown('armored', 4), '炉口に噛んだ石をはがすため、先端が硬い。'],
    ['moth-ribbon', '星織の翅帯', 'star-lantern', 4, 1, 1, 2, 2, 'lucid', ail('confuse', 3, 'area'), guard('quick-foe', 3), '翅から抜けた帯が、空気の流れを肌に教える。'],
    ['hook-thorn', '渦針の鞭', 'star-lantern', 6, 2, 4, 0, 2, 'keen', { type: 'shove', power: 1, pull: true }, hit('wounded', 4), '柄を引くと針が曲がり、弱った獲物を間合いへ寄せる。'],
    ['stair-heel', '硝子段の踵', 'blue-ruins', 2, 0, 0, 3, 3, 'scout', { type: 'trace' }, guard('crowded', 2), '狭い階段では踵の青い角が足を支える。', { max: 8 }],
    ['rill-fork', '細流の叉剣', 'blue-ruins', 6, 1, 3, 1, 2, 'wade', { type: 'dry', power: 2 }, hit('armored', 4), '水を逃がすための穴が、硬い甲羅を噛む。'],
    ['breakwater-shell', '波止めの巻盾', 'blue-ruins', 9, 1, 0, 4, 2, 'shell', { type: 'guard', power: 4 }, guard('distant', 3), '遠い波の向きを読めるよう、縁だけ内へ曲がっている。'],
    ['pearl-band', '碎珠の腕環', 'blue-ruins', 13, 2, 1, 1, 3, 'hurl', ail('slow', 4, 'enemy'), thrown('quick-foe', 6), '速い相手が近いと、真珠の欠片がいっせいに鳴る。'],
    ['horizon-horn', '遠汀の耳笛', 'blue-ruins', 21, 3, 1, 3, 2, 'deflect', { type: 'trace' }, shot('distant', 4), '波に隠れる前の船を探す見張りが、耳に当てた笛。'],
    ['bronze-tooth', '赤糸の鐘歯', 'moon-maze', 3, 0, 3, 0, 3, 'keen', ail('slow', 4, 'enemy'), hit('bewildered', 3), '静かな相手の周りでは、糸の揺れで刃先が見える。'],
    ['spider-bangle', '藍殻の腕輪', 'moon-maze', 8, 1, 1, 3, 2, 'antidote', { type: 'dawn-heal', power: 8 }, guard('poisoned', 3), '蟲の毒で青く焼けた貝は、同じ毒をはじく。'],
    ['heart-bookmark', '欠け心の留め具', 'moon-maze', 12, 2, 1, 4, 2, 'mender', ail('regen', 5, 'self'), guard('low-hp', 4), '月の薄い夜ほど、留め具が胸の前で暖かくなる。'],
    ['folded-scepter', '夜布の小杖', 'moon-maze', 17, 2, 2, 1, 3, 'lucid', ail('sleep', 3, 'area'), thrown('bewildered', 5), '布の中は夜。投げても羽音のような音しか出ない。'],
    ['mirror-saw', '欠月の継ぎ刃', 'moon-maze', 22, 3, 5, 0, 1, 'focus', { type: 'sweep', power: 12 }, shot('slow', 5), '刃の継目に灯した星を、振るたび一つずつ失う。', { strikeStars: 1 }],
    ['dawn-cup', '暁色の盃', 'moon-maze', 25, 4, 1, 3, 2, 'ration', { type: 'food', power: 25 }, guard('regen', 4), '追い風の朝だけ、盃に新しい潮が満ちる。'],
  ],
  [
    ['nacre-scythe', '螺鈿の水刈り', 'drowned-sanctum', 4, 0, 3, 0, 3, 'wade', { type: 'dry', power: 2 }, hit('water', 3), '水草を刈る刃は、陸よりも水の中でよく走る。'],
    ['tidal-pebble', '渦巻の置き石', 'drowned-sanctum', 8, 0, 0, 3, 3, 'shell', { type: 'guard', power: 4 }, guard('water', 3), '浅瀬の流れに押されるほど、踏み石として安定する。'],
    ['coral-needles', '珊瑚尖の針束', 'drowned-sanctum', 12, 1, 2, 1, 2, 'hurl', ail('poison', 5, 'enemy'), thrown('water', 5), '柄が浮くので、針先は投げた後も水面を向く。'],
    ['foam-mirror', '泡弧の丸鏡', 'drowned-sanctum', 23, 2, 1, 4, 2, 'reflect', { type: 'shove', power: 1 }, guard('distant', 4), '鏡面の泡が矢の軌道をずらす。'],
    ['flood-key', '潮指しの大鍵', 'drowned-sanctum', 40, 4, 2, 2, 2, 'wade', { type: 'trace' }, { kind: 'slots' }, '水門を渡る際に、荷をもう一つ通す鍵。'],
    ['flag-bell', '旗鈴の風見', 'primordial-spire', 5, 0, 2, 1, 3, 'scout', { type: 'reveal-local', power: 3 }, hit('quick-foe', 4), '足の速い訪問者が近づくと旗だけが逆に回る。'],
    ['ram-buckle', '塔番の角扣', 'primordial-spire', 19, 1, 3, 2, 2, 'first', ail('slow', 3, 'area'), hit('fresh', 4), '重い角は、合図の一撃で使えるよう片側にだけ載せる。'],
    ['dual-pendulum', '双球の振り子', 'primordial-spire', 34, 2, 1, 3, 3, 'focus', ail('confuse', 4, 'enemy'), shot('support', 5), '二球が揃って動く時だけ、遠くの支援役を射抜ける。'],
    ['coal-chisel', '炉穴の煤鑿', 'primordial-spire', 42, 3, 4, 0, 2, 'sever', { type: 'sweep', power: 13 }, hit('armored', 6), '欠けた炉に差し込む刃。機械の歯を砕く音がする。'],
    ['orbit-spring', '零刻の渦輪', 'primordial-spire', 69, 5, 2, 2, 2, 'haste', ail('haste', 4, 'self'), shot('boss', 6), '止まった時計の奥で、一周だけ余分に回る輪。', { dropOnly: true }],
    ['basalt-hatchet', '墨稜の手斧', 'void-abyss', 8, 0, 4, 0, 3, 'hurl', ail('confuse', 2, 'enemy'), thrown('undead', 4), '灰の上で見失わないよう、刃の縁だけ銀で覆った。'],
    ['smoke-prism', '煙掛けの三稜', 'void-abyss', 17, 1, 1, 3, 2, 'trapward', { type: 'disarm', power: 1 }, guard('passage', 3), 'ひびに差し込むと、溝を通る煙がゆっくり止まる。'],
    ['red-quill', '熾羽の矢筆', 'void-abyss', 31, 2, 2, 1, 3, 'focus', ail('poison', 5, 'enemy'), shot('poisoned', 4), '毒の色に触れると、羽の先だけ赤みを取り戻す。'],
    ['deep-spinner', '影刻の独楽', 'void-abyss', 46, 3, 2, 3, 2, 'lucid', { type: 'warp', power: 0 }, guard('afflicted', 4), '世界がゆがむ時でも、独楽の青い縁だけは見える。'],
    ['twin-rod', '双花の煙水晶', 'void-abyss', 64, 4, 4, 1, 2, 'leech', { type: 'drain', power: 13 }, hit('low-stars', 6), '二輪とも咲くまで、振るうたび星を食う。', { strikeStars: 2 }],
    ['abyss-egg', '架卵の星硝子', 'void-abyss', 82, 5, 2, 2, 2, 'ration', ail('sleep', 4, 'area'), guard('bewildered', 5), '壊れた揺りかごから、まだ眠りの音がする。', { dropOnly: true }],
  ],
  [
    ['cracked-spur', '牧風のひび拍車', 'endless-corridor', 11, 0, 2, 1, 3, 'haste', ail('slow', 3, 'enemy'), hit('slow', 3), '割れたガラスが風を噛み、歩幅の違う相手に追い付く。'],
    ['reed-mat', '織葦の膝当て', 'endless-corridor', 21, 0, 0, 3, 3, 'shell', { type: 'heal', power: 9 }, guard('crowded', 3), 'とっさに膝をつくため、硬い板を葦で包んだ。'],
    ['candle-chalice', '宿火の杯', 'endless-corridor', 33, 1, 1, 3, 2, 'ration', { type: 'food', power: 28 }, guard('low-stars', 4), '星が尽きかけると、杯の奥の火がほどける。'],
    ['travel-moon', '裾月の輪飾り', 'endless-corridor', 49, 3, 1, 2, 2, 'scout', { type: 'trace' }, { kind: 'slots' }, '帰還の星門をくぐる者が、裾にもう一つ荷を結んだ。'],
    ['rook-reliquary', '石塔の燐箱', 'endless-corridor', 79, 4, 3, 2, 1, 'loot', { type: 'reveal' }, hit('undead', 5), '旅行者が崩れた塔から拾った、灯火を閉じ込める箱。'],
    ['soot-torch', '煤星の噴灯', 'silent-sanctum', 2, 0, 3, 0, 3, 'first', { type: 'heal', power: 10 }, hit('undead', 3), '光を失った祭壇で、手を焼かず使える小さな灯。'],
    ['pulley-vial', '滑車留めの薬瓶', 'silent-sanctum', 4, 1, 0, 2, 3, 'antidote', { type: 'dawn-heal', power: 8 }, guard('afflicted', 3), '片手がしびれていても、滑車で蓋を開けられる。'],
    ['cobalt-fan', '瑠璃縁の儀扇', 'silent-sanctum', 7, 1, 1, 3, 2, 'lucid', ail('regen', 5, 'self'), hit('regen', 3), 'ひらけば手のひらが暖まり、傷がわずかに楽になる。'],
    ['coral-spectacle', '静潮の枝鏡', 'silent-sanctum', 10, 2, 1, 3, 2, 'deflect', ail('slow', 4, 'area'), shot('slow', 4), '動かない形だけを、枝の間から鮮明に映す。'],
    ['pivot-slate', '夜祷の蝶番板', 'silent-sanctum', 13, 4, 2, 2, 3, 'mender', { type: 'cure' }, guard('low-hp', 4), '最後の頁は折り返せる。祈りを忘れそうな時のために。'],
    ['marsh-roof', '月映の葦庇', 'lunar-altar', 1, 0, 0, 3, 3, 'shell', { type: 'guard', power: 3 }, guard('passage', 3), '低い庇を小さく折り、月からの射線を遮る。', { max: 3 }],
    ['lattice-dagger', '格子の初月刃', 'lunar-altar', 2, 1, 3, 0, 3, 'keen', { type: 'strike', power: 11 }, hit('fresh', 4), '月が差す瞬間にだけ、格子の隙間の刃が揃う。'],
    ['pinwheel-knot', '小夜風の結び車', 'lunar-altar', 3, 2, 1, 2, 2, 'ration', { type: 'food', power: 20 }, shot('swift', 4), '風を受けた時にだけ、星弾の道をひと筋増やす。'],
    ['moon-dish', '白月の朱皿', 'lunar-altar', 3, 3, 0, 3, 2, 'trapward', ail('confuse', 4, 'area'), guard('bewildered', 4), '満月が皿の縁から浮かび、罠の刻印を鈍らせる。'],
    ['black-feather', '黒羽の破月板', 'lunar-altar', 4, 5, 3, 1, 2, 'focus', { type: 'shove', power: 1, pull: true }, shot('boss', 5), '割れた月の裏にだけ付く、黒く冷たい羽。', { dropOnly: true }],
    ['twin-gate-hook', '星門儀の双鉤', 'star-lantern', 7, 2, 3, 1, 2, 'scout', { type: 'shove', power: 2 }, hit('crowded', 4), '星環の祭殿から持ち出され、回廊の門で番をした鉤。'],
  ],
  [
    ['halo-lance', '光環の暗槍', 'primordial-spire', 52, 3, 5, 0, 2, 'first', { type: 'strike', power: 16 }, hit('boss', 5), '先端の輪は強い光を求め、振るう者の星まで使う。', { strikeStars: 2 }],
    ['dream-key', '薄紅の夢鍵', 'moon-maze', 27, 4, 1, 2, 3, 'lucid', ail('sleep', 5, 'enemy'), hit('bewildered', 5), '夢の向こうで失くしたものを空ける、鍵穴のない鍵。'],
    ['red-needle-rose', '赤針の星方盤', 'endless-corridor', 61, 3, 2, 2, 2, 'scout', { type: 'reveal-local', power: 5 }, shot('distant', 4), '終わりを探した針は、先の広い空間だけを指す。'],
    ['spiral-mooring', '青軌の渦留め', 'drowned-sanctum', 33, 3, 1, 4, 3, 'wade', { type: 'shove', power: 2 }, guard('crowded', 4), '桟橋の鎖を二重に結び、潮に揺れる荷を留める。'],
    ['thread-ring', '乳白の糸輪刃', 'blue-ruins', 25, 3, 3, 0, 3, 'hurl', { type: 'shove', power: 1 }, thrown('thief', 6), '荷紐だけを狙って輪を投げた、古い番人の武具。'],
    ['amber-sickle', '稜金の扇月', 'lunar-altar', 4, 3, 2, 2, 2, 'sever', ail('slow', 4, 'area'), hit('support', 5), '薄い金属を重ね、支援役の音だけを散らす。'],
    ['copper-reed', '銅芯の小笛', 'silent-sanctum', 9, 2, 1, 2, 3, 'focus', ail('confuse', 4, 'enemy'), shot('bewildered', 5), '調子を外した音で、相手の歩数を乱す。'],
    ['frost-chart', '霜巻の星図筒', 'primordial-spire', 55, 2, 1, 2, 3, 'scout', { type: 'trace' }, shot('passage', 4), '図筒が冷えると、星図の階段だけ薄青く光る。'],
    ['thumb-ward', '骨留めの小楯', 'void-abyss', 26, 1, 0, 3, 3, 'deflect', { type: 'guard', power: 4 }, guard('armored', 3), '指先を守る盾で、大きな殻の小さな隙間へ手を入れる。'],
    ['tacks-cord', '三鋲の旅帯', 'endless-corridor', 39, 2, 1, 3, 2, 'trapward', { type: 'disarm', power: 2 }, guard('thief', 4), '道具袋の口を三本の鋲で留める、旅人の古い工夫。'],
    ['labradorite-pair', '双潮の珠鎖', 'drowned-sanctum', 22, 2, 1, 3, 3, 'mender', { type: 'dawn-heal', power: 10 }, guard('regen', 4), '片方を水に浸すと、もう片方がわずかに暖まる。'],
    ['caged-sliver', '籠の碧光片', 'blue-ruins', 17, 3, 3, 0, 2, 'focus', ail('slow', 4, 'enemy'), shot('distant', 5), '光を遠くへ撃つたび、格子の奥で青が揺れる。', { dropOnly: true }],
    ['voltage-crown', '雷芽の星冠', 'endless-corridor', 95, 5, 2, 3, 2, 'haste', ail('haste', 5, 'self'), hit('swift', 6), '走る者の足元だけに、まだ名前のない雷が芽吹く。', { dropOnly: true }],
  ],
]

const rarityWeights = [6, 5, 3, 2, 1, 1]
const wards: Readonly<Partial<Record<string, Status>>> = {
  'moth-ribbon': 'paralysis', 'pivot-slate': 'seal', 'spindle-lamp': 'darkness',
  'heart-bookmark': 'fear', 'reed-mat': 'weakness', 'foam-mirror': 'delirium',
}
const casts: Readonly<Partial<Record<string, keyof typeof conditionRules.newDuration>>> = {
  'bronze-tooth': 'paralysis', 'copper-reed': 'seal', 'folded-scepter': 'darkness',
  'red-quill': 'fear', 'deep-spinner': 'delirium',
  'basalt-hatchet': 'weakness',
}
export const finalRelics: Relic[] = groups.flatMap((group, sheet) => group.map((entry, art) => {
  const [id, name, onlyIn, min, rarity, attack, defense, sockets, passive, effect, tactic, lore, options] = entry
  const ward = wards[id]
  const cast = casts[id]
  return { id, name, onlyIn, min, rarity, attack, defense, sockets, passive, tactic, lore, art, kind: 'relic',
    resists: ward ? [ward] : undefined,
    effect: cast ? { type: 'status', status: cast, power: conditionRules.newDuration[cast], target: 'enemy' } : effect,
    atlas: finalRelicAtlases[sheet], weight: options?.dropOnly ? 0 : rarityWeights[rarity], max: options?.max, strikeStars: options?.strikeStars }
}))
