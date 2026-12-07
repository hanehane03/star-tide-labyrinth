import type { Home } from '../core/model.ts'
import { art, icon } from './art.ts'
import starGate from '../assets/rooms/star-gate.webp?url'
import vault from '../assets/rooms/vault.webp?url'
import forge from '../assets/rooms/forge.webp?url'
import shop from '../assets/rooms/shop.webp?url'
import archive from '../assets/rooms/archive.webp?url'
import monument from '../assets/rooms/monument.webp?url'
import mioRoom from '../assets/rooms/mio-room.webp?url'

export const harborName = '星灯の港'
export const facilities = [
  { id: 'star-gate', name: '星門', x: 49, y: 30, art: 0, interior: starGate },
  { id: 'vault', name: '遺物倉庫', x: 76, y: 42, art: 1, interior: vault },
  { id: 'forge', name: '星の工房', x: 24, y: 42, art: 2, interior: forge, planned: '強化・合成・侵蝕解除' },
  { id: 'shop', name: '道具屋', x: 76, y: 61.5, art: 3, interior: shop, planned: '道具の購入・売却' },
  { id: 'archive', name: '星の書庫', x: 24, y: 61.5, art: 4, interior: archive, planned: '図鑑閲覧' },
  { id: 'monument', name: '記憶の碑', x: 24, y: 81, art: 5, interior: monument, planned: '実績・称号・冒険記録' },
  { id: 'mio-room', name: 'ミオの部屋', x: 76, y: 81, art: 6, interior: mioRoom, planned: '外見変更・BGM鑑賞' },
] as const
export type Facility = typeof facilities[number]

function receipt(report: Home['last']) {
  if (!report) return ''
  const [headline, detail] = {
    clear: ['回廊を踏破', `星片 ＋${report.shards} ・ 持ち帰り ${report.items}点`],
    return: ['星門へ帰還', `持ち帰り ${report.items}点 ・ 星貨 ＋${report.gold}`],
    death: ['探索は途絶えた', `${report.depth}F ・ 所持品と星貨を失った`],
  }[report.outcome]
  return `<aside class="result ${report.outcome}"><strong>${headline}</strong><span>${detail}</span></aside>`
}

export function harborView(home: Home, slot: number, returned = false) {
  return `<section class="harbor${returned ? ' arrival' : ''}" aria-label="拠点">
    <header class="harbor-header">
      <button type="button" class="utility" data-cmd="title">タイトル</button>
      <h1>${harborName}</h1>
      <button type="button" class="utility" data-cmd="settings">設定</button>
    </header>
    <div class="harbor-status">
      <button type="button" class="harbor-bag" data-cmd="bag">${icon('facilities', 1)}<span>手荷物</span><small>${home.carry.length}</small></button>
      <div class="harbor-currencies">
        <span><i class="shard" aria-hidden="true"></i><strong>${home.shards}</strong><small>星片</small></span>
        <span>${icon('supplies', 15)}<strong>${home.gold}</strong><small>星貨</small></span>
      </div>
    </div>
    <section class="harbor-map" aria-label="拠点の施設" style="--plaza:url('${art.harborPlaza}')">
      <div class="harbor-mio" aria-hidden="true">${icon('walk', 0)}</div>
      ${facilities.map(facility => `<button type="button" class="harbor-building ${facility.id}" data-cmd="facility:${facility.id}"
        style="--left:${facility.x}%;--top:${facility.y}%">
        ${icon('harborFacilities', facility.art)}<span>${facility.name}</span>
      </button>`).join('')}
    </section>
    ${receipt(home.last)}
    <footer><span>セーブ ${slot}</span><span data-save role="status"></span></footer>
  </section>`
}

export function facilityView(facility: Facility, arrival: boolean) {
  const actions = facility.id === 'star-gate'
    ? '<button type="button" class="primary" data-cmd="choose-dungeon">ダンジョンを選ぶ</button>'
    : facility.id === 'vault'
      ? `<button type="button" class="primary" data-cmd="warehouse">預ける</button>
         <button type="button" data-cmd="withdraw-list">取り出す</button>
         <button type="button" data-cmd="bag">手荷物の整理</button>`
      : `<p class="room-planned"><span>${facility.planned}</span><strong>準備中</strong></p>`
  return `<section class="facility-room${arrival ? ' arrival' : ''}" aria-labelledby="facility-title">
    <header class="facility-header">
      <button type="button" class="utility" data-cmd="harbor-map"><span aria-hidden="true">‹</span> 広場へ</button>
      <h1 id="facility-title" tabindex="-1">${facility.name}</h1>
    </header>
    <div class="room-picture"><img src="${facility.interior}" width="576" height="768" alt="" decoding="async" fetchpriority="high"></div>
    <div class="room-actions">${actions}</div>
    <footer><span>${harborName}</span><span data-save role="status"></span></footer>
  </section>`
}
