import type { Home } from '../core/model.ts'
import { facilitySites, roomExit, rooms } from '../world/harbor.ts'
import { art, icon, walkAtlas } from './art.ts'
import type { Costume } from '../core/wardrobe.ts'
import { position } from './harbor-walk.ts'
import starGate from '../assets/rooms/star-gate.webp?url'
import vault from '../assets/rooms/vault.webp?url'
import forge from '../assets/rooms/forge.webp?url'
import shop from '../assets/rooms/shop.webp?url'
import archive from '../assets/rooms/archive.webp?url'
import monument from '../assets/rooms/monument.webp?url'
import mioRoom from '../assets/rooms/mio-room.webp?url'

export const harborName = '星灯の港'
const interiors = { 'star-gate': starGate, vault, forge, shop, archive, monument, 'mio-room': mioRoom }
export const facilities = facilitySites.map(site => ({ ...site, interior: interiors[site.id] }))
export type Facility = typeof facilities[number] & { requiresClear?: boolean }

function fieldArt(src: string, width: number, height: number) {
  return `<img class="field-art" src="${src}" width="${width}" height="${height}" alt="" draggable="false" fetchpriority="high">
    <i class="field-target" aria-hidden="true" hidden></i>
    <i class="field-mio" aria-hidden="true"></i>`
}

function receipt(report: Home['last']) {
  if (!report) return ''
  const [headline, detail] = {
    clear: ['回廊を踏破', `星片 ＋${report.shards} ・ 持ち帰り ${report.items}点`],
    return: ['星門へ帰還', `持ち帰り ${report.items}点 ・ 星貨 ＋${report.gold}`],
    death: ['探索は途絶えた', `${report.depth}F ・ 所持品と星貨を失った`],
  }[report.outcome]
  return `<aside class="result ${report.outcome}"><strong>${headline}</strong><span>${detail}</span></aside>`
}

export function harborView(home: Home, slot: number, allowed: (site: Facility) => boolean, returned = false) {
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
    <section class="harbor-map" aria-label="拠点の施設">
      <div class="field-stage" style="--mio:url('${art[walkAtlas(home.costume)]}')">
        ${fieldArt(art.harborPlaza, 768, 1024)}
        ${facilities.map(facility => `<button type="button" class="harbor-building ${facility.id}" data-cmd="facility:${facility.id}" ${allowed(facility) ? '' : 'disabled'}
          style="--left:${facility.x}%;--top:${facility.y}%;z-index:${rooms[facility.id].door.y + 1}">
          ${icon('harborFacilities', facility.art)}<span>${facility.name}</span>
        </button>`).join('')}
      </div>
    </section>
    ${receipt(home.last)}
    <div data-reaction role="status"></div>
    <footer><span>セーブ ${slot}</span><span data-save role="status"></span></footer>
  </section>`
}

export function facilityView(facility: Facility, arrival: boolean, costume?: Costume) {
  const room = rooms[facility.id]
  const actions = facility.id === 'star-gate'
    ? '<button type="button" class="primary" data-cmd="choose-dungeon">ダンジョンを選ぶ</button>'
    : facility.id === 'vault'
      ? `<button type="button" class="primary" data-cmd="warehouse">預ける</button>
         <button type="button" data-cmd="withdraw-list">取り出す</button>
         <button type="button" data-cmd="bag">手荷物の整理</button>`
      : facility.id === 'forge'
        ? '<button type="button" class="primary" data-cmd="forge">作業台を使う</button>'
        : facility.id === 'shop'
          ? '<button type="button" class="primary" data-cmd="harbor-shop">取引する</button>'
          : facility.id === 'archive'
            ? '<button type="button" class="primary" data-cmd="archive">図鑑を読む</button>'
            : facility.id === 'monument'
              ? '<button type="button" class="primary" data-cmd="monument">冒険記録を見る</button>'
              : '<button type="button" class="primary" data-cmd="mio-room">外見・BGM</button>'
  return `<section class="facility-room${arrival ? ' arrival' : ''}" aria-labelledby="facility-title">
    <header class="facility-header">
      <button type="button" class="utility" data-cmd="harbor-map"><span aria-hidden="true">‹</span> 広場へ</button>
      <h1 id="facility-title" tabindex="-1">${facility.name}</h1>
    </header>
    <section class="room-picture" aria-label="${facility.name}の室内">
      <div class="field-stage" style="--mio:url('${art[walkAtlas(costume)]}')">
        ${fieldArt(facility.interior, 576, 768)}
        <button type="button" class="field-prompt" data-cmd="station" style="${position(room.fixture)}"><span>${room.label}</span></button>
        <button type="button" class="field-prompt field-exit" data-cmd="harbor-map" style="${position(roomExit)}" aria-label="出口から広場へ"><span>出口</span></button>
      </div>
    </section>
    <p class="room-guide">床をタップして移動</p>
    <div class="room-actions" hidden>${actions}</div>
    <div data-reaction role="status"></div>
    <footer><span>${harborName}</span><span data-save role="status"></span></footer>
  </section>`
}
