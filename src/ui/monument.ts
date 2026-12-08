import { dungeons } from '../content/content.ts'
import { achievements, currentTitle, fallLabel, hasAchievement, highestUpgrade, readJournal, totalKills } from '../core/adventure.ts'
import type { Home, Outcome } from '../core/model.ts'
import medal from '../assets/achievement.webp?url'

export const monumentTabs = { records: '記録', achievements: '実績', titles: '称号' } as const
export type MonumentTab = keyof typeof monumentTabs

const outcomes: Record<Outcome, string> = { clear: '踏破', return: '途中帰還', death: '死亡' }
const place = (id: string) => dungeons.find(def => def.id === id)?.name ?? '検証ダンジョン'

function duration(time: number) {
  const seconds = Math.floor(time / 1000)
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}分${seconds % 60}秒` : `${Math.floor(minutes / 60)}時間${minutes % 60}分`
}

function records(home: Home) {
  const book = readJournal(home)
  const all = Object.entries(book.dungeons)
  const stats = `<div class="stat-grid">
    <div>挑戦 <strong>${all.reduce((sum, [, entry]) => sum + entry.attempts, 0)}</strong></div>
    <div>踏破 <strong>${book.outcomes.clear}</strong></div>
    <div>途中帰還 <strong>${book.outcomes.return}</strong></div>
    <div>死亡 <strong>${book.outcomes.death}</strong></div>
    <div>討伐 <strong>${totalKills(home)}</strong></div>
    <div>累計星片 <strong>${book.shards}</strong></div>
    <div>最高強化 <strong>＋${highestUpgrade(home)}</strong></div>
    <div>探索時間 <strong>${duration(book.milliseconds)}</strong></div>
    </div>`
  const perDungeon = all.map(([id, entry]) => `<div class="stat-row"><span>${place(id)}</span><strong>${entry.depth}F${entry.bestTurns !== undefined ? ` · 最短 ${entry.bestTurns}T` : ''}</strong></div>`).join('')
  const history = book.history.map(entry => `<article class="archive-entry adventure-row">
    <strong>${outcomes[entry.outcome]} · ${place(entry.dungeon)}</strong>
    <small>${entry.depth}F · ${entry.turn}T · ${entry.outcome === 'death' ? `死因 ${fallLabel(entry.cause)}` : `持ち帰り ${entry.items}点`}</small></article>`).join('')
  const legacy = home.last ? `<p>前の探索は${outcomes[home.last.outcome]} · ${home.last.depth}F · ${home.last.turn}T</p>` : '<p>冒険の記録はまだありません。</p>'
  return `${stats}${perDungeon}<h3>冒険履歴</h3><div class="archive-list">${history || legacy}</div>`
}

export function monumentView(home: Home, tab: MonumentTab) {
  const nav = Object.entries(monumentTabs).map(([id, label]) =>
    `<button type="button" data-cmd="monument:${id}" aria-pressed="${id === tab}" class="${id === tab ? 'primary' : ''}">${label}</button>`).join('')
  const visible = achievements.filter(entry => !entry.hidden || hasAchievement(home, entry))
  const current = currentTitle(home)
  const icon = `<img src="${medal}" class="achievement-icon" alt="" width="32" height="32">`
  let content = ''
  if (tab === 'records') content = records(home)
  else if (tab === 'achievements') {
    const earned = visible.filter(entry => hasAchievement(home, entry)).length
    content = `<div class="sheet-summary"><span>達成した実績</span><strong>${earned} / ${visible.length}</strong></div>
      <div class="archive-list">${visible.map(entry => {
        const done = hasAchievement(home, entry)
        return `<article class="archive-entry adventure-row"><div class="stat-row">${done ? icon : ''}
          <div><strong>${entry.title}</strong><small>${entry.hint}</small></div>
          <small>${done ? '達成' : '未達成'}</small></div></article>`
      }).join('')}</div>`
  } else {
    content = `<p>現在の称号　<strong>${current ?? 'なし'}</strong></p><div class="archive-list">
      ${visible.filter(entry => hasAchievement(home, entry)).map(entry => `<button type="button" class="item-row" data-cmd="set-title:${entry.id}"
        ${current === entry.title ? 'disabled' : ''}>${icon}<span class="row-name">${entry.title}</span></button>`).join('') || '<p>実績を達成すると称号を選べます。</p>'}
      ${current ? '<button type="button" data-cmd="set-title:">称号を外す</button>' : ''}</div>`
  }
  return `<nav class="button-row archive-tabs" aria-label="記憶の碑の項目">${nav}</nav>${content}`
}
