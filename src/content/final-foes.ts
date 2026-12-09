import type { EnemyDef } from './content.ts'
import { conditionRules } from './conditions.ts'

export const finalFoeAtlases = ['finalFoesLantern', 'finalFoesRuins', 'finalFoesMoon', 'finalFoesDepth', 'finalFoesSpire',
  'finalFoesAbyss', 'finalFoesEndless', 'finalFoesSilent', 'finalFoesAltar', 'finalFoesDeep', 'finalFoesWander'] as const
export type FinalFoeAtlas = typeof finalFoeAtlases[number]

type Spec = [id: string, name: string, min: number, hp: number, attack: number, defense: number, xp: number, weight: number,
  trait: EnemyDef['trait'], drop: string, hint: string, contact?: EnemyDef['contact']]
const groups: readonly { habitat: string | readonly string[]; foes: readonly Spec[] }[] = [
  { habitat: 'star-lantern', foes: [
    ['lantern-skitter', '灯脚の小虫', 2, 8, 3, 0, 5, 8, undefined, 'fruit', '直線の通路に入ると追いかける。盾か足踏みで先に攻撃を受ける位置を選べる。'],
    ['lavender-cloak', '藤翅の小蛾', 3, 8, 3, 0, 6, 6, 'fast', 'moth-ribbon', '3ターンごとに2回動く。鈍足で追撃を抑えられる。'],
    ['bowl-tortoise', '茶碗甲', 4, 14, 3, 2, 7, 5, 'guard', 'cinder-tongs', '厚い椀で近接に耐える。投擲の甲羅対策や星弾が有効。'],
    ['ribbon-crawler', '道灯の百足', 6, 14, 4, 0, 9, 6, 'ranged', 'spindle-lamp', '見通せる直線に隔ターンで灯を撃つ。角へ退くと届かない。'],
    ['kiln-bellhop', '赤釜の留守番', 7, 16, 5, 1, 11, 4, 'knock', 'twin-gate-hook', '吹き飛ばして位置を変えることがある。背後に壁を置くと押し出されにくい。'],
  ] },
  { habitat: 'blue-ruins', foes: [
    ['fountain-ray', '噴流の石鰭', 3, 12, 4, 0, 8, 6, 'ranged', 'stair-heel', '直線で水の針を放つ。射線を曲がって近づくと攻撃を避けられる。'],
    ['amber-barnacle', '琥珀フジツボ', 6, 17, 3, 3, 10, 5, 'guard', 'rill-fork', '硬い殻が武器を受ける。攻撃枠を替えるか、星弾や妨害道具を使おう。'],
    ['ripple-strider', '波脚の走り鳥', 9, 12, 5, 0, 10, 6, 'fast', 'pearl-band', '2回動くターンがある。通路へ誘って距離を見誤らないように。'],
    ['caged-current', '籠流の石像', 17, 23, 6, 2, 16, 3, 'riposte', 'caged-sliver', '正面の打撃に小さな反撃を返す。星弾・投擲・鈍足は反撃を受けない。'],
    ['sextant-hermit', '観測殻のヤドカリ', 22, 19, 5, 1, 15, 4, 'steal-item', 'thread-ring', '袋から装備していない品を奪い、逃げる。保護した品は奪わない。'],
  ] },
  { habitat: 'moon-maze', foes: [
    ['ivory-moonhare', '白月の兎機', 2, 10, 4, 0, 7, 7, 'fast', 'bronze-tooth', '間が空くと2回続けて進む。足を鈍らせると距離を取りやすい。'],
    ['votive-bat', '玻璃耳の宵蝠', 6, 12, 4, 1, 9, 7, 'ranged-slow', 'folded-scepter', '横・縦・斜めの直線に鈍足の冷気を吐く。壁越しには届かない。'],
    ['gibbous-doll', '盈月の紡ぎ人形', 10, 19, 5, 2, 13, 5, 'mirror-shell', 'mirror-saw', '鏡盾は星弾を半減する。投げた道具や睡眠で盾を崩せる。'],
    ['lattice-crab', '月籠の小蟹', 13, 18, 5, 2, 13, 5, 'sleep', 'heart-bookmark', '近接で時々眠らせる。睡眠耐性か間合いを保つ道具で対策できる。'],
    ['crease-phantom', '折り影の帳', 19, 17, 6, 0, 16, 4, 'veil', 'dream-key', '遠くからは姿を隠す。2マス以内か毒・鈍足などで輪郭が見える。'],
  ] },
  { habitat: 'drowned-sanctum', foes: [
    ['shovel-sole', '砂返しの舌鮃', 4, 14, 4, 1, 9, 7, 'swim', 'nacre-scythe', '浅瀬では時々2回行動する。岸へ呼ぶか足場を乾かして対抗できる。'],
    ['trumpet-anemone', '喇叭の潮葵', 8, 15, 4, 0, 11, 6, undefined, 'coral-needles', '隣で毒の触手を伸ばす。毒耐性の遺物や遠距離からの攻撃が有効。', { status: 'poison', turns: 3, chance: 22 }],
    ['nursery-crab', '珠竿の医蟹', 15, 17, 4, 1, 14, 5, 'reef', 'labradorite-pair', '水の中の仲間だけを癒やす。回復役を先に狙うか、足元を乾かそう。'],
    ['indigo-seahorse', '紺渦の海馬', 24, 21, 5, 1, 16, 5, 'weaver', 'spiral-mooring', '近くの仲間を速くする。離れた所から役持ちを妨害しよう。'],
    ['glass-squid', '硝子頭の白烏賊', 31, 22, 6, 1, 17, 4, 'drain', 'foam-mirror', '触腕が星力を吸う。浅瀬のない場所へ退き、食料を残しておくと立て直せる。'],
  ] },
  { habitat: 'primordial-spire', foes: [
    ['minute-spider', '分針の蝕蜘蛛', 5, 13, 4, 1, 9, 6, 'degrade', 'flag-bell', '近接で遺物を劣化させることがある。星弾や投擲で先に倒せる。'],
    ['compass-artifice', '方針の測り人', 17, 19, 5, 1, 13, 6, 'ranged', 'dual-pendulum', '針が向く直線を隔ターンで撃つ。支援役のそばを通るときは射線に注意。'],
    ['brass-curfew', '閉時の旋鐘', 28, 21, 6, 1, 16, 5, 'weaver', 'copper-reed', '味方の加速が目的。仲間との間に壁を入れるか、本人を先に狙おう。'],
    ['triple-clockworm', '三連の時蟲', 36, 25, 6, 2, 18, 5, 'split', 'coal-chisel', '最期に星砂の子を生む。狭い通路では出現する場所が減る。'],
    ['porcelain-ram', '断角の塔羊', 50, 29, 7, 3, 22, 5, 'knock', 'ram-buckle', '体当たりで位置を押し戻す。罠を背負わず、壁を背にすると安全。'],
  ] },
  { habitat: 'void-abyss', foes: [
    ['obsidian-wing', '黒晶の潜翼', 10, 14, 5, 1, 11, 6, 'veil', 'basalt-hatchet', '遠くでは輪郭が薄れる。近くで見極めるか、星弾・毒で姿を出させる。'],
    ['amphora-wight', '壺喉の虚影', 19, 22, 5, 1, 15, 6, 'undead', 'smoke-prism', '霊火で動く。回復薬を投げると傷を与えられる。'],
    ['thorn-halo', '棘輪の寄り子', 32, 23, 6, 0, 17, 5, 'split', 'red-quill', '倒すと小さな子が出る。眠らせた間に通路へ退くと、囲まれにくい。'],
    ['carpet-mask', '朱歯の浮き面', 45, 25, 7, 1, 20, 5, 'steal-item', 'deep-spinner', '身につけていない品を盗む。先に保護し、盗られたら追いかけて取り返す。'],
    ['night-root', '宵蘭の絡み根', 59, 28, 7, 2, 22, 4, 'drain', 'twin-rod', '近接で星力を奪う。星弾や妨害で接触回数を抑えよう。'],
  ] },
  { habitat: 'endless-corridor', foes: [
    ['boot-wind', '旅靴の風精', 11, 13, 4, 0, 10, 6, 'fast', 'cracked-spur', '勢いよく進む時がある。鈍足や狭い道を使って一体ずつ相手に。'],
    ['linen-skate', '青帛の帆鰭', 20, 19, 5, 0, 14, 6, 'ranged', 'reed-mat', '帆を広げて直線に針を投げる。離れるより一つ列をずらす方が確実。'],
    ['vertebra-pebble', '骨環の眠り石', 30, 23, 5, 2, 15, 5, 'sleep', 'candle-chalice', '触れると時々眠りを誘う。眠りを防ぐ遺物や星弾で対策。'],
    ['tin-lancefish', '錫嘴の長鰭', 45, 25, 6, 1, 18, 5, 'ranged-slow', 'travel-moon', '長い嘴から冷気を撃つ。曲がり角や混乱を使って射線を切れる。'],
    ['cairn-rook', '積石の塔鳥', 68, 33, 7, 3, 23, 4, 'riposte', 'rook-reliquary', '石を跳ね返す。鈍足にするか、物を投げると距離から攻められる。'],
  ] },
  { habitat: 'silent-sanctum', foes: [
    ['torch-wraith', '風除けの燭霊', 2, 13, 4, 0, 8, 6, 'undead', 'soot-torch', '回復薬を投げると傷を負う。自然回復がない場所では必要な分を残そう。'],
    ['wax-owl', '灯芯の蝋梟', 4, 15, 5, 0, 11, 6, 'ranged', 'pulley-vial', '蝋の針は直線を飛ぶ。柱と横の足場を使えば距離を詰めやすい。'],
    ['thyme-snail', '薬鐘の香貝', 6, 17, 4, 1, 12, 5, 'support', 'cobalt-fan', '部屋の仲間を立て直す。通路へ離すか、支援役を先に倒そう。'],
    ['ash-veil', '灰帳の花幽', 9, 19, 6, 0, 15, 4, 'veil', 'coral-spectacle', '足元を離れると見つけにくい。星弾や鈍足で姿を保てる。'],
    ['fan-votary', '朱扇の夜侍', 12, 21, 7, 1, 17, 4, undefined, 'pivot-slate', '扇が近接で時々方向感覚を乱す。距離を置くか、治療薬を用意する。', { status: 'confuse', turns: 2, chance: 24 }],
  ] },
  { habitat: 'lunar-altar', foes: [
    ['fork-tail', '星鼻の双尾', 1, 10, 4, 0, 7, 7, 'fast', 'marsh-roof', '速く動く時がある。隣接する直前に身構えると先手を取りやすい。'],
    ['jade-crescent', '玉輪の甲虫', 2, 16, 4, 2, 10, 6, 'mirror-shell', 'lattice-dagger', '肩の輪で星弾を半減。近接や投擲で攻めるか眠らせる。'],
    ['silk-crane', '紗月の舞鶴', 2, 13, 5, 0, 10, 6, 'weaver', 'pinwheel-knot', '味方の歩みを速める。先に妨害するか引き離す。'],
    ['mirror-maid', '裂鏡の舞姫', 3, 17, 5, 1, 13, 5, 'riposte', 'moon-dish', '近接に反撃する。鈍足・睡眠・混乱で反撃を封じられる。'],
    ['lantern-toad', '月頬の灯蛙', 4, 19, 6, 0, 14, 3, 'ranged-slow', 'black-feather', '頬の灯が冷気を撃つ。正面を避けて接近しよう。'],
  ] },
  { habitat: ['drowned-sanctum', 'primordial-spire', 'void-abyss', 'endless-corridor'], foes: [
    ['kelp-scorpion', '藻尾の潮蠍', 33, 23, 6, 2, 17, 4, 'weft', 'flood-key', '浅瀬で攻撃を和らげ、時々速く動く。乾いた床へ誘えば通常の相手になる。'],
    ['winding-key', '燃鍵の多足機', 69, 29, 8, 2, 23, 3, 'degrade', 'orbit-spring', '隣接して遺物を劣化させる。遠くから星弾で止めるか、眠らせて攻める。'],
    ['echo-cinder', '逆炎の残光', 82, 24, 7, 1, 21, 3, 'undead', 'abyss-egg', '霊火なので回復薬の投擲が効く。混乱で別の敵を巻き込める。'],
    ['ivory-rammer', '骨鎖の曳き手', 45, 30, 7, 2, 20, 4, 'knock', 'halo-lance', '鎖で押しやる。背後の壁や錨のある収納が対抗手段。'],
    ['prism-imp', '羅針の透鬼', 95, 23, 7, 2, 23, 2, 'veil', 'voltage-crown', '遠くで身を隠す。近づくか星弾を撃ち込んで輪郭を見る。'],
  ] },
  { habitat: ['star-lantern', 'blue-ruins', 'moon-maze', 'silent-sanctum', 'lunar-altar'], foes: [
    ['porcelain-rose', '陶足の潮花', 5, 14, 3, 1, 10, 4, 'support', 'wick-key', '同じ部屋にいる仲間の傷を癒やす。狭い所に引き離せば回復範囲を外せる。'],
    ['golden-lionet', '星門の金獅子', 8, 16, 5, 1, 11, 4, undefined, 'gold-thread-pouch', '星環の祭殿から回廊にも来る番獣。体を伸ばして近接で攻める。'],
    ['gauntlet-rabbit', '籠手の苔兎', 10, 20, 5, 2, 13, 4, 'guard', 'moon-tablet', '大きな籠手が硬い。星弾や甲羅に強い装備で戦う。'],
    ['star-keyling', '星房の鍵童', 13, 17, 5, 0, 14, 4, 'mimic', 'tide-magnet', '宝箱に擬態する。通路や安全な位置で距離を取って確認しよう。'],
    ['lantern-mantle', '白帛の灯蛾', 16, 17, 6, 0, 15, 4, 'steal', 'horizon-horn', '星貨を盗み、残りの荷を狙わずに退く。倒すと星貨が戻る。'],
  ] },
]

const deepHabitats = ['drowned-sanctum', 'primordial-spire', 'void-abyss', 'primordial-spire', 'endless-corridor']
const afflictions: Readonly<Partial<Record<string, keyof typeof conditionRules.newDuration>>> = {
  'triple-clockworm': 'paralysis', 'cairn-rook': 'seal', 'wax-owl': 'darkness',
  'crease-phantom': 'fear', 'amphora-wight': 'weakness', 'lantern-toad': 'delirium',
}
export const finalEnemies: EnemyDef[] = groups.flatMap(({ habitat, foes }, sheet) => foes.map((entry, row) => {
  const [id, name, min, hp, attack, defense, xp, weight, trait, drop, hint, contact] = entry
  const onlyIn = typeof habitat === 'string' ? habitat : sheet === 9 ? deepHabitats[row] : undefined
  const status = afflictions[id]
  return { id, name, min, hp, attack, defense, xp, weight, trait, drop, hint, onlyIn,
    contact: status ? { status, turns: conditionRules.newDuration[status], chance: conditionRules.contactChance } : contact,
    habitats: onlyIn ? undefined : habitat as readonly string[], art: row * 5, atlas: finalFoeAtlases[sheet] }
}))
