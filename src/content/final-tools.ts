import type { Supply } from './content.ts'

export const finalToolAtlases = ['finalToolsField', 'finalToolsDepth'] as const
export type FinalToolAtlas = typeof finalToolAtlases[number]
type Spec = [id: string, name: string, min: number, weight: number, label: string, effect: Supply['effect'], options?:
  { onlyIn?: string; max?: number; charges?: number; onThrow?: Supply['onThrow'] }]

const groups: readonly Spec[][] = [
  [
    ['shelter-cup', '星灯の休息杯', 2, 4, 'HPを8、星力を8回復する。',
      { type: 'mix', effects: [{ type: 'heal', power: 8 }, { type: 'food', power: 8 }] }, { onlyIn: 'star-lantern' }],
    ['bitter-tincture', '霜葉の苦薬', 2, 4, '現在の状態異常を解き、防御を2上げる。',
      { type: 'mix', effects: [{ type: 'cure' }, { type: 'guard', power: 2 }] }, { onlyIn: 'silent-sanctum' }],
    ['tether-fruit', '足結びの金果', 4, 4, '星力を36回復するが、2ターン混乱する。',
      { type: 'mix', effects: [{ type: 'food', power: 36 }, { type: 'status', target: 'self', status: 'confuse', power: 2 }] }, { onlyIn: 'moon-maze' }],
    ['signal-ampoule', '蒼閃の標筒', 3, 4, '近くの罠を発見し、階段の方角と距離を知る。',
      { type: 'mix', effects: [{ type: 'reveal-local', power: 4 }, { type: 'trace' }] }, { onlyIn: 'blue-ruins' }],
    ['dawn-milk', '紅栓の朝乳', 2, 3, 'HPを6回復。毒・混乱・鈍足中は12回復し、毒を解除。投げると霊火の敵に効く。',
      { type: 'dawn-heal', power: 6 }, { onlyIn: 'star-lantern', max: 7 }],
    ['reading-roll', '照覧の巻詞', 8, 2, '手荷物から未識別の遺物を最大2点識別する。',
      { type: 'appraise-pack', power: 2 }, { onlyIn: 'moon-maze' }],
    ['notch-moth', '道切りの蝶札', 7, 3, '離れた部屋へ転移し、移動先の近くの罠を見つける。',
      { type: 'mix', effects: [{ type: 'warp', power: 0 }, { type: 'reveal-local', power: 2 }] }, { onlyIn: 'endless-corridor' }],
    ['sluice-shears', '潮切りの白鋏', 6, 3, '近くの浅瀬を乾かし、発見済みの罠を1つ無効化する。',
      { type: 'mix', effects: [{ type: 'dry', power: 2 }, { type: 'disarm', power: 1 }] }, { onlyIn: 'drowned-sanctum' }],
    ['binding-note', '眠封の紫封筒', 8, 2, '見えている周囲の敵を2ターン眠らせる。',
      { type: 'status', status: 'sleep', target: 'area', power: 2 }, { onlyIn: 'moon-maze' }],
    ['dull-sapphire', '藍欠けの短投針', 10, 3, '投げて当てるとダメージと4ターンの鈍足。手元で使うと隣の敵を短く鈍足にする。',
      { type: 'status', status: 'slow', target: 'enemy', power: 2 }, { onlyIn: 'blue-ruins', onThrow: { status: 'slow', turns: 4, damage: 6 } }],
    ['uncorked-pollen', '青栓の蜜気瓶', 5, 3, '投げて当てると毒と少量のダメージ。手元で使うと近くの敵を混乱させる。',
      { type: 'status', status: 'confuse', target: 'area', power: 2 }, { onlyIn: 'drowned-sanctum', onThrow: { status: 'poison', turns: 5, damage: 2 } }],
    ['folded-ward', '折金の傘符', 11, 3, '短時間防御を5上げるが、2ターン鈍足になる。',
      { type: 'mix', effects: [{ type: 'guard', power: 5 }, { type: 'status', status: 'slow', target: 'self', power: 2 }] }],
    ['hush-shell', '静香の貝粉', 10, 3, '周囲の敵の倍速と再生を解除する。投げると1体を短時間眠らせる。',
      { type: 'snuff' }, { onlyIn: 'silent-sanctum', onThrow: { status: 'sleep', turns: 2, damage: 1 } }],
    ['prescription-wick', '癒し火の灯芯', 12, 3, '4ターン再生し、防御を2上げる。自然回復がない場所でも使える。',
      { type: 'mix', effects: [{ type: 'status', status: 'regen', target: 'self', power: 4 }, { type: 'guard', power: 2 }] }, { onlyIn: 'void-abyss' }],
  ],
  [
    ['tempo-top', '転時の独楽', 15, 2, '3ターン倍速になるが、HPを4消費する。HP4以下では使用できない。',
      { type: 'blood-haste', power: 3 }, { onlyIn: 'primordial-spire' }],
    ['fog-chalk', '透霧の墨杭', 16, 3, '近くの罠を見抜き、周囲の敵の再生と倍速を解く。',
      { type: 'mix', effects: [{ type: 'reveal-local', power: 3 }, { type: 'snuff' }] }, { onlyIn: 'void-abyss' }],
    ['ake-salt', '浅波の包み塩', 13, 3, '浅瀬を乾かす。塩を投げて命中させると敵を4ターン混乱させる。',
      { type: 'dry', power: 4 }, { onlyIn: 'drowned-sanctum', onThrow: { status: 'confuse', turns: 4, damage: 1 } }],
    ['embersilk-vial', '朱汲みの祓い瓶', 20, 2, '装備中の侵蝕遺物1点を解除する。',
      { type: 'purge-worn' }, { onlyIn: 'void-abyss' }],
    ['gear-whet', '白涙の研ぎ瓶', 21, 2, '装備中の負の強化値を持つ遺物を1点、＋0へ戻す。',
      { type: 'restore-worn' }, { onlyIn: 'primordial-spire' }],
    ['impact-pod', '押星の堅実', 18, 3, '隣接する敵を最大3マス押し、罠へ押し込める。',
      { type: 'shove', power: 3 }, { onlyIn: 'endless-corridor' }],
    ['darning-quiver', '縫灯の星弾束', 13, 3, '2発。命中した相手を鈍足にする。',
      { type: 'shot', power: 5, status: 'slow' }, { onlyIn: 'primordial-spire', charges: 2 }],
    ['twilit-tablets', '宵貝の錠紙', 8, 3, '星力を18回復し、2ターン再生する。',
      { type: 'mix', effects: [{ type: 'food', power: 18 }, { type: 'status', status: 'regen', target: 'self', power: 2 }] }, { onlyIn: 'silent-sanctum' }],
    ['draw-pin', '潮添えの糸針', 23, 3, '直線上の敵を最大2マス引き寄せ、途中の罠を踏ませる。',
      { type: 'shove', power: 2, pull: true }, { onlyIn: 'drowned-sanctum' }],
    ['spring-mote', '弾け羽の跳弾', 7, 3, '2発。命中すると小さなダメージを与え、最大2マス押す。',
      { type: 'shot', power: 4, push: 2 }, { onlyIn: 'moon-maze', charges: 2 }],
    ['path-key', '先灯の通し札', 3, 3, 'この階の構造と罠を発見。階段や踏破門の方角と距離を知る。',
      { type: 'mix', effects: [{ type: 'trace' }, { type: 'reveal' }] }, { onlyIn: 'lunar-altar' }],
    ['rest-call', '刻潮の退き笛', 45, 1, '星灯の港に帰還する。追跡・未払いの間は使えない。',
      { type: 'return' }, { onlyIn: 'endless-corridor' }],
  ],
]

export const finalSupplies: Supply[] = groups.flatMap((group, sheet) => group.map(([id, name, min, weight, label, effect, options], art) =>
  ({ kind: 'supply', atlas: finalToolAtlases[sheet], id, name, min, weight, label, effect, art, ...options })))
