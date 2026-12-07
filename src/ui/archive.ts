import { abilityNames, enemies, items, rarities, relics, traps, type Bag, type Relic, type Supply } from '../content/content.ts'
import { specialFloors } from '../content/special-floors.ts'
import { describeResonance, resonances } from '../content/resonances.ts'
import { readableCodex, terrain, type TerrainId } from '../core/codex.ts'
import type { Home } from '../core/model.ts'
import { enemyIcon, icon, itemIcon } from './art.ts'
import { describeEffect } from './effects.ts'

export const archiveTabs = { relic: '遺物', enemy: '敵', resonance: '共鳴', item: '道具', exploration: '探索' } as const
export type ArchiveTab = keyof typeof archiveTabs

function entry(title: string, body: string, image = '', summary = '') {
  return `<details class="archive-entry" name="archive-entry"><summary>${image}<span><strong>${title}</strong>${summary ? `<small>${summary}</small>` : ''}</span></summary>
    <div class="archive-entry-body">${body}</div></details>`
}

const category = (def: Relic) => def.attack === def.defense ? '能力向き' : def.attack > def.defense ? '攻撃向き' : '防御向き'
const trapHints = { damage: '踏むと傷を負う。', sleep: '眠りで行動できなくなる。', poison: '毒で時間とともにHPを失う。',
  warp: '離れた部屋へ転移する。', drain: '残りの星力を奪う。' } as const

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
        ${found.used ? `<p>固有能力　${abilityNames[def.passive]}</p><p>発動　${describeEffect(def.effect)}</p>`
          : '<p>使用すると能力が記録されます。</p>'}`, itemIcon(def), state)
    }).join('')
  } else if (tab === 'enemy') {
    content = Object.entries(book.enemies).filter(([id]) => Object.hasOwn(enemies, id)).map(([id, count]) => {
      const def = enemies[id]
      return entry(def.name, `<p>${def.hint}</p><p>HP ${def.hp} · 攻撃 ${def.attack} · 防御 ${def.defense}</p>`, enemyIcon(def), `討伐 ${count}`)
    }).join('')
  } else if (tab === 'resonance') {
    content = resonances.filter(recipe => home.resonances?.includes(recipe.id)).map(recipe =>
      entry(recipe.name, `<p>${describeResonance(recipe)}</p><p>${recipe.relics.map(id => items[id].name).join(' ＋ ')}</p>`, '', '発見済み')).join('')
  } else if (tab === 'item') {
    content = Object.values(items).filter((def): def is Bag | Supply => def.kind !== 'relic' && !!book.items[def.id]).map(def =>
      entry(def.name, `<p>${def.kind === 'supply' ? def.label : `収納上限 ${def.capacity} 枠`}</p>`, itemIcon(def), `入手 ${book.items[def.id].count}`)).join('')
  } else {
    content = book.traps.map(id => entry(traps[id].name, `<p>${trapHints[traps[id].effect]}</p>`, icon('tiles', traps[id].art))).join('')
    content += book.terrain.map((id: TerrainId) => entry(terrain[id][0], `<p>${terrain[id][1]}</p>`)).join('')
    content += (home.exploration?.floors ?? []).map(id => entry(specialFloors[id].name, `<p>${specialFloors[id].hint}</p>`)).join('')
    if (home.exploration?.secretRooms) content += `<p>隠し部屋の発見 ${home.exploration.secretRooms} 回</p>`
  }
  return `<nav class="button-row archive-tabs" aria-label="図鑑の種類">${tabs}</nav>
    <div class="archive-list">${content || '<p class="muted">探索で発見すると、ここに記録されます。</p>'}</div>`
}
