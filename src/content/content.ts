import type { SpecialFloorId } from './special-floors.ts'
import type { BossId } from './bosses.ts'
import { drownedSanctum, undertowSigil } from './sanctum.ts'
import { endlessCorridor, lunarAltar, primordialSpire, silentSanctum, voidAbyss } from './endgame.ts'
import { storageRules } from './storage.ts'
import { expandedRelics } from './expanded-relics.ts'
import { bossRewards, expandedBosses, expandedEnemies } from './expanded-foes.ts'
import { expandedBags, expandedSupplies, expandedTraps } from './expanded-tools.ts'
import { finalRelics, type FinalRelicAtlas } from './final-relics.ts'
import { finalEnemies, type FinalFoeAtlas } from './final-foes.ts'
import { finalSupplies, type FinalToolAtlas } from './final-tools.ts'
import { collectionRecipes, collectionRelics } from './collection-fusions.ts'
import type { RelicTactic } from './relic-tactics.ts'

export const statusNames = {
  poison: '毒', sleep: '睡眠', confuse: '混乱', slow: '鈍足', haste: '倍速', regen: '再生',
  paralysis: '麻痺', seal: '封印', darkness: '暗闇', fear: '恐怖', weakness: '衰弱', delirium: '幻惑',
} as const
export type Status = keyof typeof statusNames

export type Ability = 'keen' | 'shell' | 'scout' | 'leech' | 'ration' | 'reflect' | 'antidote'
  | 'lucid' | 'hurl' | 'mender' | 'haste' | 'loot' | 'focus' | 'trapward' | 'first' | 'sever' | 'deflect' | 'wade'
type SimpleEffect =
  | { type: 'heal' | 'food' | 'feast' | 'strike' | 'sweep' | 'warp' | 'drain' | 'guard' | 'dry' | 'dawn-heal'; power: number }
  | { type: 'reveal-local' | 'disarm'; power: number }
  | { type: 'appraise-pack' | 'blood-haste'; power: number }
  | { type: 'snuff' | 'purge-worn' | 'restore-worn' }
  | { type: 'shove'; power: number; pull?: true }
  | { type: 'status'; status: Status; power: number; target: 'self' | 'enemy' | 'area' }
  | { type: 'cure' | 'return' | 'upgrade' | 'reveal' | 'fuse' | 'expand' | 'appraise' | 'cleanse' | 'trace' }
  | { type: 'shot'; power: number; status?: Status; push?: number }
export type Effect = SimpleEffect | { type: 'mix'; effects: readonly SimpleEffect[] }

export const abilityNames: Record<Ability, string> = {
  keen: '会心率が上がる', shell: '静止時に防御上昇', scout: '近くの罠を発見', leech: '討伐でHP回復',
  ration: '星力消費を抑える', reflect: '隣接攻撃を一部反射', antidote: '罠・敵の毒を無効化',
  lucid: '罠・敵の睡眠を無効化', hurl: '投擲が強くなる', mender: '自然回復が増える',
  haste: '一定ターンごとに敵の行動前に追加行動', loot: '敵が品を落としやすい',
  focus: '星弾ダメージ増加', trapward: '罠の発動率を半減', first: 'HP満タン時に攻撃上昇',
  sever: '回復役の敵への近接攻撃が強くなる', deflect: '敵の遠距離攻撃のダメージを軽減',
  wade: '浅瀬を歩くときの星力消費を防ぐ',
}

type Loot = { id: string; name: string; art: number; min: number; weight: number; onlyIn?: string; max?: number }
export type Relic = Loot & {
  kind: 'relic'; rarity: number; attack: number; defense: number; passive: Ability; effect: Effect; lore: string
  sockets: number; atlas?: 'forge' | 'special' | 'bossArt' | 'tideLoot' | 'sanctumArt' | 'depthsArt' | 'craftArt' | 'trialLoot' | 'lunarArt'
    | 'relicHunt' | 'relicWard' | 'relicTrail' | 'bossRewards' | 'collectionForge' | FinalRelicAtlas
  tactic?: RelicTactic
  strikeStars?: number
  resists?: readonly Status[]
}
export type Supply = Loot & { kind: 'supply'; label: string; effect: Effect; charges?: number; atlas?: 'forge' | 'ritual' | 'tideLoot' | 'depthsArt' | 'lunarArt' | 'expeditionTools' | FinalToolAtlas;
  onThrow?: { status: Status; turns: number; damage: number } }
export type Bag = Loot & { kind: 'bag'; capacity: number; floatLimit?: number; atlas?: 'depthsArt' | 'lunarArt' | 'expeditionBags';
  mealBonus?: number; salveBonus?: number; trapReduction?: number; anchor?: true; extraReturn?: true }
export type ItemDef = Relic | Supply | Bag
export const rarities = ['一般', '良質', '希少', '極稀', '伝説', '幻']

function relic(id: string, name: string, art: number, min: number, rarity: number,
  stats: [number, number], passive: Ability, lore: string, effect: Effect, weight: number, sockets = 2): Relic {
  return { id, name, art, min, rarity, attack: stats[0], defense: stats[1], passive, lore, effect, weight, sockets, kind: 'relic' }
}

export const relics = [
  relic('flint', '星火の穂先', 0, 1, 0, [3, 1], 'keen', '灯守が最初の火を分けた穂先。', { type: 'strike', power: 12 }, 14),
  relic('shield', '潮返しの貝殻', 1, 1, 0, [1, 3], 'shell', '浜から持ち帰った硬い貝殻。', { type: 'guard', power: 4 }, 14),
  relic('lens', '眠りのレンズ', 2, 1, 1, [1, 1], 'lucid', '眠りから醒めた時だけ澄む硝子。', { type: 'status', status: 'sleep', power: 4, target: 'area' }, 10),
  relic('lantern', '珊瑚灯', 3, 1, 0, [2, 1], 'scout', '火の消えない灯。床の刻印を照らす。', { type: 'reveal' }, 13),
  relic('compass', '凪潮の羅針盤', 4, 1, 0, [1, 2], 'ration', '北の代わりに潮の凪を指す。', { type: 'warp', power: 0 }, 12),
  relic('bell', '燈鐘', 5, 1, 1, [2, 2], 'mender', '古い礼拝堂の鐘。微かな残響が続く。', { type: 'heal', power: 21 }, 10),
  relic('mirror', '白波鏡', 6, 2, 2, [1, 3], 'reflect', '鏡面を伝った波が、来た方へ戻る。', { type: 'status', status: 'confuse', power: 5, target: 'enemy' }, 5, 1),
  relic('orb', '群青の標本', 7, 2, 1, [2, 2], 'antidote', '潮草の薬効を保存した実験標本。', { type: 'cure' }, 9),
  relic('dagger', '夜縫いの短剣', 8, 2, 1, [4, 0], 'leech', '刃が触れた星光を吸い込む。', { type: 'drain', power: 11 }, 9),
  relic('lotus', '夢潮の蓮', 9, 3, 2, [2, 2], 'lucid', '眠りの底で開く紫の蓮。', { type: 'status', status: 'sleep', power: 7, target: 'enemy' }, 6),
  relic('meteor', '火雨の小石', 10, 3, 1, [4, 1], 'hurl', '落ちながら燃える古い流星。', { type: 'sweep', power: 10 }, 9),
  relic('goggles', '星測の眼鏡', 11, 3, 1, [2, 2], 'focus', 'レンズの中心に星が収束する。', { type: 'strike', power: 17 }, 8),
  relic('watch', '早潮の懐中時計', 12, 4, 3, [2, 2], 'haste', '秒針が一拍だけ未来を刻む。', { type: 'status', status: 'haste', power: 7, target: 'self' }, 3, 1),
  relic('key', '離相の鍵', 13, 4, 2, [2, 2], 'trapward', '鍵穴のない扉を渡る。', { type: 'warp', power: 0 }, 6),
  relic('fossil', '深潮の化石', 14, 4, 2, [2, 4], 'loot', '遺跡の底で何かを抱いたまま眠る。', { type: 'food', power: 28 }, 6),
  relic('whorl', '逆潮の巻貝', 15, 5, 2, [3, 3], 'reflect', '内側の渦巻きが逆に回る。', { type: 'sweep', power: 16 }, 5),
  relic('crown', '星冠の残光', 16, 1, 4, [3, 3], 'first', '王冠の輪から落ちなかった最後の星。', { type: 'status', status: 'regen', power: 8, target: 'self' }, 1, 1),
  relic('wing', '夜渡りの羽根', 17, 6, 3, [4, 2], 'scout', '光を読んで歩く鳥の羽根。', { type: 'status', status: 'confuse', power: 5, target: 'area' }, 3),
  relic('void', '終端の硝子', 18, 8, 3, [4, 4], 'leech', '水に沈めるとどこまでも暗い。', { type: 'drain', power: 21 }, 3),
  relic('aurora', '原初のプリズム', 19, 10, 5, [3, 3], 'trapward', '一番星の光から削り出された。', { type: 'sweep', power: 28 }, 1, 3),
  { ...relic('dream-beacon', '夢潮の珊瑚灯', 2, 1, 2, [3, 2], 'lucid', '眠りのレンズを珊瑚灯に収めた、夢を照らす灯。', { type: 'status', status: 'sleep', power: 5, target: 'area' }, 0, 3), atlas: 'forge' },
  { ...relic('astrolabe', '星潮の天測盤', 1, 3, 5, [3, 3], 'ration', '潮に沈んだ空から、一番星の軌跡を拾う。', { type: 'reveal' }, 0, 3), atlas: 'special' },
  { ...relic('orbit-shard', '星環の欠片', 1, 1, 4, [1, 3], 'focus', '守護者に宿った天球儀の一片。星弾を導き、発動すると周囲を鈍らせる。', { type: 'status', status: 'slow', power: 4, target: 'area' }, 0, 2), atlas: 'bossArt' },
  { ...relic('wake-needle', '星脈の針', 0, 2, 0, [2, 0], 'sever', '星の流れを縫い止める古い針。回復役の敵には深く刺さる。', { type: 'status', status: 'slow', power: 5, target: 'enemy' }, 6, 3), atlas: 'tideLoot' },
  { ...relic('ebb-mantle', '返潮の襟飾り', 1, 4, 2, [0, 3], 'deflect', '銀の波が飛び道具を逸らす。発動すると守りを固める。', { type: 'guard', power: 5 }, 3), atlas: 'tideLoot' },
  undertowSigil,
  { ...relic('undertide-comb', '隠潮の櫛', 1, 18, 5, [1, 2], 'mender', '波織りの古クラゲが抱えていた真珠の櫛。濁った潮を敵へ返す。',
    { type: 'status', status: 'poison', power: 6, target: 'area' }, 0, 2), atlas: 'depthsArt', onlyIn: drownedSanctum.id },
  { ...relic('forge-spindle', '貫星の紡ぎ針', 0, 1, 2, [3, 0], 'sever', '星火を針に通し、遠くの星を導く。狙った敵の動きを止めやすい。',
    { type: 'status', status: 'slow', power: 6, target: 'enemy' }, 0, 3), atlas: 'craftArt' },
  { ...relic('forge-mariner', '白潮の航針', 1, 1, 2, [1, 3], 'scout', '鏡を羅針盤に収めると、進むべき道が光る。', { type: 'reveal' }, 0, 4), atlas: 'craftArt' },
  { ...relic('endless-glass', '無窮の砂時計', 0, 20, 4, [1, 1], 'ration', '星の砂は落ち続ける。進むことと戻ることを思い出させる遺物。',
    { type: 'warp', power: 0 }, 0, 3), atlas: 'trialLoot', onlyIn: endlessCorridor.id },
  { ...relic('silent-pearl', '無音の真珠', 1, 9, 3, [1, 2], 'antidote', '静かな祈りを泡に封じた真珠。割れると傷を少しずつ癒やす。',
    { type: 'status', status: 'regen', power: 7, target: 'self' }, 3, 2), atlas: 'trialLoot', onlyIn: silentSanctum.id },
  { ...relic('lunar-lens', '月映の硝子', 1, 6, 4, [1, 3], 'reflect', '月明かりを記憶した硝子。砕けても周囲に夜が残る。',
    { type: 'status', status: 'confuse', power: 5, target: 'area' }, 0, 3), atlas: 'lunarArt', onlyIn: lunarAltar.id },
  { ...relic('night-silk', '夜渡りの耳飾り', 5, 1, 3, [2, 0], 'hurl', '羽根と航針を編んだ耳飾り。夜でも足取りが軽くなる。',
    { type: 'status', status: 'haste', power: 4, target: 'self' }, 0, 3), atlas: 'lunarArt' },
  ...expandedRelics,
  ...bossRewards,
  ...collectionRelics,
  ...finalRelics,
] satisfies Relic[]

function supply(id: string, name: string, art: number, min: number, weight: number,
  label: string, effect: Effect, charges?: number): Supply {
  return { id, name, art, min, weight, label, effect, charges, kind: 'supply' }
}

export const supplies = [
  supply('salve', '小星薬', 0, 1, 16, 'HPを18回復。霊火に投げるとダメージ。', { type: 'heal', power: 18 }),
  supply('tonic', '大星薬', 1, 3, 8, 'HPを35回復。霊火に投げるとダメージ。', { type: 'heal', power: 35 }),
  supply('antidote', '澄潮薬', 2, 1, 7, '状態異常を解除する。', { type: 'cure' }),
  supply('dew', '再生の星薬', 3, 2, 7, '8ターンの再生。', { type: 'status', status: 'regen', power: 8, target: 'self' }),
  supply('fruit', '小星果', 4, 1, 15, '星力を30回復。', { type: 'food', power: 30 }),
  supply('berry', '群星果', 5, 3, 8, '星力を55回復。', { type: 'food', power: 55 }),
  supply('feast', '満星果', 6, 5, 4, '最大星力を10増やし、星力を70回復。', { type: 'feast', power: 70 }),
  supply('home', '帰還の星符', 7, 1, 7, '残りの品と星貨を持ち帰る。', { type: 'return' }),
  supply('upgrade', '研星の星符', 8, 1, 8, '装備した遺物一つを＋1。', { type: 'upgrade' }),
  supply('reveal', '星図の星符', 9, 1, 7, 'この階の地形と罠を発見する。', { type: 'reveal' }),
  supply('sleep', '静月の星符', 10, 2, 8, '周囲の敵を眠らせる。', { type: 'status', status: 'sleep', power: 6, target: 'area' }),
  supply('warp', '渡潮の星符', 11, 1, 8, 'この階の別の部屋に転移する。', { type: 'warp', power: 0 }),
  supply('bolt', '燐光の星弾', 12, 1, 12, '8方向へ飛ぶ攻撃。3発。', { type: 'shot', power: 10 }, 3),
  supply('frost', '氷潮の星弾', 13, 3, 8, '命中した敵を鈍足にする。3発。', { type: 'shot', power: 7, status: 'slow' }, 3),
  supply('fog', '夢霧の星弾', 14, 5, 6, '命中した敵を混乱させる。3発。', { type: 'shot', power: 5, status: 'confuse' }, 3),
  { ...supply('forge-crucible', '星継ぎの星器', 0, 3, 3, '探索中に遺物を合成する。成功すると星器を1個消費。', { type: 'fuse' }), atlas: 'forge' },
  { ...supply('forge-slot', '開枠の星晶', 1, 7, 1, '遺物一つの継承枠を1枠増やす。', { type: 'expand' }), atlas: 'forge' },
  { ...supply('appraisal', '識星の星符', 0, 2, 5, '遺物の正体を見抜き、侵蝕の有無を確認する。', { type: 'appraise' }), atlas: 'ritual' },
  { ...supply('purification', '浄潮の星符', 1, 2, 5, '侵蝕が判明した遺物一つを浄化する。', { type: 'cleanse' }), atlas: 'ritual' },
  { ...supply('calm-sand', '歩調の星砂', 2, 3, 5, '周囲3マスの見えている敵を4ターン鈍足にする。', { type: 'status', status: 'slow', power: 4, target: 'area' }), atlas: 'tideLoot' },
  { ...supply('flare-salt', '潮照らしの灯塩', 3, 12, 4, '周囲2マスの浅瀬を乾かす。乾かせる場所で使用。', { type: 'dry', power: 2 }),
    atlas: 'depthsArt', onlyIn: drownedSanctum.id },
  { ...supply('dawn-tonic', '夜明けの小瓶', 3, 2, 9, '通常HP8回復。毒・混乱・鈍足中はHP16回復し、毒を解除。', { type: 'dawn-heal', power: 8 }),
    atlas: 'lunarArt', onlyIn: lunarAltar.id },
  ...expandedSupplies,
  ...finalSupplies,
] satisfies Supply[]

export const bags = [
  { id: 'satchel', name: '潮帆の鞄', art: 18, min: 1, weight: 4, capacity: 23, kind: 'bag' },
  { id: 'pack', name: '星布の背嚢', art: 19, min: 3, weight: 3, capacity: 25, kind: 'bag' },
  { id: 'trunk', name: '月箱の背嚢', art: 20, min: 6, weight: 2, capacity: 30, kind: 'bag' },
  { id: 'float-sling', name: '浮標の星嚢', art: 2, min: 5, weight: 4, capacity: 22, floatLimit: 12,
    kind: 'bag', atlas: 'depthsArt', onlyIn: drownedSanctum.id },
  { id: 'star-net', name: '星網の鞄', art: 4, min: 4, weight: 3, capacity: 27, kind: 'bag', atlas: 'lunarArt', onlyIn: lunarAltar.id },
  ...expandedBags,
] satisfies Bag[]
export const items: Record<string, ItemDef> = Object.fromEntries([...relics, ...supplies, ...bags].map(def => [def.id, def]))
export const appearsAt = (def: Pick<Loot, 'min' | 'max' | 'onlyIn'>, dungeon: string, depth: number) =>
  depth >= def.min && (def.max === undefined || depth <= def.max) && (!def.onlyIn || def.onlyIn === dungeon)

export const forgeRules = {
  minUpgrade: -9, maxUpgrade: 99, upgradeBase: 1, upgradeStep: 5,
  normalCost: 2, specialCost: 3, maxExpansion: 2,
  crucible: 'forge-crucible', socketStone: 'forge-slot',
} as const
export const legacyForgeRecipes = [
  { pair: ['lantern', 'lens'], result: 'dream-beacon' },
  { pair: ['wake-needle', 'flint'], result: 'forge-spindle' },
  { pair: ['compass', 'mirror'], result: 'forge-mariner' },
  { pair: ['wing', 'forge-mariner'], result: 'night-silk' },
] as const
export const forgeRecipes = [...legacyForgeRecipes, ...collectionRecipes] as const
export const relicRules = {
  erosionDepth: 2, erosionChance: 5, workshopCleanse: 2, partialDivisor: 2,
  appraisal: 'appraisal', purification: 'purification',
} as const

type Trait = 'guard' | 'fast' | 'undead' | 'sleep' | 'degrade' | 'drain' | 'mimic' | 'steal' | 'knock' | 'support' | 'ranged' | 'weft' | 'mirror-shell'
  | 'ranged-slow' | 'weaver' | 'split' | 'swim' | 'steal-item' | 'reef' | 'riposte' | 'veil'
export type EnemyDef = Loot & { hp: number; attack: number; defense: number; xp: number; trait?: Trait; drop: string; hint: string;
  atlas?: 'shopFoes' | 'bossArt' | 'tideFoes' | 'depthsArt' | 'lunarArt' | 'foesTide' | 'foesWeft' | 'foesVeil' | 'bossTide' | 'bossStars' | FinalFoeAtlas;
  habitats?: readonly string[]; contact?: { status: Status; turns: number; chance: number } }
export const tideEnemyRules = {
  support: { every: 3, reach: 3, heal: 5, weakness: 4 },
  ranged: { every: 2, reach: 4, ward: 4 },
  weft: { protectionDivisor: 2, quickEvery: 3 },
  reef: { every: 2, heal: 4 },
  weaver: { every: 3, reach: 2, haste: 3 },
  split: { limit: 2, floorLimit: 10 },
  thief: { itemChance: 15 },
} as const
export const enemyList = [
  { id: 'slime', name: '潮しずく', art: 0, min: 1, weight: 18, hp: 9, attack: 3, defense: 0, xp: 5, drop: 'fruit', hint: '遅い。星果を落とすことがある。' },
  { id: 'crab', name: '鈴殻蟹', art: 1, min: 1, weight: 12, hp: 10, attack: 4, defense: 3, xp: 8, trait: 'guard', drop: 'shield', hint: '硬い殻。星弾や遺物の発動で崩せる。' },
  { id: 'bat', name: '宵羽蝠', art: 2, min: 2, weight: 13, hp: 10, attack: 4, defense: 0, xp: 8, trait: 'fast', drop: 'salve', hint: '時々二回動く。鈍足の星弾が有効。' },
  { id: 'wisp', name: '迷い灯', art: 3, min: 2, weight: 13, hp: 13, attack: 5, defense: 1, xp: 10, trait: 'undead', drop: 'bell', hint: '回復薬を投げるとダメージを受ける。' },
  { id: 'spore', name: '夢胞子', art: 4, min: 3, weight: 12, hp: 15, attack: 5, defense: 1, xp: 12, trait: 'sleep', drop: 'sleep', hint: '胞子で眠らせる。眠りのレンズで防げる。' },
  { id: 'tick', name: '錆歯甲虫', art: 5, min: 4, weight: 12, hp: 19, attack: 6, defense: 2, xp: 15, trait: 'degrade', drop: 'upgrade', hint: '装備した遺物の強化値を下げる。' },
  { id: 'ink', name: '虚潮の墨鬼', art: 6, min: 5, weight: 12, hp: 22, attack: 7, defense: 1, xp: 18, trait: 'drain', drop: 'berry', hint: '星力を吸う。離れて攻撃すると安全。' },
  { id: 'mimic', name: '宝喰い', art: 7, min: 5, weight: 4, hp: 26, attack: 8, defense: 3, xp: 23, trait: 'mimic', drop: 'meteor', hint: '宝箱に擬態し、隣で正体を見せる。' },
  { id: 'thief', name: '影拾い', art: 8, min: 6, weight: 9, hp: 22, attack: 7, defense: 2, xp: 20, trait: 'steal', drop: 'mirror', hint: '星貨を盗むと逃走する。倒せば取り戻せる。' },
  { id: 'armor', name: '星門衛兵', art: 9, min: 7, weight: 11, hp: 32, attack: 10, defense: 4, xp: 28, trait: 'knock', drop: 'whorl', hint: 'ミオを吹き飛ばす。背後の罠に注意。' },
  { id: 'tide-healer', name: '潮縫いクラゲ', art: 0, min: 3, weight: 5, hp: 12, attack: 4, defense: 0, xp: 11, trait: 'support',
    drop: 'calm-sand', hint: '同じ部屋の傷ついた仲間を癒やす。先に倒すか、眠らせて回復を止めよう。', atlas: 'tideFoes' },
  { id: 'needle-fish', name: '針星魚', art: 1, min: 5, weight: 5, hp: 17, attack: 7, defense: 1, xp: 15, trait: 'ranged',
    drop: 'ebb-mantle', hint: '直線上に針を飛ばす。軸をずらすか、壁やほかの敵を間に入れよう。', atlas: 'tideFoes' },
  { id: 'weft-matron', name: '波織りの古クラゲ', art: 0, min: 18, weight: 2, hp: 26, attack: 9, defense: 2, xp: 24, trait: 'weft',
    drop: 'undertide-comb', hint: '浅瀬で傷を軽減し、時々2回動く。鈍足にするか、乾いた足場へ誘い出そう。',
    atlas: 'depthsArt', onlyIn: drownedSanctum.id },
  { id: 'glint-guard', name: '月縁の衛士', art: 2, min: 2, weight: 19, hp: 16, attack: 5, defense: 2, xp: 13, trait: 'mirror-shell',
    drop: 'dawn-tonic', hint: '月鏡の盾で星弾を逸らす。近接、睡眠、投擲で隙を作ろう。', atlas: 'lunarArt', onlyIn: lunarAltar.id },
  ...expandedEnemies,
  ...finalEnemies,
] satisfies EnemyDef[]
const shopEnemies: EnemyDef[] = [
  { id: 'shopkeeper', name: '灯商い', art: 0, min: 3, weight: 0, hp: 32, attack: 10, defense: 4, xp: 35, drop: 'purification',
    hint: '店主。精算を済ませてから店を出る。', atlas: 'shopFoes' },
  { id: 'pursuer', name: '追徴の衛兵', art: 1, min: 3, weight: 0, hp: 38, attack: 14, defense: 5, xp: 38, drop: 'antidote',
    hint: '泥棒を追う衛兵。階段を下りると追跡を振り切る。', atlas: 'shopFoes' },
]
const bossEnemies: EnemyDef[] = [
  { id: 'astral-warden', name: '星環の守護者', art: 0, min: 1, weight: 0, hp: 34, attack: 6, defense: 1, xp: 16,
    drop: 'orbit-shard', hint: 'HPが半分になると予告範囲が変わる。光る床から退き、眠りや星弾で間合いを作る。', atlas: 'bossArt' },
  { id: 'lunar-oracle', name: '月映の神託者', art: 0, min: 6, weight: 0, hp: 42, attack: 7, defense: 2, xp: 25,
    drop: 'lunar-lens', hint: '近づくと退き、十字光を放つ。HP半分以下では自分の周囲2マスに輪を作る。鈍足で退避を抑えられる。', atlas: 'lunarArt' },
]
export const enemies: Record<string, EnemyDef> = Object.fromEntries([...enemyList, ...shopEnemies, ...bossEnemies, ...expandedBosses].map(def => [def.id, def]))

export type TrapDef = Loot & {
  effect: 'damage' | 'sleep' | 'poison' | 'warp' | 'drain' | 'rust' | 'confuse' | 'summon' | 'scatter'
    | 'slow' | 'bounce' | 'quicken' | 'starlace' | 'erode' | 'coin-spill' | 'cloud' | 'scald' | 'exchange' | 'wellspring' | 'pit'
  power: number; chance: number; atlas?: 'trapArt' | 'expeditionTraps'
}
export const trapList = [
  { id: 'spike', name: '古びた針床', art: 8, min: 1, weight: 12, effect: 'damage', power: 7, chance: 66 },
  { id: 'lull', name: 'まどろみの印', art: 9, min: 2, weight: 10, effect: 'sleep', power: 4, chance: 66 },
  { id: 'venom', name: '青毒の噴気孔', art: 10, min: 2, weight: 10, effect: 'poison', power: 5, chance: 66 },
  { id: 'shift', name: '転移紋', art: 11, min: 3, weight: 8, effect: 'warp', power: 0, chance: 66 },
  { id: 'hunger', name: '星喰いの印', art: 12, min: 4, weight: 8, effect: 'drain', power: 16, chance: 66 },
  { id: 'rust-bed', name: '錆潮の床', art: 0, min: 7, weight: 4, effect: 'rust', power: 1, chance: 55, atlas: 'trapArt' },
  { id: 'mist-rune', name: '迷霧の印', art: 1, min: 4, weight: 6, effect: 'confuse', power: 3, chance: 55, atlas: 'trapArt' },
  { id: 'calling-bell', name: '招潮の鐘', art: 2, min: 8, weight: 4, effect: 'summon', power: 1, chance: 50, atlas: 'trapArt' },
  { id: 'spill-rune', name: '散荷の印', art: 3, min: 5, weight: 4, effect: 'scatter', power: 1, chance: 55, atlas: 'trapArt' },
  ...expandedTraps,
] satisfies TrapDef[]
export const traps: Record<string, TrapDef> = Object.fromEntries(trapList.map(def => [def.id, def]))

export type IdentificationMode = 'all' | 'partial' | 'none'
export const dungeonMusic = ['drowned', 'spire', 'abyss', 'endless', 'silent', 'blue-ruins', 'moon-maze', 'astral-sanctum'] as const
export type DungeonMusic = typeof dungeonMusic[number]
export interface Dungeon {
  id: string; name: string; floors: number; carry: boolean; identified: boolean; boss: boolean
  requiresClear?: boolean
  identification?: IdentificationMode
  specialFloors?: readonly SpecialFloorId[]
  unlockAfter?: string
  reward?: { clear: number; first: number }
  bossId?: BossId
  music?: DungeonMusic
  endless?: true
  noNaturalRecovery?: true
}
export const corridor: Dungeon = {
  id: 'star-lantern', name: '星灯の回廊', floors: 10, carry: true, identified: true, identification: 'all', boss: false,
}
export const blueRuins: Dungeon = {
  id: 'blue-ruins', name: '蒼潮の遺跡', floors: 30, carry: true, identified: false, identification: 'partial', boss: false,
  unlockAfter: corridor.id, music: 'blue-ruins',
  specialFloors: ['treasure', 'spring', 'lair', 'forge', 'phantom', 'veil', 'mimics'],
}
export const moonMaze: Dungeon = {
  id: 'moon-maze', name: '月影の迷宮', floors: 30, carry: false, identified: false, identification: 'none', boss: false,
  unlockAfter: blueRuins.id, music: 'moon-maze',
  specialFloors: ['treasure', 'rest', 'lair', 'forge', 'phantom', 'veil', 'erosion', 'mimics'],
}
export const astralSanctum: Dungeon = {
  id: 'astral-sanctum', name: '星環の祭殿', floors: 1, carry: true, identified: true, identification: 'all', boss: true,
  bossId: 'astral-warden', unlockAfter: corridor.id, music: 'astral-sanctum',
}
export const dungeons: readonly Dungeon[] = [corridor, blueRuins, moonMaze, astralSanctum, drownedSanctum,
  primordialSpire, voidAbyss, endlessCorridor, silentSanctum, lunarAltar]
export const dungeonDepthLimit = (dungeon: Dungeon) => dungeon.endless ? Number.MAX_SAFE_INTEGER : dungeon.floors
export const finalFloor = (dungeon: Dungeon, depth: number) => !dungeon.endless && depth === dungeon.floors
export const balance = {
  baseHP: 32, baseAttack: 6, baseDefense: 1, attackGrowth: 1, defenseGrowth: 1,
  initialStars: 100, accuracy: 95, critical: 7,
  bagCapacity: 20, warehouseCapacity: storageRules.initial, returnMin: 5, returnMax: 10,
  starter: ['salve', 'salve', 'fruit', 'home', 'bolt'],
} as const
