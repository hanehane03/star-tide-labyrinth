import './ui/style.css'
import { abilityNames, balance, corridor, dungeons, enemies, finalFloor, forgeRules, items, rarities, relicRules, statusNames, traps, type Ability } from './content/content.ts'
import { slots, slotNames, type Action, type ForgeRequest, type Item, type Point, type Profile, type Run, type Slot, type TrapEvent } from './core/model.ts'
import type { CombatEvent } from './core/combat.ts'
import { canAccess, capacity, changeGear, newProfile, start, transfer, transferItems } from './core/profile.ts'
import { applyAction, canShoveTarget, meleeTarget, pressure, stats } from './core/turn.ts'
import { applyForge, fusionOptions, previewForge, sockets } from './core/forge.ts'
import { bound, isUnknown, knownErosion, relicName, revealRelic } from './core/relic-state.ts'
import { activeResonances, recordResonances } from './core/resonance.ts'
import { enemyVisible } from './core/perception.ts'
import { canApproach, inactiveTurns } from './core/conditions.ts'
import { harborPurchase, harborSale, harborStock, salePrice, shopSale } from './core/shop.ts'
import { isNeutralKeeper, leavingWithDebt, shopBlocksReturn, shopDebt, shopOpen, shopWanted, unpaidPrice } from './core/dungeon-shop.ts'
import { specialFloors } from './content/special-floors.ts'
import { resolveFloorBalance } from './content/dungeon-balance.ts'
import { bossMoves } from './content/bosses.ts'
import { sealClosed } from './core/boss.ts'
import { shallowAt } from './world/flood.ts'
import { describeResonance, resonances, type Resonance } from './content/resonances.ts'
import resonanceArt from './assets/resonance.webp?url'
import { Conflict, debugProfile, decode, load, openStore, save, slotCount, type Snapshot } from './save/store.ts'
import { add, canStep, directions, distance, index, offset, safePath, same, walkable } from './world/grid.ts'
import { plaza, plazaStart, roomExit, rooms, roomStart } from './world/harbor.ts'
import { Soundtrack, tracks, type MusicScene } from './audio/music.ts'
import type { createBoard } from './ui/board.ts'
import { inspectable, miniMap, standingOnLoot } from './ui/board-context.ts'
import { combatPlayback, impactTime, type CombatPlayback } from './ui/combat-playback.ts'
import { art, dialogueAtlas, enemyIcon, icon, itemIcon, visibleItemIcon } from './ui/art.ts'
import { facilities, facilityView, harborName, harborView, type Facility } from './ui/harbor.ts'
import { HarborWalk } from './ui/harbor-walk.ts'
import { archiveTabs, archiveView, type ArchiveTab } from './ui/archive.ts'
import { catalogueItem } from './core/codex.ts'
import { describeBag, describeEffect } from './ui/effects.ts'
import { chooseTitle, currentTitle, journalRules, recordAchievements } from './core/adventure.ts'
import { monumentTabs, monumentView, type MonumentTab } from './ui/monument.ts'
import { costumes, wear, type Costume } from './core/wardrobe.ts'
import { mioRoomView } from './ui/mio-room.ts'
import { train, trainingOffer, trainingRules, trainingStats, type TrainingStat } from './core/training.ts'
import { bankAmount, bankLimit, moveGold, type BankMode } from './core/bank.ts'
import { bankPanel, bankSteps, bankView, updateBank } from './ui/bank.ts'
import thirdParty from './assets/third-party.txt?raw'
import type { DebugAction } from './debug/actions.ts'
import type { Panel } from './debug/panel.ts'
import { combatDetail, explorationReactions, type MioReaction } from './ui/reactions.ts'
import { expandStorage, stackItems, storageCapacity, storageQuote, usedSlots } from './core/storage.ts'
import { filterVault, storageFamily, vaultOptions, type VaultQuery } from './ui/storage-view.ts'
import { item } from './world/generate.ts'
import { describeTactic } from './content/relic-tactics.ts'
import { returnSlots } from './core/relic-tactics.ts'

const app = document.querySelector<HTMLElement>('#app')!
document.body.style.setProperty('--nebula', `url('${art.nebula}')`)
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!
const sound = new Soundtrack()
const harborWalk = new HarborWalk()
const boardHost = document.createElement('div')
const debug = __DEBUG_TOOLS__ ? await import('./debug/panel.ts') : undefined
boardHost.className = 'board-host'
const arrows = ['↓', '↘', '→', '↗', '↑', '↖', '←', '↙']
const labels = ['南', '南東', '東', '北東', '北', '北西', '西', '南西']
const asciiPad = [5, 4, 3, 6, -1, 2, 7, 0, 1]
const esc = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const button = (name: string, command: string, classes = '', disabled = false) =>
  `<button type="button" data-cmd="${command}" class="${classes}" ${disabled ? 'disabled' : ''}>${name}</button>`

let profile = newProfile()
let db: IDBDatabase | undefined
let revision = 0
let currentSlot = 1
let debugMode = false
let debugPanel: Panel = 'wallet'
let normalSlot = 1
let normalAtHarbor = false
let busy = true
let selected: number | undefined
let lastMode = ''
let harborEntered = false
let facility: Facility | undefined
let lastFacility: Facility | undefined
let updateBoard: ReturnType<typeof createBoard> | undefined
let loadingBoard = false
let travel: Point[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let aim: { uid: number; type: 'throw' | 'shot' } | undefined
let sheetKind = ''
type ForgeDraft = { mode: ForgeRequest['type']; tool?: number; base?: number; material?: number; inherit: Ability[] }
let forgeDraft: ForgeDraft | undefined
let notice = ''
let storageStatus = 'セーブを確認中'
let flash: Action['type'] | undefined
let playback: CombatPlayback | undefined
let deathView: Run | undefined
let sleepTimer: ReturnType<typeof setTimeout> | undefined
let advancingSleep = false
let discoveryBanner: HTMLElement | undefined
let reaction: MioReaction | undefined
let relatedDialogue: string[] = []
let lastTurnDetail = ''
let sleepSaveFailed = false
let activeRunTime: number | undefined
let previewMusic: MusicScene | undefined
const shopSlots = slots.filter(slot => slot !== 'bag')
const screen = () => profile.run || deathView ? 'dungeon' : harborEntered ? 'harbor' : 'title'
const syncMusic = () => {
  const run = profile.run
  const boss = run?.floor.boss?.id
  const bossMusic = boss === 'lunar-oracle' ? 'lunar-boss' : boss === 'coral-sentry' ? 'coral-boss'
    : boss && boss !== 'astral-warden' ? 'vault-boss' : 'boss'
  const exploring = run?.dungeon.music ?? dungeons.find(entry => entry.id === run?.dungeon.id)?.music ?? screen()
  sound.sync(previewMusic ?? (run && sealClosed(run) ? bossMusic : exploring), profile.settings, !!previewMusic)
}
function endAudition() {
  if (!previewMusic) return
  previewMusic = undefined
  syncMusic()
}

function atStation(site: Facility) {
  const { station, field } = rooms[site.id]
  return !harborWalk.moving && (same(harborWalk.point, station) || canStep(field, harborWalk.point, station))
}

// Only a committed turn can start playback. Actions arriving during it are discarded.
const inputLocked = () => busy || playback !== undefined
const blockedTurns = () => profile.run ? inactiveTurns(profile.run.player) : 0
const hasStatus = (run: Run) => Object.values(run.player.statuses).some(turns => turns > 0)

function canAdvanceSleep() {
  return !!updateBoard && blockedTurns() > 0 && !sleepSaveFailed && !advancingSleep && !document.hidden && !sheet.open && !inputLocked()
}

function syncSleep() {
  if (!canAdvanceSleep()) {
    clearTimeout(sleepTimer)
    sleepTimer = undefined
  } else if (sleepTimer === undefined) {
    sleepTimer = setTimeout(() => void advanceSleep(), 310)
  }
}

async function advanceSleep() {
  sleepTimer = undefined
  if (!canAdvanceSleep()) return
  stop()
  const before = profile.run
  advancingSleep = true
  try {
    const ok = await perform({ type: 'wait' }, true)
    // A failed save must not spin. A conflict can still resume from the newly loaded state.
    if (!ok && profile.run === before) {
      sleepSaveFailed = true
      render()
    }
  } finally {
    advancingSleep = false
    syncSleep()
  }
}

function present(events: CombatEvent[], trapEvents: TrapEvent[], old: Run | undefined, newest: Run | undefined) {
  const visible = (run: Run | undefined, point: Point) => run?.floor.visible[index(run.floor, point)] === 1
  const shown = events.filter(({ target, attacker }) => target.kind === 'mio' || attacker?.kind === 'mio' ||
    visible(old, target.at) || visible(newest, target.at))
  if (!shown.length && !trapEvents.length) return
  const sequence = combatPlayback(shown, trapEvents, performance.now(), profile.settings.fastEffects ? 1.5 : 1)
  playback = sequence
  deathView = profile.run ? undefined : newest
  for (const { event, delay } of sequence.beats) {
    if (event.melee) sound.play('attack', delay / 1000)
    if (!event.trap) sound.play(event.critical ? 'critical' : event.damage === 0 ? 'dodge' : 'hit', (delay + impactTime / sequence.speed) / 1000)
  }
  const trapSounds = trapEvents.some(event => event.player) ? trapEvents.filter(event => event.player) : trapEvents.slice(0, 1)
  trapSounds.slice(0, 2).forEach((event, i) => sound.playTrap(traps[event.id].effect, event.outcome, i * 0.09))
  setTimeout(() => {
    if (playback !== sequence) return
    playback = undefined
    deathView = undefined
    syncMusic()
    render()
  }, sequence.end - sequence.start)
}

function stop() {
  clearTimeout(timer)
  timer = undefined
  travel = []
}
function closeSheet() {
  endAudition()
  if (sheet.open) sheet.close()
  sheetKind = ''
  forgeDraft = undefined
  vaultBatch = false
  vaultSelection.clear()
  syncReaction()
}
function modal(name: string, content: string, kind = 'detail') {
  if (kind !== 'mio-room') endAudition()
  harborWalk.cancel()
  stop()
  sheetKind = kind
  sheet.innerHTML = `<header><h2 id="dialog-title">${name}</h2>${button('×', 'close', 'close')}</header><div class="sheet-body">${kind === 'forge-result' || kind === 'bag' ? reactionSlot : ''}${content}</div>`
  sheet.setAttribute('aria-labelledby', 'dialog-title')
  if (!sheet.open) sheet.showModal()
  sheet.querySelector('.sheet-body')!.scrollTop = 0
  placeDiscovery()
  syncReaction()
  syncSleep()
  renderBoard()
}
function confirm(name: string, message: string, command: string, label: string, danger = false) {
  modal(name, `<p>${message}</p><div class="button-row">${button('取消', 'close')}${button(label, command, danger ? 'danger' : 'primary')}</div>`)
}
function toast(message: string) {
  notice = message
  render()
}
function statusLine() {
  const line = app.querySelector<HTMLElement>('[data-save]')
  if (line) line.textContent = notice || storageStatus
}
function loadSlotNumber() {
  try {
    const n = Number(localStorage.getItem('star-tide-labyrinth-slot'))
    return n >= 1 && n <= slotCount ? n : 1
  } catch { return 1 }
}

async function loadSlot(slot: number, remember = true) {
  if (!db) return
  const snapshot = await loadWithResonance(db, slot)
  readSnapshot(snapshot, slot, remember)
}

async function loadWithResonance(db: IDBDatabase, slot: number) {
  const snapshot = await load(db, slot)
  const next = structuredClone(snapshot.profile)
  const first = recordResonances(next)
  if (!first.length) return snapshot
  next.counter++
  try {
    const revision = await save(db, slot, next, snapshot.revision)
    showDiscovery(first)
    return { profile: next, revision, recovered: snapshot.recovered }
  } catch (error) {
    if (error instanceof Conflict) return load(db, slot)
    return snapshot
  }
}

function readSnapshot(snapshot: Snapshot, slot: number, remember = true) {
  clearReaction()
  vaultSelection.clear()
  vaultBatch = false
  vaultPage = 0
  profile = snapshot.profile
  activeRunTime = profile.run && !document.hidden ? performance.now() : undefined
  revision = snapshot.revision
  currentSlot = slot
  if (!debugMode) {
    normalSlot = slot
    if (remember) {
      try { localStorage.setItem('star-tide-labyrinth-slot', String(slot)) } catch { /* IndexedDB remains active. */ }
    }
  }
  stop()
  selected = undefined
  aim = undefined
  facility = undefined
  harborWalk.place(plazaStart)
  sleepSaveFailed = false
  notice = ''
  storageStatus = snapshot.recovered ? '直前のセーブから復旧' : 'オートセーブ'
}
async function commit(
  edit: (candidate: Profile) => boolean,
  cue?: Parameters<Soundtrack['play']>[0],
  action?: Action['type'],
  combat: CombatEvent[] = [],
  trapEvents: TrapEvent[] = [],
) {
  if (inputLocked()) return false
  const next = structuredClone(profile)
  const resolvedRun = next.run
  const now = performance.now()
  if (resolvedRun && activeRunTime !== undefined && !document.hidden) {
    resolvedRun.elapsed = (resolvedRun.elapsed ?? 0) + Math.floor(Math.min(journalRules.idleMilliseconds, now - activeRunTime))
  }
  recordAchievements(next.home)
  if (!edit(next)) return false
  recordResonances(next)
  recordAchievements(next.home)
  const known = new Set(profile.home.resonances)
  const first = resonances.filter(entry => next.home.resonances?.includes(entry.id) && !known.has(entry.id))
  const old = profile.run
  const reactions = action || (!old && !next.run) ? explorationReactions(profile, next, action, trapEvents) : []
  busy = true
  try {
    next.counter++
    if (db) revision = await save(db, currentSlot, next, revision)
    profile = next
    activeRunTime = profile.run && !document.hidden ? now : undefined
    notice = ''
    if (action) flash = action
    if (db) storageStatus = 'オートセーブ'
    if (selected !== undefined && !profile.run?.floor.enemies.some(enemy => enemy.uid === selected)) selected = undefined
    if (old && resolvedRun && old.depth !== resolvedRun.depth) {
      for (const event of trapEvents.filter(event => event.player)) sound.playTrap(traps[event.id].effect, event.outcome)
    } else if (combat.length || trapEvents.length) present(combat, trapEvents, old, resolvedRun)
    if (old && !profile.run) {
      harborEntered = true
      harborWalk.place(rooms['star-gate'].door)
    }
    if (Boolean(old) !== Boolean(profile.run)) facility = undefined
    syncMusic()
    if (!profile.run && old && profile.home.last) {
      const delay = playback ? Math.max(0, playback.end - performance.now() - 75) / 1000 : 0
      sound.play(profile.home.last.outcome, delay)
    }
    else if (old && next.run && old.depth !== next.run.depth) sound.play('floor')
    else if (old && next.run && old.player.level < next.run.player.level) sound.play('level')
    else if (reactions.some(entry => entry.kind === 'rare')) sound.play('rare', playback ? 0.14 : 0)
    else if (cue && (!playback || cue === 'appraise' || cue === 'cleanse' || cue === 'relic')) sound.play(cue, playback ? 0.14 : 0)
    if (!trapEvents.some(event => event.player) && reactions.some(entry => entry.kind === 'status')) sound.play('status-gain', .16)
    if (next.run?.floor.boss?.attack && !old?.floor.boss?.attack) sound.play('boss-warning')
    if (old && next.run && old.player.hp * 3 > old.player.maxHp && next.run.player.hp * 3 <= next.run.player.maxHp) {
      sound.play('low-hp', playback ? Math.max(0, playback.end - performance.now()) / 1000 : 0)
    }
    if (first.length) showDiscovery(first, playback ? 0.3 : 0)
    if (Boolean(old) !== Boolean(next.run)) clearReaction()
    if (action) {
      const latest = next.run?.log.at(-1)
      const note = !reactions.length && latest !== old?.log.at(-1) ? latest ?? '' : ''
      lastTurnDetail = combatDetail(combat) || note
    }
    if (reactions.length) {
      reaction = reactions[0]
      relatedDialogue = reactions.slice(1).map(entry => entry.label)
    }
    if (!profile.run || !old || old.depth !== profile.run.depth) {
      stop()
      selected = undefined
      aim = undefined
    }
    return true
  } catch (error) {
    stop()
    try {
      if (error instanceof Conflict) {
        closeSheet()
        await loadSlot(currentSlot)
        notice = '別タブの最新セーブに切り替えました。'
      } else notice = '保存できませんでした。操作は確定していません。'
    } catch { notice = 'セーブを読み込めませんでした。' }
    return false
  } finally {
    busy = false
    render()
  }
}
function perform(action: Action, quiet = false) {
  if (!updateBoard || inputLocked() || (blockedTurns() > 0 && action.type !== 'wait')) return Promise.resolve(false)
  const combat: CombatEvent[] = []
  const trapEvents: TrapEvent[] = []
  const subject = action.type === 'equip' || action.type === 'use' ? inventory().find(value => value.uid === action.uid) : undefined
  const ritual = action.type === 'cleanse' ? 'cleanse' : action.type === 'appraise' ||
    (subject && isUnknown(profile.run, subject)) ? 'appraise' : undefined
  const cue = ritual ?? (action.type === 'use' && subject && items[subject.id].kind === 'relic' ? 'relic'
    : action.type === 'move' ? 'move' : action.type === 'attack' || action.type === 'shot' || action.type === 'throw'
    ? 'attack' : action.type === 'wait' ? undefined : 'item')
  return commit(next => applyAction(next, action, combat, trapEvents), cue, ritual ?? action.type, combat, trapEvents).then(ok => {
    if (!ok && !quiet && !notice && !busy) toast('その操作はできません。')
    return ok
  })
}

function renderTitle() {
  const { settings } = profile
  app.innerHTML = `<section class="hub" style="--gate:url('${art.gate}');--portrait:url('${art.portrait}')">
    <header class="hub-bar"><span class="save-slot">セーブ ${currentSlot}</span>${button(icon('facilities', 2) + '設定', 'settings', 'utility')}</header>
    <div class="hub-title"><div class="logo-text">星潮迷宮</div><img src="${art.logo}" alt="" class="title-logo"></div>
    <div class="hub-bottom">
      <section class="hub-card">
        <div class="hub-info"><i class="mio-portrait" aria-hidden="true"></i>
          <div><h1>${harborName}</h1></div>
        </div>
        ${button('拠点へ <span aria-hidden="true">›</span>', 'enter-harbor', 'enter primary', busy)}
        <div class="hub-actions">${button(settings.sound ? '音声 オン' : '音声 オフ', 'sound')}</div>
      </section>
      <footer><span>v${__APP_VERSION__}</span><span data-save role="status"></span></footer>
    </div>
  </section>`
}

function mountRun() {
  app.innerHTML = `<section class="expedition">
    <header class="run-header"><div class="dungeon-name">${corridor.name}</div><div class="run-tools">${button('履歴', 'log', 'utility')}${button('設定', 'settings', 'utility')}</div></header>
    <div class="stats-bar" id="hud"></div>
    <div id="conditions" class="conditions" aria-label="ミオの状態異常" hidden></div>
    <section class="play-window" aria-label="探索">
      <div class="map-frame"></div>
      <button class="mini" data-cmd="map" aria-label="地図を拡大"><canvas width="87" height="69" aria-hidden="true"></canvas></button>
    </section>
    <div class="map-context" id="context"></div>
    <section class="message-panel" id="latest" role="status" aria-label="ミオのメッセージ">
      <div class="message-face" aria-hidden="true"></div>
      <div class="message-copy"><p class="message-line"></p><p class="message-detail"></p><p class="message-combat"></p></div>
    </section>
    <div id="pad"></div>
    <nav class="command-bar" id="commands" aria-label="行動"></nav>
    <footer><span id="turn"></span><span data-save role="status"></span></footer>
  </section>`
  app.querySelector('.map-frame')!.append(boardHost)
  if (!updateBoard && !loadingBoard) void loadBoard()
}

async function loadBoard() {
  loadingBoard = true
  boardHost.innerHTML = '<p class="board-status" role="status">探索マップを読み込み中</p>'
  try {
    const { createBoard } = await import('./ui/board.ts')
    boardHost.replaceChildren()
    updateBoard = createBoard(boardHost, point => void mapPoint(point), () => { stop(); renderBoard() },
      () => inputLocked() || sheet.open || blockedTurns() > 0)
    render()
  } catch {
    boardHost.innerHTML = `<div class="board-status" role="status"><p>探索マップを読み込めませんでした。</p>
      ${button('セーブから再開', 'board-reload', 'primary')}</div>`
  } finally {
    loadingBoard = false
  }
}
function renderBoard() {
  const run = profile.run ?? deathView
  if (!run || !updateBoard) return
  boardHost.setAttribute('aria-busy', String(!!playback))
  updateBoard({ run, route: travel, selected, costume: profile.home.costume, action: flash, combat: playback,
    speed: profile.settings.fastEffects ? 1.5 : 1 })
  flash = undefined
  const mini = app.querySelector<HTMLCanvasElement>('.mini canvas')
  if (mini) miniMap(mini, run)
}
function updateRun(run: Run) {
  const { player: p, floor } = run
  app.querySelector('.expedition')!.classList.toggle('corridor-sample', run.dungeon.id === corridor.id)
  const special = floor.special && specialFloors[floor.special.id]
  const title = app.querySelector('.dungeon-name')!
  title.textContent = special?.name ?? run.dungeon.name
  title.setAttribute('title', special?.hint ?? run.dungeon.name)
  const health = Math.max(0, p.hp)
  const hp = Math.ceil(health / p.maxHp * 100)
  const stars = Math.ceil(p.stars / p.maxStars * 100)
  const hud = app.querySelector('#hud')!
  hud.innerHTML = `<button class="metric floor" data-cmd="status"><strong>${run.depth}<small>F</small></strong><span>Lv.${p.level} ミオ</span></button>
  <div class="metric meter"><div><span>HP</span><strong>${health}<small> / ${p.maxHp}</small></strong></div><i><b class="${hp <= 33 ? 'low' : ''}" style="width:${hp}%"></b></i></div>
  <div class="metric meter star"><div><span>星力</span><strong>${p.stars}<small> / ${p.maxStars}</small></strong></div><i><b class="${stars <= 15 ? 'low' : ''}" style="width:${stars}%"></b></i></div>`
  const target = floor.enemies.find(enemy => enemy.uid === selected && enemyVisible(run, enemy))
  if (!target) selected = undefined
  const attack = meleeTarget(run, selected)
  const conditions = app.querySelector<HTMLElement>('#conditions')!
  conditions.innerHTML = statusBadges(p.statuses) +
    (shallowAt(floor, p) ? '<span class="condition" data-terrain="shallows" title="歩くと星力を消費する地形">浅瀬</span>' : '') +
    (__DEBUG_TOOLS__ && debugMode && run.collapseAt !== undefined ?
      `<span class="condition" data-status="fear">強制退出まで <strong>${Math.max(0, run.collapseAt - run.floorTurn)}T</strong></span>` : '')
  conditions.hidden = !conditions.innerHTML
  const sleep = p.statuses.sleep ?? 0
  const remaining = inactiveTurns(p)
  const sleeping = remaining > 0
  const context = app.querySelector('#context')!
  const here = floor.ground.filter(pile => same(pile, p))
  const loot = here.find(pile => pile.item)?.item
  const gold = here.some(pile => pile.gold)
  const exit = same(floor.exit, p)
  const final = finalFloor(run.dungeon, run.depth)
  const seal = sealClosed(run)
  const gate = floor.gate && same(floor.gate, p)
  const price = loot && unpaidPrice(run, loot.uid)
  const shop = shopOpen(run) ? button(shopDebt(run) ? `店 · 未払い ${shopDebt(run)}` : '道具屋', 'dungeon-shop', 'context-button') : ''
  const restore = !floor.special?.spent && same(floor.start, p) && (floor.special?.id === 'spring' || floor.special?.id === 'rest')
    ? button(floor.special.id === 'spring' ? '星力を補う' : '休息する', 'attune', 'context-button',
      floor.special.id === 'spring' ? p.stars >= p.maxStars : p.hp >= p.maxHp) : ''
  const passage = exit ? button(seal ? 'ボスを倒すと開く' : final ? '踏破する' : '階段を降りる', 'stairs', 'context-button passage-button', seal)
    : gate ? button('帰還する', 'gate', 'context-button passage-button') : ''
  if (sleeping) {
    context.innerHTML = `<div class="sleep-count" role="status"><span>ミオは${sleep > 0 ? '睡眠' : '麻痺'}中</span><strong>残り ${remaining} ターン</strong></div>
      ${sleepSaveFailed ? button('再試行', 'sleep-retry', 'context-button') : ''}`
  } else if (aim) {
    context.innerHTML = `<span>${aim.type === 'shot' ? '星弾' : '投擲'}の方向を選ぶ</span>${button('取消', 'cancel-aim', 'context-button')}`
  } else if (loot || gold) {
    const swap = !!loot && usedSlots([...p.inventory, loot]) > capacity(p.inventory, p.gear) && !gold
    context.innerHTML = `<span class="ground-label">${loot ? visibleItemIcon(run, loot) : icon('supplies', 15)}<span>${loot ? relicName(run, loot) : '星貨'}${price ? ` <small>星貨 ${price}</small>` : ''}</span></span>
      <div class="context-actions">${button(swap ? '交換' : '拾う', swap ? 'bag' : 'pick', 'context-button')}${passage}${shop}</div>`
  } else if (passage) {
    context.innerHTML = `<span>${exit ? final ? '最深部の星門' : '下り階段' : '帰還星門'}</span>${passage}`
  } else if (target) {
    const def = enemies[target.id]
    context.innerHTML = p.statuses.delirium ? `<span>${icon('ritual', 2)}姿の揺れる影</span>${shop}` :
      `<span>${enemyIcon(def)}${target.awake ? def.name : '宝箱'} ${target.awake ? `<small>HP ${target.hp}/${def.hp}</small>` : ''}</span><div class="context-actions">${button('詳細', 'enemy', 'context-button')}${shop}</div>`
  } else if (shop) {
    context.innerHTML = `<span>灯商いの店</span>${shop}`
  } else if (restore) {
    context.innerHTML = `<span>${special?.name}</span>${restore}`
  } else {
    context.innerHTML = `<span>${travel.length ? '移動中' : '床をタップして移動'}</span>`
  }
  updateDialogue(run)
  app.querySelector('#turn')!.textContent = `${run.turn}ターン · 星貨 ${p.gold}${shopWanted(run) ? ' · 追跡中' : ''}`
  const pad = app.querySelector('#pad')!
  const unavailable = sleeping || !updateBoard
  pad.innerHTML = !unavailable && (aim || profile.settings.pad) ? `<div class="pad" aria-label="方向">${asciiPad.map(n => n === -1
    ? button('·', 'wait', '', !!aim)
    : `<button data-cmd="dir:${n}" aria-label="${labels[n]}">${arrows[n]}</button>`).join('')}</div>` : ''
  app.querySelector('#commands')!.innerHTML =
    button(`${icon('loot', 20)}<span>道具</span>`, 'bag', '', unavailable) + button(`${icon('tiles', 0)}<span>足踏み</span>`, 'wait', '', unavailable) +
    button(`${icon('supplies', 12)}<span>星弾</span>`, 'shots', '', unavailable) +
    button(`${icon('loot', 0)}<span>${attack ? '攻撃' : '素振り'}</span>`, 'attack', 'attack', unavailable)
  renderBoard()
}
function render() {
  const run = profile.run ?? deathView
  const mode = screen()
  if (mode !== 'harbor') harborWalk.unmount()
  if (run) {
    if (lastMode !== mode) mountRun()
    updateRun(run)
  } else if (mode === 'harbor') {
    const arrival = lastMode === 'harbor' && lastFacility !== facility
    app.innerHTML = facility ? facilityView(facility, arrival, profile.home.costume) :
      harborView(profile.home, currentSlot, site => canAccess(profile, 'facility', site), arrival)
    const site = facility
    const actions = app.querySelector<HTMLElement>('.room-actions')
    const guide = app.querySelector<HTMLElement>('.room-guide')
    harborWalk.mount(app.querySelector<HTMLElement>('.field-stage')!, site ? rooms[site.id].field : plaza, () => {
      if (!site || !actions || !guide) return
      const ready = atStation(site)
      actions.hidden = !ready
      guide.hidden = ready
    })
    if (arrival) {
      window.scrollTo(0, 0)
      const focus = facility ? '#facility-title' : `[data-cmd="facility:${lastFacility?.id}"]`
      app.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
    }
  } else renderTitle()
  lastMode = mode
  lastFacility = facility
  statusLine()
  placeDiscovery()
  syncReaction()
  if (__DEBUG_TOOLS__) debug?.badge(debugMode)
  syncSleep()
}

async function march() {
  timer = undefined
  const before = profile.run
  if (!before || blockedTurns() > 0 || sheet.open || inputLocked() || document.hidden || !travel.length) {
    stop()
    render()
    return
  }
  const to = travel.shift()!
  if (leavingWithDebt(before, to)) { stop(); render(); return }
  const known = new Set(pressure(before))
  const ok = await perform({ type: 'move', to }, true)
  const after = profile.run
  if (!ok || !after || playback || !same(to, after.player) || after.player.hp < before.player.hp ||
    after.trapFeedback?.turn === after.turn ||
    hasStatus(after) || pressure(after).some(key => !known.has(key)) ||
    after.player.hp * 3 <= after.player.maxHp || after.player.stars <= 15 ||
    standingOnLoot(after) || same(after.player, after.floor.exit) ||
    after.floor.traps.some(trap => trap.shown && same(trap, after.player)) ||
    (after.floor.gate && same(after.player, after.floor.gate)) || !travel.length) {
    stop()
    render()
    return
  }
  timer = setTimeout(() => void march(), 155)
}

async function mapPoint(point: Point) {
  if (travel.length || timer !== undefined) { stop(); render(); return }
  if (inputLocked() || blockedTurns() > 0 || sheet.open || !profile.run) return
  const run = profile.run
  const { player: p, floor } = run
  if (aim) {
    const d = distance(p, point)
    if (d && (p.x === point.x || p.y === point.y || Math.abs(p.x - point.x) === Math.abs(p.y - point.y))) {
      await direction(offset(p, point))
    }
    return
  }
  if (same(p, point)) { showStatus(); return }
  if (floor.secret && !floor.secret.opened && same(floor.secret.entrance, point) && floor.visible[index(floor, point)]) {
    toast('壁に星の刻印がある。近くで素振りすると調べられる。')
    return
  }
  if (!inspectable(run, point) || !walkable(floor, point)) return
  const enemy = floor.enemies.find(value => same(value, point) && enemyVisible(run, value))
  if (enemy) {
    selected = selected === enemy.uid ? undefined : enemy.uid
    render()
    return
  }
  const chest = floor.chests.find(value => same(value, point) && floor.visible[index(floor, point)])
  if (chest && canStep(floor, p, chest)) {
    confirm('宝箱', '宝箱を開けますか？', `open:${chest.x}:${chest.y}`, '開ける')
    return
  }
  if (canStep(floor, p, point)) {
    await shopAwareMove(point)
    return
  }
  if (!profile.settings.pad && distance(p, point) > 1 && !hasStatus(run) &&
    p.hp * 3 > p.maxHp && p.stars > 15 && !floor.enemies.some(value => value.awake && !isNeutralKeeper(run, value) && enemyVisible(run, value))) {
    travel = safePath(floor, p, point)
    if (travel.length) { renderBoard(); await march() }
  }
}
async function direction(to: Point) {
  if (inputLocked() || blockedTurns() > 0 || !profile.run) return
  if (aim) {
    const pending = aim
    aim = undefined
    await perform({ type: pending.type, uid: pending.uid, direction: to })
    render()
  } else {
    await shopAwareMove(add(profile.run.player, to), true)
  }
}

async function shopAwareMove(to: Point, quiet = false) {
  const run = profile.run
  if (run && !canApproach(run, run.player, to)) { toast('恐怖で近づけない。横や後ろへ退こう。'); return }
  if (run && canStep(run.floor, run.player, to) && leavingWithDebt(run, to)) {
    confirm('未払いで店を出る？', '追徴の衛兵が現れ、帰還できなくなります。逃げ切るには下の階へ進みます。',
      `shop-leave:${to.x}:${to.y}`, '未払いのまま出る', true)
    return
  }
  await perform({ type: 'move', to }, quiet)
}
function placeDiscovery() {
  if (!discoveryBanner) return
  const host = sheet.open ? sheet : document.body
  if (discoveryBanner.parentElement !== host) host.append(discoveryBanner)
}

const reactionSlot = '<div data-reaction role="status"></div>'

function clearReaction() {
  reaction = undefined
  relatedDialogue = []
  lastTurnDetail = ''
}

function syncReaction() {
  const dialog = sheet.open ? sheet.querySelector<HTMLElement>('[data-reaction]') : null
  const hosts = app.querySelectorAll<HTMLElement>('[data-reaction]')
  const visible = dialog ?? hosts[0]
  for (const host of [...hosts, ...(dialog ? [dialog] : [])]) {
    const shown = !profile.run && host === visible ? reaction : undefined
    const key = shown ? `${profile.home.costume ?? ''}:${shown.kind}:${shown.label}:${shown.line}` : ''
    if ((host.dataset.key ?? '') === key) continue
    host.dataset.key = key
    host.innerHTML = shown ? `<div class="mio-reaction" data-event="${shown.kind}">
      ${icon(dialogueAtlas(profile.home.costume), shown.face)}
      <div class="reaction-copy"><strong>${esc(shown.label)}</strong><span>${esc(shown.line)}</span></div></div>` : ''
  }
}

function updateDialogue(run: Run) {
  const panel = app.querySelector<HTMLElement>('#latest')!
  const feedback = run.trapFeedback
  const warning = run.floor.boss?.attack
  const forecast = warning ? `${bossMoves[warning.move].name}まで ${Math.max(1, warning.due - run.floorTurn)}ターン。光る床から離れよう。` : ''
  const face = app.querySelector<HTMLElement>('.message-face')!
  const faceKey = `${dialogueAtlas(profile.home.costume)}:${reaction?.face ?? (feedback ? 3 : warning ? 7 : 0)}`
  if (face.dataset.key !== faceKey) {
    face.dataset.key = faceKey
    face.innerHTML = icon(dialogueAtlas(profile.home.costume), reaction?.face ?? (feedback ? 3 : warning ? 7 : 0))
  }
  panel.classList.toggle('boss-warning', !!warning)
  if (feedback) panel.dataset.trap = feedback.outcome
  else delete panel.dataset.trap
  if (reaction) panel.dataset.event = reaction.kind
  else delete panel.dataset.event
  const line = reaction?.line ?? (feedback ? '罠を踏んだみたい。足元に気をつけよう。' : '足元を見ながら、先へ進もう。')
  const remembered = reaction?.detail ?? reaction?.label ?? feedback?.text ?? ''
  const detail = [remembered, ...relatedDialogue].filter(Boolean).join(' ／ ')
  const recent = [forecast, lastTurnDetail].filter(Boolean).join(' ／ ')
  for (const [selector, value] of [['.message-line', line], ['.message-detail', detail], ['.message-combat', recent]]) {
    const field = panel.querySelector<HTMLElement>(selector)!
    if (field.textContent !== value) field.textContent = value
  }
}

function showDiscovery(entries: readonly Resonance[], delay = 0) {
  discoveryBanner?.remove()
  const banner = document.createElement('aside')
  banner.className = 'resonance-banner'
  banner.setAttribute('role', 'status')
  const crest = document.createElement('img')
  crest.src = resonanceArt
  crest.alt = ''
  const content = document.createElement('span')
  content.textContent = `共鳴を発見　${entries.map(entry => entry.name).join('・')}`
  banner.append(crest, content)
  discoveryBanner = banner
  placeDiscovery()
  sound.play('resonance', delay)
  setTimeout(() => {
    banner.remove()
    if (discoveryBanner === banner) discoveryBanner = undefined
  }, 1600)
}

function resonanceList() {
  const active = new Set(activeResonances(profile).map(entry => entry.id))
  const known = new Set(profile.home.resonances)
  return `<h3 class="resonance-heading">共鳴</h3>
    ${resonances.filter(entry => known.has(entry.id) || active.has(entry.id)).map(entry => `<section class="resonance-card">
      <strong>${entry.name}</strong><small>${active.has(entry.id) ? '発動中' : '発見済み'}</small>
      <p>${describeResonance(entry)}</p><div>${entry.relics.map(id => items[id].name).join(' ＋ ')}</div>
    </section>`).join('') || '<p class="muted">発見した共鳴はありません。</p>'}`
}

function statusBadges(statuses: Run['player']['statuses']) {
  return Object.entries(statuses).filter(([, turns]) => turns > 0).map(([key, turns]) =>
    `<span class="condition" data-status="${key}">${statusNames[key as keyof typeof statusNames]} <strong>${turns}T</strong></span>`).join('')
}

function showStatus() {
  const run = profile.run
  const p = run?.player
  const s = run && stats(run.player, resolveFloorBalance(run.dungeon, run.depth).progression)
  const held = inventory()
  const worn = currentGear()
  const gear = slots.map(slot => {
    const equipped = held.find(item => item.uid === worn[slot])
    return `<div class="stat-row"><span>${slotNames[slot]}</span><strong>${equipped ? relicName(profile.run, equipped) : '–'}${equipped && bound(worn, equipped) ? ' · 侵蝕' : ''}</strong></div>`
  }).join('')
  const title = currentTitle(profile.home)
  const portrait = profile.home.costume === 'moon' ? `<span class="status-costume">${icon('moonWalk', 0)}</span>`
    : `<i class="mio-portrait" style="--portrait:url('${art.portrait}')" aria-hidden="true"></i>`
  modal('ミオ', `${p && s ? `<div class="character-head">${portrait}
    <div><strong>Lv.${p.level}</strong><p>経験値 ${p.xp} / ${s.needXp}</p></div></div>
    <div class="stat-grid"><div>攻撃 <strong>${s.attack}</strong></div><div>防御 <strong>${s.defense}</strong></div></div>
    ${Object.values(p.statuses).some(value => value > 0) ? `<div class="conditions">${statusBadges(p.statuses)}</div>` : ''}` : ''}
    ${title ? `<div class="stat-row"><span>称号</span><strong>${title}</strong></div>` : ''}${gear}
    ${s ? [...s.passives].map(flag => `<p class="muted">${abilityNames[flag]}</p>`).join('') : ''}${resonanceList()}`)
}
function upgradeLabel(value: number) {
  return (value >= 0 ? '＋' : '−') + Math.abs(value)
}
function itemName(value: Item) {
  if (isUnknown(profile.run, value)) return relicName(profile.run, value)
  const def = items[value.id]
  if (def.kind === 'relic') return def.name + ' ' + upgradeLabel(value.upgrade)
  if (def.kind === 'supply' && def.charges) return def.name + ' ×' + value.charges
  return def.name
}
function inventory() { return profile.run?.player.inventory ?? profile.home.carry }
function currentGear() { return profile.run?.player.gear ?? profile.home.gear }
function itemRow(value: Item, command: string, extra = '', disabled = false) {
  const lock = value.locked ? '<small class="item-lock">保護中</small>' : ''
  const identified = !isUnknown(profile.run, value)
  const def = items[value.id]
  const rarity = identified && def.kind === 'relic' && def.rarity > 0
    ? `<small class="item-rarity rarity-${def.rarity}" aria-hidden="true">${rarities[def.rarity]}</small>` : ''
  const corrosion = identified && knownErosion(value) ? '<small class="relic-erosion">侵蝕</small>' : ''
  const price = profile.run && unpaidPrice(profile.run, value.uid)
  return button(`${visibleItemIcon(profile.run, value)}<span class="row-name">${itemName(value)}${rarity}</span>${value.favorite ? '<small class="favorite-mark" aria-hidden="true">★</small>' : ''}${corrosion}${lock}${price ? `<small>未払い ${price}</small>` : ''}${extra}`, command, 'item-row', disabled)
}
function showBag(shot = false) {
  const gear = currentGear()
  const owned = inventory()
  const shown = shot ? owned.filter(value => {
    const def = items[value.id]
    return def.kind === 'supply' && def.effect.type === 'shot'
  }) : owned
  modal(shot ? '星弾' : '道具', `<div class="sheet-summary"><span>${usedSlots(owned)} / ${capacity(owned, gear)} 枠</span>
    ${shot ? button('道具一覧', 'bag', 'utility') : !profile.run ? button('ミオの状態', 'status', 'utility') : ''}</div>
    <div class="item-list">${stackItems(shown, value => !!(value.favorite || profile.run && unpaidPrice(profile.run, value.uid))).map(([value, ...rest]) => {
      const slot = slots.find(key => gear[key] === value.uid)
      const quantity = rest.length ? `<small aria-hidden="true">×${rest.length + 1}</small>` : ''
      return itemRow(value, shot ? `aim:shot:${value.uid}` : `item:${value.uid}`, quantity + (slot ? `<small>${slotNames[slot]}</small>` : ''))
    }).join('') || `<p class="muted">${shot ? '星弾を持っていません。' : '道具はありません。'}</p>`}</div>`, profile.run ? 'detail' : 'bag')
}
function relicSkills(value: Item) {
  const def = items[value.id]
  if (def.kind !== 'relic') return ''
  const inherited = value.inherited ?? []
  return `<dl class="relic-skills"><dt>固有能力</dt><dd>${abilityNames[def.passive]}</dd>
    ${def.tactic ? `<dt>追加効果</dt><dd>${describeTactic(def.tactic)}</dd>` : ''}
    ${def.strikeStars ? `<dt>攻撃枠での消費</dt><dd>近接攻撃の命中ごとに星力${def.strikeStars}。</dd>` : ''}
    ${def.resists?.length ? `<dt>装備中の耐性</dt><dd>${def.resists.map(status => statusNames[status]).join('・')}を防ぐ。</dd>` : ''}
    <dt>継承能力 ${inherited.length}/${sockets(value)}</dt>
    <dd>${inherited.map(flag => abilityNames[flag]).join('・') || 'なし'}</dd></dl>`
}
function showItem(uid: number) {
  const value = inventory().find(entry => entry.uid === uid)
  if (!value) return
  const def = items[value.id]
  const gear = currentGear()
  const slot = slots.find(key => gear[key] === uid)
  const unknown = isUnknown(profile.run, value)
  const price = profile.run && unpaidPrice(profile.run, uid)
  if (price) {
    modal(itemName(value), `<div class="item-detail">${visibleItemIcon(profile.run, value)}<p>未払い · 星貨 ${price}</p></div>
      <div class="button-row">${button('店で精算', 'dungeon-shop', 'primary')}${button('置く', `drop-confirm:${uid}`)}${button('一覧へ', 'bag')}</div>`)
    return
  }
  const fixed = bound(gear, value)
  const powers = unknown ? '<p><strong class="relic-unknown">未識別</strong></p><p>装備・発動・識星の星符で正体が分かります。</p>' :
    def.kind === 'relic'
    ? `<p><strong class="relic-known">識別済み</strong> ${knownErosion(value) ? '<strong class="relic-erosion">侵蝕</strong>' : ''}
    ${rarities[def.rarity]} · ${def.lore}</p>
    ${knownErosion(value) ? '<p class="relic-erosion">装備すると侵蝕を解除するまで外せません。</p>' : ''}
    <div class="stat-grid"><div>攻撃 <strong>${def.attack + value.upgrade}</strong></div><div>防御 <strong>${def.defense + value.upgrade}</strong></div></div>
    ${relicSkills(value)}${value.inherited?.length ? '<p class="muted">能力に装備すると全能力が働きます。</p>' : ''}
    <dl><dt>発動</dt><dd>${describeEffect(def.effect)} ${value.upgrade === 0 ?
      fixed ? '消滅を伴う発動は侵蝕解除後に使えます。' : '発動すると消滅します。' :
      value.upgrade < 0 ? '強化値が負のため発動できません。' : '強化値を1消費。'}</dd></dl>`
    : def.kind === 'supply' ? `<p>${def.label}</p>` : `<p>${describeBag(def)}</p>`
  const equip = (def.kind === 'relic' ? shopSlots : def.kind === 'bag' ? ['bag'] as const : []).map(key => {
    const previous = inventory().find(entry => entry.uid === gear[key])
    const oldDef = previous && items[previous.id]
    const delta = !unknown && !(previous && isUnknown(profile.run, previous)) &&
      def.kind === 'relic' && (key === 'attack' || key === 'defense')
      ? def[key] + value.upgrade - (oldDef?.kind === 'relic' ? oldDef[key] + previous!.upgrade : 0) : undefined
    const note = delta ? ` ${delta > 0 ? '+' : '−'}${Math.abs(delta)}` : ''
    return slot === key ? button(slotNames[key] + 'を外す', `unequip:${key}`, '', fixed)
      : button(slotNames[key] + 'に装備' + note, `equip:${uid}:${key}`, '', fixed || bound(gear, previous))
  }).join('')
  const carried = profile.run
  const use = carried && def.kind !== 'bag' ? (
    def.effect.type === 'shot' ? button('星弾を構える', `aim:shot:${uid}`, 'primary') :
    button(unknown ? '発動して識別' : def.kind === 'relic' ? '発動' : '使う', `use-menu:${uid}`, 'primary',
      def.kind === 'relic' && (!!carried.player.statuses.seal || !unknown && (value.upgrade < 0 || ((value.locked || fixed) && value.upgrade === 0))))
  ) : ''
  modal(itemName(value), `<div class="item-detail">${visibleItemIcon(profile.run, value)}<div>${powers}</div></div>
    ${def.kind === 'relic' && carried?.player.statuses.seal ? '<p class="muted">封印中のため遺物を発動できません。</p>' : ''}
    ${equip ? `<div class="button-row">${equip}</div>` : ''}
    <div class="button-row">${use}${carried && !value.locked && !fixed ? button('投げる', `throw-confirm:${uid}`) + button('置く', `drop-confirm:${uid}`) +
    (standingOnLoot(carried) && carried.floor.ground.some(value => value.item && same(value, carried.player)) ? button('足元と交換', `swap-confirm:${uid}`) : '') : ''}
    ${button('一覧へ', 'bag')}${button(value.favorite ? 'お気に入り解除' : 'お気に入り登録', `item-favorite:${uid}`)}</div>
    ${def.kind === 'relic' ? `<div class="stat-row"><span>${value.locked ? '保護中' : '誤消費を防ぐ'}</span>
      ${button(value.locked ? '保護を解除' : '遺物を保護', `item-lock:${uid}`)}</div>` : ''}`)
}
const forgeNames = { enhance: '強化', fuse: '合成', expand: '能力枠を拡張', cleanse: '侵蝕解除' } as const
const atWorkshop = () => !profile.run && facility?.id === 'forge' && atStation(facility)

function showWorkshop() {
  if (!atWorkshop()) return
  forgeDraft = undefined
  const crystals = inventory().filter(value => value.id === forgeRules.socketStone).length
  modal('星の工房', `<div class="sheet-summary"><span>手持ちの星片</span><strong>${profile.home.shards}</strong></div>
    <div class="forge-menu">${button('遺物を強化', 'forge-start:enhance', 'primary')}
      ${button('遺物を合成', 'forge-start:fuse')}
      ${button(`能力枠を拡張 <small>星晶 ${crystals}個</small>`, 'forge-start:expand', '', !crystals)}
      ${button(`侵蝕を解除 <small>星片 ${relicRules.workshopCleanse}個</small>`, 'forge-start:cleanse')}
      ${button('ミオの永続強化', 'training')}
      ${button('手荷物・保護', 'bag')}</div>`, 'workshop')
}

function showTraining(message = '') {
  if (!atWorkshop()) return
  const home = profile.home
  const rows = trainingStats.map(stat => {
    const offer = trainingOffer(home, stat)
    return button(`<span class="row-name">${offer.name} <small>Lv.${offer.rank}/${offer.cap}</small></span>
      <strong>${offer.before}</strong><small>${offer.capped ? '上限' : `星片 ${offer.cost}`}</small>`,
    `training-preview:${stat}`, 'item-row', offer.capped)
  }).join('')
  modal('ミオの永続強化', `<div class="sheet-summary"><span>手持ちの星片</span><strong>${home.shards}</strong></div>
    ${message ? `<p role="status">${message}</p>` : ''}<div class="item-list">${rows}</div>
    <p class="muted">持ち込みができる探索の出発時に反映されます。</p>
    <div class="button-row">${button('工房へ', 'forge')}</div>`, 'training')
}

function previewTraining(stat: TrainingStat) {
  if (!atWorkshop() || sheetKind !== 'training') return
  const offer = trainingOffer(profile.home, stat)
  const canPay = profile.home.shards >= offer.cost
  if (offer.capped) return
  modal(`${offer.name}の強化`, `<div class="stat-grid"><div>現在 <strong>${offer.before}</strong></div>
    <div>強化後 <strong>${offer.after}</strong></div></div>
    <div class="stat-row"><span>必要な星片</span><strong>${offer.cost} 個</strong></div>
    <div class="stat-row"><span>強化後の残り</span><strong>${canPay ? `${profile.home.shards - offer.cost} 個` : '星片が足りません'}</strong></div>
    <div class="button-row">${button('戻る', 'training')}${button('星片を使って強化', `training-commit:${stat}`, 'primary', !canPay)}</div>`, 'training-preview')
}

function showArchive(tab: ArchiveTab = 'relic') {
  if (!profile.run && facility?.id === 'archive' && atStation(facility)) {
    modal('星の書庫の図鑑', archiveView(profile.home, tab), 'archive')
  }
}

function showMonument(tab: MonumentTab = 'records') {
  if (!profile.run && facility?.id === 'monument' && atStation(facility)) {
    modal('記憶の碑', monumentView(profile.home, tab), 'monument')
  }
}

const atMioRoom = () => !profile.run && facility?.id === 'mio-room' && atStation(facility)
function showMioRoom(music = false) {
  if (!atMioRoom()) return
  if (!music) endAudition()
  modal('ミオの部屋', mioRoomView(profile, music, previewMusic), 'mio-room')
}

function beginForge(mode: ForgeDraft['mode'], tool?: number) {
  if (!profile.run && !atWorkshop()) return
  if (mode === 'expand' && tool === undefined) tool = inventory().find(value => value.id === forgeRules.socketStone)?.uid
  forgeDraft = { mode, tool, inherit: [] }
  showForge()
}

function forgeRequest(draft: ForgeDraft): ForgeRequest | undefined {
  if (draft.base === undefined) return
  if (draft.mode === 'enhance' || draft.mode === 'cleanse') return { type: draft.mode, base: draft.base }
  if (draft.mode === 'expand' && draft.tool !== undefined) return { type: 'expand', base: draft.base, tool: draft.tool }
  if (draft.mode === 'fuse' && draft.material !== undefined) {
    return { type: 'fuse', base: draft.base, material: draft.material, tool: draft.tool, inherit: draft.inherit }
  }
}

function forgeCard(label: string, value: Item) {
  const def = items[value.id]
  if (def.kind !== 'relic' || isUnknown(profile.run, value)) return ''
  return `<section class="forge-card"><small>${label}</small><strong>${itemIcon(def)}<span>${def.name} <span class="forge-upgrade">${upgradeLabel(value.upgrade)}</span></span></strong>
    ${knownErosion(value) ? '<small class="relic-erosion">侵蝕</small>' : ''}
    <div class="forge-stats"><span>攻撃 <b>${def.attack + value.upgrade}</b></span><span>防御 <b>${def.defense + value.upgrade}</b></span></div>
    ${relicSkills(value)}</section>`
}

function showForge(confirming = false) {
  const draft = forgeDraft
  if (!draft || (!profile.run && !atWorkshop())) return
  const owned = inventory()
  const relics = owned.filter(value => items[value.id].kind === 'relic' && !isUnknown(profile.run, value) &&
    (draft.mode !== 'cleanse' || knownErosion(value)))
  const base = relics.find(value => value.uid === draft.base)
  const material = relics.find(value => value.uid === draft.material)
  const mode = forgeNames[draft.mode]
  const workshopBack = profile.run ? button('道具一覧へ', 'bag') : button('工房へ', 'forge')
  const equipped = (value: Item) => Object.values(currentGear()).includes(value.uid) ? '<small>装備中</small>' : ''
  if (!base) {
    modal(mode, `<p>加工する遺物を選んでください。</p><div class="item-list">${relics.map(value =>
      itemRow(value, `forge-base:${value.uid}`, equipped(value))).join('') ||
      `<p class="muted">${draft.mode === 'cleanse' ? '侵蝕が判明した遺物がありません。' : '手荷物に識別済みの遺物がありません。'}</p>`}</div>
      <div class="button-row">${workshopBack}</div>`, 'forge')
    return
  }
  if (draft.mode === 'fuse' && !material) {
    modal('合成素材を選ぶ', `${forgeCard('合成元', base)}<div class="item-list">${relics.filter(value => value !== base)
      .map(value => itemRow(value, `forge-material:${value.uid}`, equipped(value), value.locked || bound(currentGear(), value))).join('') ||
      '<p class="muted">素材になる遺物を手荷物に入れてください。</p>'}</div>
      <div class="button-row">${button('合成元を選び直す', 'forge-reselect')}${workshopBack}</div>`, 'forge')
    return
  }
  const request = forgeRequest(draft)
  const plan = request ? previewForge(profile, request) : { error: '開枠の星晶が必要です。' }
  const title = confirming ? `${mode}の確定` : `${mode}の確認`
  const back = button('選び直す', draft.mode === 'fuse' ? 'forge-other-material' : 'forge-reselect')
  const options = material && fusionOptions(base, material)
  const selection = !confirming && options && options.choices.length ? `<fieldset class="forge-choices">
    <legend>素材から継ぐ能力（空き${Math.max(0, options.available)}枠）</legend>
    ${options.choices.map(flag => `<label><input type="checkbox" name="forge-inherit" value="${flag}"
      ${draft.inherit.includes(flag) ? 'checked' : ''} ${options.available <= 0 ? 'disabled' : ''}>${abilityNames[flag]}</label>`).join('')}
    </fieldset>` : ''
  const materialDef = material && items[material.id]
  const consumed = material && materialDef?.kind === 'relic' ? `<div class="forge-spend"><span>消費する素材</span>
    <strong>${itemIcon(materialDef)}${itemName(material)}</strong>
    <small>${rarities[materialDef.rarity]} · 攻撃 ${materialDef.attack + material.upgrade} · 防御 ${materialDef.defense + material.upgrade}</small>
    ${equipped(material) ? '<small>素材の装備は外れます。</small>' : ''}</div>` : ''
  if ('error' in plan) {
    modal(title, `${forgeCard('加工前', base)}${consumed}${selection}<p class="forge-message" role="status">${plan.error}</p>
      <div class="button-row">${back}${workshopBack}</div>`, 'forge')
    return
  }
  const after = items[plan.result.id]
  const changed = plan.result.id !== base.id
  const overCap = material && (base.upgrade + material.upgrade > forgeRules.maxUpgrade || base.upgrade + material.upgrade < forgeRules.minUpgrade)
  const resource = plan.tool
    ? `<div class="forge-spend"><span>消費する道具</span><strong>${itemIcon(items[plan.tool.id])}${itemName(plan.tool)} ×1</strong></div>`
    : `<div class="forge-spend"><span>消費する星片</span><strong>${plan.shards}</strong><small>所持 ${profile.home.shards}</small></div>`
  modal(title, `${changed ? '<p class="forge-special">特殊合成</p>' : ''}
    <div class="forge-compare">${forgeCard('加工前', base)}${forgeCard('加工後', plan.result)}</div>
    ${changed && after.kind === 'relic' ? `<p>発動効果 ${describeEffect(after.effect)}</p>` : ''}
    ${overCap ? `<p class="muted">強化値は ${forgeRules.minUpgrade}〜＋${forgeRules.maxUpgrade} に収まります。</p>` : ''}
    ${selection}${consumed}${resource}
    ${plan.blocked ? `<p class="forge-message" role="status">${plan.blocked}</p>` : ''}
    <div class="button-row">${confirming ? button('確認に戻る', 'forge-preview') : back}
      ${confirming ? button(draft.mode === 'cleanse' ? '侵蝕を解除する' : `${mode}する`, 'forge-execute', 'danger', !!plan.blocked) :
        button('確定へ', 'forge-review', 'primary', !!plan.blocked)}</div>`, confirming ? 'forge-confirm' : 'forge')
}

const atHarborShop = () => !profile.run && facility?.id === 'shop' && atStation(facility)
function showHarborShop(sell = false, message = '') {
  if (!atHarborShop()) return
  const home = profile.home
  const goods = sell ? home.carry.map(value => {
    const sale = shopSale(home.carry, home.gear, value.uid)
    const label = 'error' in sale ? sale.error : `${sale.price} 星貨`
    return itemRow(value, `shop-quote:sell:${value.uid}`, `<small>${label}</small>`, 'error' in sale)
  }).join('') : harborStock.map(({ id, price }) =>
    button(`${itemIcon(items[id])}<span class="row-name">${items[id].name}</span><small>${price} 星貨</small>`,
      `shop-quote:buy:${id}`, 'item-row', price > home.gold || usedSlots([...home.carry, item(0, id)]) > capacity(home.carry, home.gear))).join('')
  modal('道具屋', `<div class="sheet-summary"><span>手持ち ${home.gold} 星貨</span>
    <span>手荷物 ${usedSlots(home.carry)}/${capacity(home.carry, home.gear)}</span></div>
    <div class="button-row tab-row">${button('購入', 'harbor-shop:buy', sell ? '' : 'primary')}
    ${button('売却', 'harbor-shop:sell', sell ? 'primary' : '')}</div>
    ${message ? `<p role="status">${esc(message)}</p>` : ''}
    <div class="item-list">${goods || '<p class="muted">手荷物に道具がありません。</p>'}</div>`, 'harbor-shop')
}

function quoteHarborShop(kind: 'buy' | 'sell', key: string) {
  if (!atHarborShop() || sheetKind !== 'harbor-shop') return
  const home = profile.home
  const sale = kind === 'sell' ? shopSale(home.carry, home.gear, Number(key)) : undefined
  const listing = kind === 'buy' ? harborStock.find(entry => entry.id === key) : undefined
  if (sale && 'error' in sale) { showHarborShop(true, sale.error); return }
  const value = sale && 'held' in sale ? sale.held : undefined
  if (!value && !listing) return
  const verb = kind === 'sell' ? '売却' : '購入'
  const price = value ? salePrice(value) : listing!.price
  const def = items[value?.id ?? listing!.id]
  const after = home.gold + (kind === 'sell' ? price : -price)
  const worn = value && Object.values(home.gear).includes(value.uid)
  modal(`${verb}の確認`, `<p class="item-detail">${itemIcon(def)}<strong>${value ? itemName(value) : def.name}</strong></p>
    ${def.kind === 'supply' ? `<p>${def.label}</p>` : ''}
    ${worn ? '<p class="muted">売却時に装備から外れます。</p>' : ''}
    <div class="stat-row"><span>${verb}価格</span><strong>${price} 星貨</strong></div>
    <div class="stat-row"><span>取引後の手持ち</span><strong>${after} 星貨</strong></div>
    <div class="button-row">${button('戻る', `harbor-shop:${kind}`)}
    ${button(`${verb}する`, `shop-execute:${kind}:${key}`, kind === 'sell' ? 'danger' : 'primary')}</div>`, 'harbor-shop-confirm')
}

const vaultQuery: VaultQuery = { name: '', kind: '', family: '', rarity: '', order: 'new', upgrade: '', favorites: false }
const vaultSelection = new Set<number>()
const vaultPageSize = 24
let vaultDeposit = true
let vaultBatch = false
let vaultPage = 0

function showWarehouse(deposit = vaultDeposit) {
  if (!atVault()) return
  if (deposit !== vaultDeposit) {
    vaultSelection.clear()
    vaultBatch = false
    vaultPage = 0
  }
  vaultDeposit = deposit
  const { home } = profile
  modal('遺物倉庫', `<div class="sheet-summary"><span>保管 ${usedSlots(home.warehouse)} / ${storageCapacity(home)} 枠</span><span>預金 ${home.bank} 星貨</span></div>
    <div class="button-row tab-row">${button('預ける', 'warehouse', deposit ? 'primary' : '')}${button('取り出す', 'withdraw-list', deposit ? '' : 'primary')}
    ${button('星貨', 'bank')}${button('拡張', 'vault-expand', '', !storageQuote(home))}</div>
    <label class="vault-search">名前で検索 <input type="search" data-vault="name" value="${esc(vaultQuery.name)}" maxlength="100"></label>
    ${vaultOptions(vaultQuery)}<div data-vault-list></div>`, 'warehouse')
  updateVaultList()
}

function updateVaultList() {
  const target = sheet.querySelector('[data-vault-list]')
  if (!target) return
  const { home } = profile
  const groups = stackItems(filterVault(vaultDeposit ? home.carry : home.warehouse, vaultQuery), value => !!value.favorite)
  const pages = Math.max(1, Math.ceil(groups.length / vaultPageSize))
  vaultPage = Math.max(0, Math.min(vaultPage, pages - 1))
  const operation = vaultDeposit ? '預ける' : '取り出す'
  target.innerHTML = `<div class="sheet-summary"><span>${vaultBatch ? `${vaultSelection.size}個を選択` : `${groups.length}件`}</span>
    ${vaultBatch ? button('選択を解除', 'vault-batch') + button(`まとめて${operation}`, 'vault-batch-confirm', 'primary', !vaultSelection.size)
      : button('一括選択', 'vault-batch', 'utility', !groups.length)}</div>
    <div class="item-list">${groups.slice(vaultPage * vaultPageSize, (vaultPage + 1) * vaultPageSize).map(group => {
      const [value] = group
      const chosen = vaultSelection.has(value.uid)
      const count = group.length > 1 ? ` ×${group.length}` : ''
      const command = vaultBatch ? `vault-toggle:${group.map(entry => entry.uid).join(',')}` : `transfer:${value.uid}:${vaultDeposit ? 1 : 0}`
      return `<div class="vault-line${chosen ? ' vault-selected' : ''}">${itemRow(value, command,
        `<small>${vaultBatch ? chosen ? '選択済' : '選択' : operation}${count}</small>`, vaultDeposit && bound(home.gear, value))}
        ${button('詳細', `vault-item:${value.uid}`, 'utility')}</div>`
    }).join('') || '<p class="muted">条件に合う品はありません。</p>'}</div>
    ${pages > 1 ? `<div class="sheet-summary">${button('前のページ', 'vault-page:prev', '', vaultPage === 0)}
      <span>${vaultPage + 1} / ${pages}</span>${button('次のページ', 'vault-page:next', '', vaultPage + 1 >= pages)}</div>` : ''}`
}

function showVaultItem(uid: number) {
  if (!atVault()) return
  const { carry, warehouse } = profile.home
  const value = [...carry, ...warehouse].find(entry => entry.uid === uid)
  if (!value) return
  const def = items[value.id]
  const peers = def.kind === 'relic' ? [...carry, ...warehouse].filter(entry => entry.id === value.id && entry.uid !== uid)
    .sort((a, b) => b.upgrade - a.upgrade || a.uid - b.uid).slice(0, 24) : []
  const stats = def.kind === 'relic' ? `<p>${storageFamily(value)} · ${rarities[def.rarity]} · 攻撃 ${def.attack + value.upgrade} · 防御 ${def.defense + value.upgrade}</p>${relicSkills(value)}`
    : def.kind === 'supply' ? `<p>${esc(def.label)}</p>` : `<p>${describeBag(def)}</p>`
  modal(itemName(value), `<div class="item-detail">${visibleItemIcon(undefined, value)}<div>${stats}</div></div>
    <div class="button-row">${button(value.favorite ? 'お気に入り解除' : 'お気に入り登録', `vault-flag:favorite:${uid}`)}
      ${def.kind === 'relic' ? button(value.locked ? '保護解除' : '保護する', `vault-flag:locked:${uid}`) : ''}
      ${button('倉庫一覧へ', 'vault-back')}</div>
    ${def.kind === 'relic' && peers.length ? `<h3>同じ遺物と比較</h3><ul class="vault-compare">${peers.map(other => {
      const change = other.upgrade - value.upgrade
      const delta = change > 0 ? `+${change}` : change
      return `<li>${button(itemName(other), `vault-item:${other.uid}`, 'utility')}<span>${carry.includes(other) ? '手荷物' : '保管中'} · 攻撃 ${def.attack + other.upgrade} · 防御 ${def.defense + other.upgrade}（差 ${delta}）</span>${relicSkills(other)}</li>`
    }).join('')}</ul>` : ''}`, 'vault-item')
}
const atVault = () => !profile.run && facility?.id === 'vault' && atStation(facility)
function showBank(mode: BankMode, message = '') {
  if (!atVault()) return
  modal('星貨の預金', bankView(profile.home, mode), 'bank')
  const panel = bankPanel(sheet)!
  updateBank(panel, profile.home, message)
}

function currentBank() {
  if (sheet.open && sheetKind === 'bank' && atVault()) return bankPanel(sheet)
}
function chooseDungeon() {
  const gate = facility
  if (gate?.id !== 'star-gate' || !atStation(gate)) return
  const carried = usedSlots(profile.home.carry)
  const available = dungeons.find(dungeon => canAccess(profile, 'dungeon', dungeon))
  const full = carried > capacity(profile.home.carry, profile.home.gear)
  modal('星門', `<fieldset class="departure-list"><legend>ダンジョン</legend>
    ${dungeons.map(dungeon => {
      const unlocked = canAccess(profile, 'dungeon', dungeon)
      const prerequisite = dungeons.find(entry => entry.id === dungeon.unlockAfter)
      const mode = dungeon.identification === 'none' ? '未識別' : dungeon.identification === 'partial' ? '一部未識別' : '識別済み'
      return `
      <label class="departure-option${unlocked ? '' : ' departure-locked'}">${icon('harborFacilities', gate.art)}
        <span><strong>${dungeon.name}</strong>${unlocked ? '' : '<span class="departure-lock-label">未解放</span>'}
          <small>${dungeon.endless ? '階層無制限' : `全${dungeon.floors}階層`} ・ ${dungeon.carry ? '持込可' : '持込不可'} ・ ${mode}${dungeon.boss ? ' ・ ボス戦' : ''}</small>
          ${dungeon.noNaturalRecovery ? '<small>HP自然回復なし</small>' : ''}
          ${unlocked ? '' : `<small>${prerequisite?.name ?? '前のダンジョン'}の踏破で解放</small>`}</span>
        <input type="radio" name="dungeon" value="${dungeon.id}" ${unlocked ? '' : 'disabled'} ${dungeon === available ? 'checked' : ''}></label>`
    }).join('')}
      </fieldset><div class="sheet-summary"><span>手荷物 ${carried} / ${capacity(profile.home.carry, profile.home.gear)} 枠</span>
      ${button('手荷物を見る', 'bag', 'utility')}</div>
      ${full ? '<p>出発するには、倉庫か道具屋で手荷物を整理してください。</p>' : ''}
      <div class="button-row">${button('星門をくぐる', 'depart', 'primary', !available || full)}</div>`, 'departure')
}
function showMap() {
  if (!profile.run) return
  modal('地図', `<canvas class="map-large" role="img" aria-label="発見済みのマス" width="200"></canvas>
   <div class="legend"><span style="--dot:#e8fcf7">ミオ</span><span style="--dot:#e4bd70">道具</span>
   <span style="--dot:#ec7a91">敵</span><span style="--dot:#aff39f">階段</span><span style="--dot:#b98acd">罠</span></div>`)
  miniMap(sheet.querySelector('canvas')!, profile.run)
}
function showSettings() {
  const { settings } = profile
  modal('設定', `<div class="stat-row"><span>音声</span>${button(settings.sound ? 'オン' : 'オフ', 'sound')}</div>
    <label class="stat-row">BGM音量 <input type="range" min="0" max="100" value="${settings.music}" data-volume="music"></label>
    <label class="stat-row">効果音量 <input type="range" min="0" max="100" value="${settings.effects}" data-volume="effects"></label>
    <label class="stat-row">環境音量 <input type="range" min="0" max="100" value="${settings.ambience ?? 30}" data-volume="ambience"></label>
    <div class="stat-row"><span>演出速度</span>${button(settings.fastEffects ? '速い' : '標準', 'effects-speed')}</div>
    <div class="stat-row"><span>移動操作</span>${button(settings.pad ? 'テンキー表示' : 'タップ移動', 'toggle-pad')}</div>
    <p class="muted">攻撃は隣の敵を狙います。敵をタップして狙いを指定し、もう一度タップして解除できます。</p>
    ${profile.run || debugMode ? '' : `<div class="button-row">${Array.from({ length: slotCount }, (_, i) => button(`セーブ ${i + 1}`, `slot:${i + 1}`, i + 1 === currentSlot ? 'primary' : '', !db)).join('')}</div>`}
    ${screen() === 'harbor' && !debugMode ? `<div class="button-row">${button('バックアップ出力', 'export')}${button('復元', 'import', '', !db)}<input type="file" accept=".json,application/json" id="import-file" hidden></div>` : ''}
    ${__DEBUG_TOOLS__ && debug ? `<div class="stat-row">${button('デバッグモード', 'debug-open', '', !db)}
      ${debugMode ? button('通常プレイに戻る', 'debug-exit') : ''}</div>` : ''}
    <div class="stat-row"><span class="muted">${esc(storageStatus)}</span>${button('ライセンス', 'licenses', 'utility')}</div>`, 'settings')
}

const debugSessionKey = 'star-tide-labyrinth-debug-tab'

function showDebug(message = '', relic?: number) {
  if (!debug) return
  if (debugMode) modal('デバッグモード', debug.debugView(profile, debugPanel, message, relic), 'debug')
  else modal('デバッグモード', `${message ? `<p role="status">${esc(message)}</p>` : ''}${debug.debugEntry(currentSlot)}`, 'debug-entry')
}

async function switchPlayMode(enabled: boolean, replace?: 'copy' | 'reset', reopen = true) {
  if (!debug || !db) return
  busy = true
  let incoming: IDBDatabase | undefined
  try {
    const slot = enabled ? 1 : normalSlot
    incoming = await openStore(enabled)
    const snapshot = await load(incoming, slot)
    if (replace) {
      if (!enabled || (replace === 'copy' && debugMode) || (replace === 'reset' && !debugMode)) return
      const source = replace === 'copy' ? (await load(db, currentSlot)).profile : undefined
      snapshot.profile = debugProfile(source)
      snapshot.revision = await save(incoming, slot, snapshot.profile, snapshot.revision, true)
      snapshot.recovered = false
    }
    if (enabled && !debugMode) normalAtHarbor = harborEntered
    closeSheet()
    pendingImport = undefined
    discoveryBanner?.remove()
    discoveryBanner = undefined
    deathView = undefined
    playback = undefined
    flash = undefined
    db.close()
    db = incoming
    incoming = undefined
    debugMode = enabled
    harborEntered = enabled || normalAtHarbor
    readSnapshot(snapshot, slot)
    try {
      if (enabled) sessionStorage.setItem(debugSessionKey, String(normalSlot))
      else sessionStorage.removeItem(debugSessionKey)
    } catch { /* The separate save remains available. */ }
    syncMusic()
    if (enabled && reopen) {
      debugPanel = 'wallet'
      showDebug(replace === 'reset' ? 'デバッグセーブを初期化しました。' : '')
    }
  } catch {
    const message = enabled ? 'デバッグセーブを開けませんでした。' : '通常セーブを開けませんでした。'
    if (reopen) showDebug(message)
    else notice = message
  } finally {
    incoming?.close()
    busy = false
    render()
  }
}

async function editDebug(action: DebugAction) {
  if (!debug || !debugMode || !db || inputLocked() || sheetKind !== 'debug') return
  sheet.querySelector('.debug-message')?.remove()
  let error: string | undefined
  const ok = await commit(candidate => {
    if (!candidate.debug) return false
    error = debug.applyDebug(candidate, action)
    return error === undefined
  })
  if (ok && (action.type === 'floor' || action.type === 'boss-fight')) {
    selected = undefined
    aim = undefined
    sleepSaveFailed = false
    closeSheet()
    render()
  } else if (sheetKind === 'debug') {
    showDebug(error ?? (ok ? '反映しました。' : notice || '保存できませんでした。'), action.type === 'relic' ? action.uid : undefined)
  }
}
function showDungeonShop(sell = false) {
  const run = profile.run
  if (!run || !shopOpen(run)) return
  const debt = shopDebt(run)
  const rows = sell ? run.player.inventory.map(value => {
    const quote = shopSale(run.player.inventory, run.player.gear, value.uid)
    const blocked = isUnknown(run, value) || unpaidPrice(run, value.uid) !== undefined
    const label = blocked ? '売却できません' : 'error' in quote ? quote.error : `星貨 ${quote.price}`
    return itemRow(value, `dungeon-sale-quote:${value.uid}`, `<small>${label}</small>`, blocked || 'error' in quote)
  }).join('') : run.player.inventory.filter(value => unpaidPrice(run, value.uid) !== undefined).map(value =>
    `<div class="item-row">${visibleItemIcon(run, value)}<span class="row-name">${itemName(value)}</span><small>星貨 ${unpaidPrice(run, value.uid)}</small></div>`).join('')
  modal('灯商いの店', `<div class="sheet-summary"><strong>星貨 ${run.player.gold}</strong><span>未払い ${debt}</span></div>
    <div class="button-row tab-row">${button('精算', 'dungeon-shop', sell ? '' : 'primary')}
      ${button('売却', 'dungeon-shop:sell', sell ? 'primary' : '')}</div>
    <div class="item-list">${rows || `<p>${sell ? '手荷物に道具がありません。' : '買いたい品を床から拾って、店で精算します。'}</p>`}</div>
    ${sell ? '' : `<div class="button-row">${button(`星貨 ${debt} で精算する`, 'dungeon-pay', 'primary', !debt || run.player.gold < debt)}</div>`}`, 'dungeon-shop')
}

function showGate() {
  const run = profile.run
  if (!run || !run.floor.gate || !same(run.floor.gate, run.player)) return
  if (shopBlocksReturn(run)) {
    modal('帰還星門', '<p>店の精算が済んでいないか、追跡中のため開けません。</p>')
    return
  }
  modal('帰還星門', `<p>最大 ${returnSlots(run)} 点を選べます。選ばない品は迷宮に残ります。</p>
    <div class="item-list">${inventory().map(value => {
      const fixed = bound(run.player.gear, value)
      return `<label class="item-row">${visibleItemIcon(run, value)}<span class="row-name">${itemName(value)}</span>
        ${fixed ? '<small class="relic-erosion">侵蝕で固定</small>' : ''}
        <input type="checkbox" value="${value.uid}" aria-label="${itemName(value)}" ${fixed ? 'checked disabled' : ''}></label>`
    }).join('')}</div>
    <div class="button-row">${button('取消', 'close')}${button('選んだ品で帰還', 'return-gate', 'primary')}</div>`)
}
function showUse(uid: number) {
  const value = inventory().find(entry => entry.uid === uid)
  if (!value) return
  const def = items[value.id]
  if (def.kind === 'bag') return
  if (def.kind === 'relic' && profile.run?.player.statuses.seal) return
  if (isUnknown(profile.run, value)) {
    confirm('未識別の遺物を発動', '1ターン使って正体を調べます。発動できる場合は効果が起き、遺物が消滅することがあります。',
      `use:${uid}`, '発動して識別', true)
    return
  }
  const effect = def.effect
  if (effect.type === 'return' && profile.run && shopBlocksReturn(profile.run)) {
    modal('帰還できません', '<p>店の精算が済んでいないか、追跡中です。</p>')
    return
  }
  if (effect.type === 'appraise' || effect.type === 'cleanse') {
    const appraise = effect.type === 'appraise'
    const eligible = inventory().filter(entry => items[entry.id].kind === 'relic' && (appraise
      ? isUnknown(profile.run, entry) || !entry.erosionKnown : !isUnknown(profile.run, entry) && knownErosion(entry)))
    modal(appraise ? '識別する遺物' : '侵蝕を解除する遺物', `<div class="item-list">
      ${eligible.map(entry => itemRow(entry, `ritual-target:${uid}:${entry.uid}`)).join('') ||
        `<p class="muted">${appraise ? '未識別・未判定の遺物がありません。' : '侵蝕が判明した遺物がありません。'}</p>`}</div>`)
  } else if (effect.type === 'fuse' || effect.type === 'expand') {
    if (profile.run) beginForge(effect.type, uid)
  } else if (effect.type === 'shove' && profile.run) {
    const run = profile.run
    const targets = run.floor.enemies.filter(enemy => canShoveTarget(run, enemy, effect.pull))
    modal(effect.pull ? '引き寄せる敵' : '吹き飛ばす敵', `<div class="item-list">${targets.map(enemy =>
      button(enemy.awake ? enemies[enemy.id].name : '宝箱', `${def.kind === 'relic' && value.upgrade === 0 ? 'use-target-review' : 'use-target'}:${uid}:${enemy.uid}`, enemy.uid === selected ? 'primary' : '')
    ).join('') || '<p class="muted">対象になる敵がいません。</p>'}</div>`)
  } else if (effect.type === 'upgrade') {
    const gear = currentGear()
    modal('どの装備を強化する？', `<div class="item-list">${shopSlots.map(key => {
      const worn = inventory().find(entry => entry.uid === gear[key])
      return worn ? itemRow(worn, `use:${uid}:${key}`, `<small>${slotNames[key]}</small>`) : ''
    }).join('') || '<p class="muted">先に遺物を装備してください。</p>'}</div>`)
  } else if (effect.type === 'return') {
    confirm('星門へ帰還', '残りの道具と星貨をすべて持ち帰ります。', `use:${uid}`, '帰還')
  } else if (def.kind === 'relic' && value.upgrade === 0) {
    confirm('遺物を発動', `${def.name}は発動すると消滅します。`, `use:${uid}`, '発動', true)
  } else {
    closeSheet()
    void perform({ type: 'use', uid, target: selected })
  }
}
function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' }))
  link.download = `star-tide-labyrinth-${currentSlot}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}

async function command(raw: string) {
  if (inputLocked()) return
  sound.unlock()
  syncMusic()
  const [cmd, arg, extra] = raw.split(':')
  const uid = Number(arg)
  const wasSettings = sheetKind === 'settings'
  stop()
  if (__DEBUG_TOOLS__ && debug && cmd.startsWith('debug-')) {
    switch (cmd) {
      case 'debug-open': showDebug(); return
      case 'debug-panel':
        if (debugMode && Object.hasOwn(debug.panels, arg)) { endAudition(); debugPanel = arg as Panel; showDebug() }
        return
      case 'debug-sound':
        if (debugMode && Object.hasOwn(debug.samples, arg)) sound.play(arg as keyof typeof debug.samples)
        return
      case 'debug-song':
        if (debugMode && arg === 'stop') endAudition()
        else if (debugMode && Object.hasOwn(tracks, arg)) { previewMusic = arg as MusicScene; syncMusic() }
        return
      case 'debug-enter':
        if (!debugMode && sheetKind === 'debug-entry') await switchPlayMode(true)
        return
      case 'debug-copy':
        if (!debugMode && sheetKind === 'debug-entry') confirm('通常セーブを複製',
          `通常セーブ ${currentSlot} の内容で、デバッグ専用の枠を置き換えます。`, 'debug-copy-confirm', '複製して開く', true)
        return
      case 'debug-copy-confirm':
        if (!debugMode && sheetKind === 'detail') await switchPlayMode(true, 'copy')
        return
      case 'debug-exit':
        if (debugMode) await switchPlayMode(false)
        return
      case 'debug-reset':
        if (debugMode && sheetKind === 'debug') confirm('デバッグセーブの初期化',
          'デバッグ用の持ち物と進行を初期状態に戻します。', 'debug-reset-confirm', '初期化する', true)
        return
      case 'debug-reset-confirm':
        if (debugMode && sheetKind === 'detail') await switchPlayMode(true, 'reset')
        return
    }
  }
  switch (cmd) {
    case 'close': closeSheet(); render(); return
    case 'sleep-retry': sleepSaveFailed = false; render(); return
    case 'enter-harbor':
    case 'title':
      if (profile.run) return
      harborEntered = cmd === 'enter-harbor'
      facility = undefined
      harborWalk.place(plazaStart)
      syncMusic()
      render()
      return
    case 'facility': {
      if (screen() !== 'harbor' || facility) return
      const site = facilities.find(site => site.id === arg)
      if (!site || !canAccess(profile, 'facility', site)) return
      new Image().src = site.interior
      harborWalk.go(rooms[site.id].door, () => {
        facility = site
        harborWalk.place(roomStart, 4)
        render()
      })
      return
    }
    case 'harbor-map': {
      const site = facility
      if (!site) return
      harborWalk.go(roomExit, () => {
        facility = undefined
        harborWalk.place(rooms[site.id].door)
        render()
      })
      return
    }
    case 'station': {
      const site = facility
      if (!site) return
      harborWalk.go(rooms[site.id].station, () => {
        if (site.id === 'star-gate') chooseDungeon()
        if (site.id === 'vault') showWarehouse()
        if (site.id === 'forge') showWorkshop()
        if (site.id === 'shop') showHarborShop()
        if (site.id === 'archive') showArchive()
        if (site.id === 'monument') showMonument()
        if (site.id === 'mio-room') showMioRoom()
      })
      return
    }
    case 'choose-dungeon': chooseDungeon(); return
    case 'depart':
    case 'depart-final': {
      if (facility?.id !== 'star-gate' || !atStation(facility) ||
        sheetKind !== (cmd === 'depart' ? 'departure' : 'departure-confirm')) return
      const id = cmd === 'depart-final' ? arg : sheet.querySelector<HTMLInputElement>('input[name="dungeon"]:checked')?.value
      const dungeon = dungeons.find(entry => entry.id === id)
      if (!dungeon || !canAccess(profile, 'dungeon', dungeon)) return
      if (!dungeon.carry && cmd === 'depart') {
        modal(dungeon.name, `<p>手荷物・装備・星貨を港に残し、Lv.1で探索を始めます。</p>
          <p>永続強化の補正はこの探索では適用されません。</p>
          <div class="button-row">${button('戻る', 'choose-dungeon')}${button('持ち込まず出発', `depart-final:${dungeon.id}`, 'primary')}</div>`, 'departure-confirm')
        return
      }
      closeSheet()
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]
      await commit(next => start(next, seed, dungeon), 'floor')
      return
    }
    case 'forge': showWorkshop(); return
    case 'training': showTraining(); return
    case 'training-preview':
      if (Object.hasOwn(trainingRules, arg)) previewTraining(arg as TrainingStat)
      return
    case 'training-commit':
      if (atWorkshop() && sheetKind === 'training-preview' && Object.hasOwn(trainingRules, arg)) {
        const ok = await commit(next => train(next, arg as TrainingStat), 'level')
        showTraining(ok ? '強化しました。' : '星片の残高と強化段階を確認してください。')
      }
      return
    case 'archive': showArchive(Object.hasOwn(archiveTabs, arg) ? arg as ArchiveTab : 'relic'); return
    case 'monument': showMonument(Object.hasOwn(monumentTabs, arg) ? arg as MonumentTab : 'records'); return
    case 'mio-room': showMioRoom(arg === 'music'); return
    case 'wear':
      if (atMioRoom() && sheetKind === 'mio-room' && Object.hasOwn(costumes, arg)) {
        await commit(next => wear(next, arg as Costume))
        showMioRoom()
      }
      return
    case 'audition':
      if (atMioRoom() && sheetKind === 'mio-room') {
        if (arg === 'stop') endAudition()
        else if (Object.hasOwn(tracks, arg)) {
          previewMusic = arg as MusicScene
          sound.unlock()
          syncMusic()
        }
        showMioRoom(true)
      }
      return
    case 'set-title':
      if (!profile.run && facility?.id === 'monument' && atStation(facility) && sheetKind === 'monument') {
        await commit(next => chooseTitle(next.home, arg || ''))
        showMonument('titles')
      }
      return
    case 'harbor-shop': showHarborShop(arg === 'sell'); return
    case 'shop-quote':
      if (arg === 'buy' || arg === 'sell') quoteHarborShop(arg, extra)
      return
    case 'shop-execute': {
      if (!atHarborShop() || sheetKind !== 'harbor-shop-confirm' || (arg !== 'buy' && arg !== 'sell')) return
      let error: string | undefined
      const ok = await commit(next => {
        if (next.run) return false
        error = arg === 'buy' ? harborPurchase(next.home, extra) : harborSale(next.home, Number(extra))
        return error === undefined
      }, 'item')
      if (sheet.open) showHarborShop(arg === 'sell', ok ? (arg === 'sell' ? '売却しました。' : '購入しました。') : error ?? notice)
      return
    }
    case 'forge-start':
      if (atWorkshop() && sheetKind === 'workshop' && Object.hasOwn(forgeNames, arg)) beginForge(arg as ForgeDraft['mode'])
      return
    case 'forge-base':
    case 'forge-reselect':
    case 'forge-material':
    case 'forge-other-material': {
      const draft = forgeDraft
      if (!draft || sheetKind !== 'forge') return
      if (cmd === 'forge-base' || cmd === 'forge-reselect') draft.base = cmd === 'forge-base' ? uid : undefined
      draft.material = undefined
      draft.inherit = []
      if (cmd === 'forge-material') {
        const base = inventory().find(value => value.uid === draft.base)
        const material = inventory().find(value => value.uid === uid)
        if (!base || !material || base === material || material.locked || items[material.id].kind !== 'relic' ||
          bound(currentGear(), material) || isUnknown(profile.run, base) || isUnknown(profile.run, material)) return
        draft.material = uid
        const options = fusionOptions(base, material)
        draft.inherit = options.choices.slice(0, Math.max(0, options.available))
      }
      showForge()
      return
    }
    case 'forge-review':
      if (sheetKind === 'forge') showForge(true)
      return
    case 'forge-preview':
      if (sheetKind === 'forge-confirm') showForge()
      return
    case 'forge-execute': {
      const draft = forgeDraft
      if (!draft || sheetKind !== 'forge-confirm' || (!profile.run && !atWorkshop())) return
      const request = forgeRequest(draft)
      if (!request) return
      const plan = previewForge(profile, request)
      if ('error' in plan || plan.blocked) { showForge(); return }
      closeSheet()
      if (profile.run) await perform({ type: 'forge', request })
      else if (await commit(next => applyForge(next, request), request.type === 'cleanse' ? 'cleanse' : 'item', 'forge')) {
        modal(request.type === 'cleanse' ? '侵蝕解除完了' : '加工完了',
          `<div class="${request.type === 'cleanse' ? 'ritual-result' : ''}">${forgeCard('加工後', plan.result)}</div>
          <div class="button-row">${button('工房へ', 'forge')}</div>`, 'forge-result')
      }
      return
    }
    case 'bag': aim = undefined; showBag(); return
    case 'shots': showBag(true); return
    case 'map': showMap(); return
    case 'status': showStatus(); return
    case 'settings': showSettings(); return
    case 'board-reload': if (profile.run && !updateBoard) location.reload(); return
    case 'licenses': modal('ライセンス', `<pre class="notices">${esc(thirdParty)}</pre>`); return
    case 'item': showItem(uid); return
    case 'item-favorite':
      if (await commit(next => {
        const value = (next.run?.player.inventory ?? next.home.carry).find(entry => entry.uid === uid)
        if (!value || (next.run && unpaidPrice(next.run, uid))) return false
        if (value.favorite) delete value.favorite
        else value.favorite = true
        return true
      })) showItem(uid)
      return
    case 'item-lock':
      if (await commit(next => {
        const value = (next.run?.player.inventory ?? next.home.carry).find(entry => entry.uid === uid)
        if (!value || items[value.id].kind !== 'relic') return false
        if (value.locked) delete value.locked
        else value.locked = true
        return true
      })) showItem(uid)
      return
    case 'warehouse': showWarehouse(true); return
    case 'withdraw-list': showWarehouse(false); return
    case 'vault-back': showWarehouse(); return
    case 'vault-page':
      if (sheetKind === 'warehouse') { vaultPage += arg === 'prev' ? -1 : 1; updateVaultList() }
      return
    case 'vault-item': showVaultItem(uid); return
    case 'vault-flag': {
      if (!atVault() || sheetKind !== 'vault-item' || (arg !== 'favorite' && arg !== 'locked')) return
      const id = Number(extra)
      const ok = await commit(next => {
        const value = [...next.home.carry, ...next.home.warehouse].find(entry => entry.uid === id)
        if (!value || next.run || (arg === 'locked' && items[value.id].kind !== 'relic')) return false
        if (value[arg]) delete value[arg]
        else value[arg] = true
        return true
      })
      if (ok && sheet.open) showVaultItem(id)
      return
    }
    case 'vault-batch':
      if (atVault() && sheetKind === 'warehouse') { vaultBatch = !vaultBatch; vaultSelection.clear(); updateVaultList() }
      return
    case 'vault-toggle': {
      if (!atVault() || sheetKind !== 'warehouse' || !vaultBatch) return
      const ids = arg.split(',').map(Number)
      if (vaultSelection.has(ids[0])) ids.forEach(id => vaultSelection.delete(id))
      else ids.forEach(id => vaultSelection.add(id))
      updateVaultList()
      return
    }
    case 'vault-batch-confirm':
      if (atVault() && sheetKind === 'warehouse' && vaultBatch && vaultSelection.size) {
        const operation = vaultDeposit ? '預ける' : '取り出す'
        modal('道具をまとめて移動', `<p>${vaultSelection.size}個の道具を${operation}。</p>
          <div class="button-row">${button('戻る', 'vault-back')}${button(operation, 'vault-batch-apply', 'primary')}</div>`, 'vault-batch-confirm')
      }
      return
    case 'vault-batch-apply': {
      if (!atVault() || sheetKind !== 'vault-batch-confirm') return
      const ok = await commit(next => !next.run && transferItems(next.home, [...vaultSelection], vaultDeposit))
      if (ok) vaultSelection.clear()
      else toast('空き枠と装備中の道具を確認してください。')
      if (sheet.open) showWarehouse()
      return
    }
    case 'vault-expand': {
      const quote = atVault() && storageQuote(profile.home)
      if (sheetKind !== 'warehouse' || !quote) return
      modal('倉庫を拡張', `<p>${quote.current}枠 → ${quote.next}枠</p><p>必要な星片 ${quote.cost} ／ 所持 ${profile.home.shards}</p>
        <div class="button-row">${button('戻る', 'vault-back')}${button('拡張する', 'vault-expand-apply', 'primary', profile.home.shards < quote.cost)}</div>`, 'vault-expand')
      return
    }
    case 'vault-expand-apply':
      if (atVault() && sheetKind === 'vault-expand') {
        await commit(next => !next.run && expandStorage(next.home))
        if (sheet.open) showWarehouse()
      }
      return
    case 'bank': showBank(arg === 'withdraw' ? 'withdraw' : 'deposit'); return
    case 'bank-step': {
      const panel = currentBank()
      if (!panel) return
      const step = bankSteps.find(value => String(value) === arg)
      if (arg !== 'all' && step === undefined) return
      const amount = step === undefined ? bankLimit(profile.home, panel.mode) : (bankAmount(panel.input.value) ?? 0) + step
      panel.input.value = String(amount)
      updateBank(panel, profile.home)
      return
    }
    case 'bank-transfer': {
      const panel = currentBank()
      const amount = panel && bankAmount(panel.input.value)
      if (!panel || amount === undefined) return
      const ok = await commit(next => !next.run && moveGold(next.home, panel.mode, amount))
      if (currentBank()) {
        if (ok) showBank(panel.mode, panel.mode === 'deposit' ? '星貨を預けました。' : '星貨を引き出しました。')
        else updateBank(panel, profile.home, notice || '星貨を移動できませんでした。')
      }
      return
    }
    case 'transfer': {
      if (facility?.id !== 'vault' || !atStation(facility)) return
      if (!await commit(next => !next.run && transfer(next.home, uid, extra === '1'))) toast('空き枠を確認してください。')
      showWarehouse(extra === '1')
      return
    }
    case 'log':
      if (profile.run) {
        const trapHistory = [...(profile.run.trapHistory ?? [])].reverse()
        const regular = profile.run.log.filter(line => !trapHistory.some(event => event.text === line))
        modal('行動履歴', `${trapHistory.length ? `<h3>罠の記録</h3><ol class="history">${trapHistory.map(event =>
          `<li><small>${event.turn}T</small> ${esc(event.text)}</li>`).join('')}</ol><h3>その他の行動</h3>` : ''}
          <ol class="history">${regular.map(line => `<li>${esc(line)}</li>`).join('')}</ol>`)
      }
      return
    case 'enemy': {
      const enemy = profile.run?.floor.enemies.find(value => value.uid === selected)
      if (!enemy) return
      const def = enemies[enemy.id]
      modal(enemy.awake ? def.name : '宝箱', enemy.awake
        ? `<div class="item-detail">${enemyIcon(def)}<p>${def.hint} HP ${enemy.hp} / ${def.hp}</p></div>`
        : '<p>ふたの金具が微かに動いた。</p>')
      return
    }
    case 'wait': closeSheet(); await perform({ type: 'wait' }); return
    case 'attune': closeSheet(); await perform({ type: 'attune' }); return
    case 'dungeon-shop': showDungeonShop(arg === 'sell'); return
    case 'dungeon-pay':
      if (sheetKind !== 'dungeon-shop') return
      closeSheet()
      await perform({ type: 'shop-pay' })
      return
    case 'dungeon-sale-quote': {
      const run = profile.run
      if (!run || !shopOpen(run) || sheetKind !== 'dungeon-shop') return
      const quote = shopSale(run.player.inventory, run.player.gear, uid)
      if ('error' in quote || isUnknown(run, quote.held) || unpaidPrice(run, uid) !== undefined) return
      confirm('店に売る', `${itemName(quote.held)}を売って星貨 ${quote.price} を受け取ります。`, `dungeon-sell:${uid}`, '売却する', true)
      return
    }
    case 'dungeon-sell': closeSheet(); await perform({ type: 'shop-sell', uid }); return
    case 'shop-leave': {
      const to = { x: uid, y: Number(extra) }
      if (profile.run && leavingWithDebt(profile.run, to)) {
        closeSheet()
        await perform({ type: 'move', to })
      }
      return
    }
    case 'pick': closeSheet(); await perform({ type: 'pick' }); return
    case 'dir': await direction(directions[uid]); return
    case 'attack': closeSheet(); await perform({ type: 'attack', target: selected }); return
    case 'open': closeSheet(); await perform({ type: 'open', at: { x: uid, y: Number(extra) } }); return
    case 'stairs': {
      if (!profile.run || sealClosed(profile.run)) return
      const clear = finalFloor(profile.run.dungeon, profile.run.depth)
      confirm(clear ? '最深部の星門' : '下り階段',
        clear ? '星門を通ると探索を踏破し、星片を獲得します。' : '次の階から、この階には戻れません。',
        'descend', clear ? '踏破する' : '降りる')
      return
    }
    case 'descend': closeSheet(); await perform({ type: 'descend' }); return
    case 'gate': showGate(); return
    case 'return-gate': {
      const chosen = [...sheet.querySelectorAll<HTMLInputElement>('input:checked')].map(input => Number(input.value))
      if (chosen.length > (profile.run ? returnSlots(profile.run) ?? 0 : 0)) {
        sheet.querySelector('p')!.textContent = '選択数が上限を超えています。'
        return
      }
      closeSheet()
      await perform({ type: 'gate', chosen })
      return
    }
    case 'equip':
    case 'unequip': {
      const slot = (cmd === 'equip' ? extra : arg) as Slot
      const action: Action = cmd === 'equip' ? { type: 'equip', uid, slot } : { type: 'unequip', slot }
      if (profile.run) {
        closeSheet()
        await perform(action)
      } else {
        const ok = await commit(next => {
          const gear = changeGear(next.home.carry, next.home.gear, cmd === 'equip' ? uid : undefined, slot)
          if (!gear) return false
          next.home.gear = gear
          const equipped = cmd === 'equip' && next.home.carry.find(entry => entry.uid === uid)
          if (equipped) {
            revealRelic(undefined, equipped)
            catalogueItem(next.home, equipped, undefined, 'used')
          }
          return true
        })
        if (!ok) toast('装備変更後の空き枠を確認してください。')
        showBag()
      }
      return
    }
    case 'use-menu': showUse(uid); return
    case 'use-target-review': {
      const relic = inventory().find(entry => entry.uid === uid)
      if (relic) confirm('遺物を発動', `${itemName(relic)}は発動すると消滅します。`, `use-target:${uid}:${extra}`, '発動', true)
      return
    }
    case 'use-target':
      closeSheet()
      if (!await perform({ type: 'use', uid, target: Number(extra) })) toast('敵を動かせる空きマスがありません。')
      return
    case 'ritual-target': {
      const tool = inventory().find(entry => entry.uid === uid)
      const target = inventory().find(entry => entry.uid === Number(extra))
      if (!profile.run || !tool || !target || (tool.id !== relicRules.appraisal && tool.id !== relicRules.purification)) return
      const type = tool.id === relicRules.appraisal ? 'appraise' : 'cleanse'
      confirm(type === 'appraise' ? '識別する' : '侵蝕を解除する',
        `${itemName(target)}に${items[tool.id].name}を1枚使います。`, `${type}:${uid}:${target.uid}`, '星符を使う')
      return
    }
    case 'appraise':
    case 'cleanse':
      closeSheet()
      await perform({ type: cmd, uid, itemTarget: Number(extra) })
      return
    case 'use':
      closeSheet()
      await perform({ type: 'use', uid, target: selected, upgradeSlot: extra as Slot | undefined })
      return
    case 'drop-confirm':
      confirm('道具を置く', '足元の床に残します。階層を移動すると回収できません。', `drop:${uid}`, '置く')
      return
    case 'swap-confirm':
      confirm('足元の道具と交換', 'この道具を足元の道具と入れ替えます。', `swap:${uid}`, '交換')
      return
    case 'throw-confirm':
      confirm('投擲', '命中した道具は消滅します。', `aim:throw:${uid}`, '方向を選ぶ')
      return
    case 'drop':
    case 'swap':
      closeSheet()
      await perform({ type: cmd, uid })
      return
    case 'aim':
      if (!profile.run) return
      aim = { uid: Number(extra), type: arg === 'shot' ? 'shot' : 'throw' }
      closeSheet(); render()
      return
    case 'cancel-aim': aim = undefined; render(); return
    case 'effects-speed':
      await commit(next => { next.settings.fastEffects = !next.settings.fastEffects; return true })
      if (sheet.open) showSettings()
      return
    case 'sound':
    case 'toggle-pad':
      await commit(next => {
        if (cmd === 'sound') next.settings.sound = !next.settings.sound
        else next.settings.pad = !next.settings.pad
        return true
      })
      if (wasSettings) showSettings()
      return
    case 'slot':
      if (!db || profile.run || debugMode) return
      busy = true
      try { await loadSlot(uid); closeSheet(); render(); showSettings() }
      catch { toast('セーブを開けませんでした。') }
      finally { busy = false; syncMusic(); render() }
      return
    case 'export': if (screen() === 'harbor' && !debugMode) download(); return
    case 'import': if (screen() === 'harbor' && !debugMode) sheet.querySelector<HTMLInputElement>('#import-file')?.click(); return
  }
}
let pendingImport: Profile | undefined
let blockedPress = false
document.addEventListener('pointerdown', () => { blockedPress = inputLocked() }, { capture: true })
document.addEventListener('click', event => {
  const discarded = blockedPress && event instanceof MouseEvent && event.detail > 0
  blockedPress = false
  if (discarded || inputLocked()) return
  if (!(event.target instanceof Element)) return
  const cmd = event.target.closest<HTMLButtonElement>('button[data-cmd]')?.dataset.cmd
  if (cmd === 'restore' && pendingImport && screen() === 'harbor' && !debugMode) {
    const recovery = pendingImport
    closeSheet()
    pendingImport = undefined
    void commit(next => { Object.assign(next, recovery); return true })
  } else if (cmd) void command(cmd)
  else if (screen() === 'harbor' && !sheet.open && event.target.closest('.field-stage')) {
    harborWalk.aim(event.clientX, event.clientY)
  }
})
document.addEventListener('pointerdown', () => {
  sound.unlock()
  syncMusic()
}, { once: true })
sheet.addEventListener('input', event => {
  const panel = currentBank()
  if (panel && event.target === panel.input) updateBank(panel, profile.home)
  if (sheetKind === 'warehouse' && event.target instanceof HTMLInputElement && event.target.dataset.vault === 'name') {
    vaultQuery.name = event.target.value
    vaultSelection.clear()
    vaultPage = 0
    updateVaultList()
  }
})
document.addEventListener('change', async event => {
  const source = event.target
  if (sheetKind === 'warehouse' && (source instanceof HTMLInputElement || source instanceof HTMLSelectElement)) {
    const key = source.dataset.vault
    if (source instanceof HTMLInputElement && key === 'favorites') vaultQuery.favorites = source.checked
    else if (key === 'kind' || key === 'family' || key === 'rarity' || key === 'upgrade' || key === 'order') vaultQuery[key] = source.value
    else if (key === 'name') return
    if (key) { vaultSelection.clear(); vaultPage = 0; updateVaultList(); return }
  }
  if (!(source instanceof HTMLInputElement)) return
  if (source.name === 'forge-inherit' && forgeDraft && sheetKind === 'forge' && Object.hasOwn(abilityNames, source.value)) {
    const offset = sheet.querySelector('.sheet-body')!.scrollTop
    forgeDraft.inherit = [...sheet.querySelectorAll<HTMLInputElement>('[name="forge-inherit"]:checked')]
      .map(input => input.value as Ability)
    showForge()
    sheet.querySelector('.sheet-body')!.scrollTop = offset
    sheet.querySelector<HTMLInputElement>(`[name="forge-inherit"][value="${source.value}"]`)?.focus({ preventScroll: true })
    return
  }
  const name = source.dataset.volume
  if (name === 'music' || name === 'effects' || name === 'ambience') {
    const value = Number(source.value)
    await commit(next => { next.settings[name] = value; return true })
  }
  if (source.id === 'import-file' && source.files?.[0] && screen() === 'harbor' && !debugMode) {
    const destination = db
    const slot = currentSlot
    try {
      const file = source.files[0]
      if (file.size > 2_000_000) throw new Error('ファイルが大きすぎます。')
      const data = await file.text()
      if (debugMode || destination !== db || slot !== currentSlot) return
      pendingImport = decode(JSON.parse(data))
      if (pendingImport.run) throw new Error('拠点で書き出したセーブを選んでください。')
      confirm('バックアップの復元', `セーブ ${currentSlot} を選択したファイルに置き換えます。`, 'restore', '復元', true)
    } catch (error) {
      modal('復元できません', `<p>${esc(error instanceof Error ? error.message : 'ファイルを確認してください。')}</p>`)
    }
  }
})
sheet.addEventListener('close', () => {
  if (!sheet.open) {
    endAudition()
    sheetKind = ''
    forgeDraft = undefined
  }
  placeDiscovery()
  syncSleep()
})
document.addEventListener('visibilitychange', () => {
  activeRunTime = profile.run && !document.hidden ? performance.now() : undefined
  if (document.hidden) { stop(); harborWalk.cancel(); renderBoard() }
  syncSleep()
})
const keys: Record<string, number> = {
  ArrowDown: 0, ArrowRight: 2, ArrowUp: 4, ArrowLeft: 6,
  Numpad2: 0, Numpad3: 1, Numpad6: 2, Numpad9: 3, Numpad8: 4, Numpad7: 5, Numpad4: 6, Numpad1: 7,
}
window.addEventListener('keydown', event => {
  if (event.repeat || inputLocked() || blockedTurns() > 0 || !profile.run || sheet.open || event.ctrlKey || event.altKey || event.metaKey) return
  const dir = Object.hasOwn(keys, event.code) ? keys[event.code] : undefined
  if (dir !== undefined) {
    event.preventDefault()
    stop()
    void direction(directions[dir])
  } else if (event.code === 'Numpad5') {
    stop()
    void perform({ type: 'wait' })
  }
})

render()
try {
  let resumeDebug = 0
  if (__DEBUG_TOOLS__ && debug) {
    try { resumeDebug = Number(sessionStorage.getItem(debugSessionKey)) } catch { /* Start in normal play. */ }
    debug.bindDebug(sheet, () => profile, action => void editDebug(action))
  }
  db = await openStore()
  const resume = Number.isInteger(resumeDebug) && resumeDebug >= 1 && resumeDebug <= slotCount
  await loadSlot(resume ? resumeDebug : loadSlotNumber(), !resume)
  if (__DEBUG_TOOLS__ && resume) await switchPlayMode(true, undefined, false)
} catch {
  if (db) {
    notice = 'セーブを読み込めません。設定から別の枠に切り替えられます。'
    storageStatus = 'セーブの読み込みに失敗'
    revision = -1
  } else storageStatus = 'セーブを利用できません'
} finally {
  busy = false
  render()
}
