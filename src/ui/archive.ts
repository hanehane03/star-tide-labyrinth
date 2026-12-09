import { abilityNames, dungeons, enemies, forgeRecipes, items, rarities, relics, statusNames, traps, type Bag, type EnemyDef, type Relic, type Supply } from '../content/content.ts'
import { describeTactic } from '../content/relic-tactics.ts'
import { bosses } from '../content/bosses.ts'
import { specialFloors } from '../content/special-floors.ts'
import { describeResonance, resonances } from '../content/resonances.ts'
import { readableCodex, terrain, type TerrainId } from '../core/codex.ts'
import { totalKills } from '../core/adventure.ts'
import type { Home } from '../core/model.ts'
import { enemyIcon, icon, itemIcon } from './art.ts'
import { describeBag, describeEffect } from './effects.ts'
import { conditionNotes } from '../content/conditions.ts'

export const archiveTabs = { relic: '遺物', enemy: '敵', resonance: '共鳴', fusion: '合成', item: '道具', exploration: '探索' } as const
export type ArchiveTab = keyof typeof archiveTabs

function entry(title: string, body: string, image = '', summary = '') {
  return `<details class="archive-entry" name="archive-entry"><summary>${image}<span><strong>${title}</strong>${summary ? `<small>${summary}</small>` : ''}</span></summary>
    <div class="archive-entry-body">${body}</div></details>`
}

const category = (def: Relic) => def.attack === def.defense ? '能力向き' : def.attack > def.defense ? '攻撃向き' : '防御向き'
const trapHints = { damage: '踏むと傷を負う。', sleep: '眠りで行動できなくなる。', poison: '毒で時間とともにHPを失う。',
  warp: '離れた部屋へ転移する。', drain: '残りの星力を奪う。', rust: '装備した遺物を劣化させる。',
  confuse: '移動がままならなくなる。', summon: '近くへ魔物を呼び寄せる。',
  scatter: '装備・保護していない手荷物が周囲に散らばる。',
  slow: '動きが鈍くなる。', bounce: '足元から弾かれる。', quicken: '周囲の魔物に倍速を与える。',
  starlace: '星力を吸い、動きを鈍らせる。', erode: '装備していない遺物を侵蝕する。',
  'coin-spill': '星貨が床に落ちる。拾い直せる。', cloud: '隣のマスにも毒の霧が広がる。',
  scald: '熱で傷を負い、周囲の浅瀬が乾く。', exchange: 'ミオと隣の魔物の位置が入れ替わる。',
  wellspring: '周囲の床が浅瀬になる。', pit: '下の階へ落ちる。最終階や未精算時は落下しない。' } as const
const enemyAbilities: Record<NonNullable<EnemyDef['trait']>, string> = {
  guard: '硬い殻でダメージを抑える',
  fast: 'ときどき2回行動する',
  undead: '回復薬の投擲でダメージを受ける',
  sleep: '攻撃で眠らせる',
  degrade: '装備中の遺物を劣化させる',
  drain: '攻撃で星力を吸う',
  mimic: '宝箱に擬態し、隣接すると正体を見せる',
  steal: '星貨を盗んで逃げる',
  knock: '攻撃でミオを吹き飛ばす',
  support: '同じ部屋の傷ついた仲間を回復する',
  ranged: '一直線に飛び針を放つ',
  weft: '浅瀬で被ダメージを抑え、ときどき2回行動する',
  'mirror-shell': '眠りや混乱中を除き、星弾のダメージを半減する',
  'ranged-slow': '直線上の対象へ冷気を放ち、鈍足にする',
  weaver: '近くの仲間を倍速にする',
  split: '倒されると星砂の子が現れる',
  swim: '浅瀬へ移動し、水上でときどき2回行動する',
  'steal-item': '手荷物を1個盗んで逃げる。倒せば奪われた個体を取り戻せる',
  reef: '浅瀬にいる傷ついた仲間を回復する',
  veil: '遠くでは姿を隠す。近距離・被弾・状態異常で姿を現す',
  riposte: '隣接してからの打撃を返す。睡眠・混乱・鈍足では反撃できない',
}

function floorRanges(floors: number[]) {
  const ranges: { first: number; last: number }[] = []
  for (const floor of [...floors].sort((a, b) => a - b)) {
    const range = ranges.at(-1)
    if (range && range.last + 1 === floor) range.last = floor
    else ranges.push({ first: floor, last: floor })
  }
  return ranges.map(({ first, last }) => first === last ? `${first}F` : `${first}〜${last}F`).join('、')
}

function enemyEntry(def: EnemyDef, count: number, places: Record<string, number[]> | undefined) {
  const ability = def.trait ? enemyAbilities[def.trait] :
    Object.hasOwn(bosses, def.id) ? '体力に応じて予告付きの攻撃を使い分ける' :
    def.id === 'pursuer' ? '盗みを働いたミオを追跡する' :
    def.id === 'shopkeeper' ? '盗みや攻撃を受けると敵対する' : 'なし'
  const advice = def.trait ? def.hint.split('。').slice(1).join('。') : def.hint
  const names = Object.entries(places ?? {}).filter(([, floors]) => floors.length).map(([id, floors]) =>
    `<li>${dungeons.find(dungeon => dungeon.id === id)?.name ?? '検証ダンジョン'} ${floorRanges(floors)}</li>`)
  const locations = names.length ? `<ul class="enemy-places">${names.join('')}</ul>` : '<p>出現場所は未記録です。</p>'
  const contact = def.contact ? `攻撃で${statusNames[def.contact.status]}を与える` : ''
  return entry(def.name, `<p>特殊能力　${[ability === 'なし' && contact ? '' : ability, contact].filter(Boolean).join('。')}</p>${advice ? `<p>${advice}</p>` : ''}
    <p>HP ${def.hp} · 攻撃 ${def.attack} · 防御 ${def.defense}</p>
    <strong>討伐を記録した場所</strong>${locations}`, enemyIcon(def), `討伐 ${count}`)
}

export function archiveView(home: Home, tab: ArchiveTab) {
  const book = readableCodex(home)
  const tabs = Object.entries(archiveTabs).map(([id, label]) =>
    `<button data-cmd="archive:${id}" type="button" aria-pressed="${tab === id}" class="${tab === id ? 'primary' : ''}">${label}</button>`).join('')
  let content = ''
  if (tab === 'relic') {
    const visible = relics.filter(def => def.rarity < 5 || book.items[def.id])
    const subtotal = (matches: readonly Relic[]) => `${matches.filter(def => book.items[def.id]?.returned).length} / ${matches.length}`
    const rates = [...rarities.map((label, i) => [label, visible.filter(def => def.rarity === i)] as const),
      ...['攻撃向き', '防御向き', '能力向き'].map(label => [label, visible.filter(def => category(def) === label)] as const)]
    content = `<div class="sheet-summary"><span>持ち帰り</span><strong>${subtotal(visible)}</strong></div>
      <details class="archive-entry"><summary>分類別の持ち帰り数</summary><div class="archive-entry-body">
      ${rates.filter(([, values]) => values.length).map(([label, values]) => `<div class="stat-row"><span>${label}</span><strong>${subtotal(values)}</strong></div>`).join('')}</div></details>`
    content += visible.filter(def => book.items[def.id]).map(def => {
      const found = book.items[def.id]
      const state = [found.used ? '使用' : '発見', ...(found.returned ? ['持ち帰り済み'] : [])].join(' · ')
      return entry(def.name, `<p>${def.lore}</p><p>${rarities[def.rarity]} · ${category(def)} · 攻撃 ${def.attack} / 防御 ${def.defense}</p>
        <p>累計入手 ${found.count} · 最高強化値 ${found.highest >= 0 ? '+' : ''}${found.highest}</p>
        ${found.used ? `<p>固有能力　${abilityNames[def.passive]}</p>${def.tactic ? `<p>追加効果　${describeTactic(def.tactic)}</p>` : ''}
          ${def.strikeStars ? `<p>攻撃枠で近接攻撃を当てるたび星力${def.strikeStars}。</p>` : ''}
          ${def.resists?.length ? `<p>装備中は${def.resists.map(status => statusNames[status]).join('・')}を防ぐ。</p>` : ''}<p>発動　${describeEffect(def.effect)}</p>`
          : '<p>使用すると能力が記録されます。</p>'}`, itemIcon(def), state)
    }).join('')
  } else if (tab === 'enemy') {
    const rows = Object.entries(book.enemies).filter(([id, count]) => count > 0 && Object.hasOwn(enemies, id))
      .map(([id, count]) => enemyEntry(enemies[id], count, book.enemyPlaces?.[id])).join('')
    content = rows ? `<div class="sheet-summary"><span>累計討伐</span><strong>${totalKills(home)} 体</strong></div>${rows}` : ''
  } else if (tab === 'resonance') {
    content = resonances.filter(recipe => home.resonances?.includes(recipe.id)).map(recipe =>
      entry(recipe.name, `<p>${describeResonance(recipe)}</p><p>${recipe.relics.map(id => items[id].name).join(' ＋ ')}</p>`, '', '発見済み')).join('')
  } else if (tab === 'fusion') {
    content = forgeRecipes.filter(recipe => book.fusions?.includes(recipe.result)).map(recipe => {
      const relic = items[recipe.result] as Relic
      return entry(relic.name, `<p>${recipe.pair.map(id => items[id].name).join(' ＋ ')}</p>
        <p>攻撃 ${relic.attack} / 防御 ${relic.defense} · 継承枠 ${relic.sockets}</p>
        <p>固有能力　${abilityNames[relic.passive]}</p>${relic.tactic ? `<p>${describeTactic(relic.tactic)}</p>` : ''}
        <p>発動　${describeEffect(relic.effect)}</p>`, itemIcon(relic), '発見済み')
    }).join('')
  } else if (tab === 'item') {
    content = Object.values(items).filter((def): def is Bag | Supply => def.kind !== 'relic' && !!book.items[def.id]).map(def =>
      entry(def.name, `<p>${def.kind === 'supply' ? def.label : describeBag(def)}</p>`, itemIcon(def),
        `入手 ${book.items[def.id].count}${book.items[def.id].used ? ' ・ 使用済み' : ''}`)).join('')
  } else {
    content = book.traps.map(id => entry(traps[id].name, `<p>${trapHints[traps[id].effect]}</p>`, icon(traps[id].atlas ?? 'tiles', traps[id].art))).join('')
    content += book.terrain.map((id: TerrainId) => entry(terrain[id][0], `<p>${terrain[id][1]}</p>`)).join('')
    content += (home.exploration?.floors ?? []).map(id => entry(specialFloors[id].name, `<p>${specialFloors[id].hint}</p>`)).join('')
    content += (book.conditions ?? []).filter(id => Object.hasOwn(conditionNotes, id)).map(id =>
      entry(statusNames[id], `<p>${conditionNotes[id as keyof typeof conditionNotes]}</p>`)).join('')
    if (home.exploration?.secretRooms) content += `<p>隠し部屋の発見 ${home.exploration.secretRooms} 回</p>`
  }
  return `<nav class="button-row archive-tabs" aria-label="図鑑の種類">${tabs}</nav>
    <div class="archive-list">${content || '<p class="muted">探索で発見すると、ここに記録されます。</p>'}</div>`
}
