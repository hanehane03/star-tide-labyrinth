import { abilityNames, dungeonMusic, forgeRecipes, forgeRules, items, enemies, traps, statusNames, legacyForgeRecipes } from '../content/content.ts'
import { bosses, bossMoves } from '../content/bosses.ts'
import { shallowWater } from '../world/flood.ts'
import type { Item, Profile } from '../core/model.ts'
import { slots } from '../core/model.ts'
import { capacity, newProfile } from '../core/profile.ts'
import { isUnknown } from '../core/relic-state.ts'
import { specialFloors } from '../content/special-floors.ts'
import { terrain } from '../core/codex.ts'
import { achievements, journalRules } from '../core/adventure.ts'
import { costumes } from '../core/wardrobe.ts'
import { trainingRules, type TrainingStat } from '../core/training.ts'
import { maxStorageRank, usedSlots } from '../core/storage.ts'
import { storageRules } from '../content/storage.ts'

const DB = 'star-tide-labyrinth'
const DEBUG_DB = 'star-tide-labyrinth-debug'
const STORE = 'slots'
export const slotCount = 3
interface RecordValue { revision: number; current: unknown; backup?: unknown }
export interface Snapshot { revision: number; profile: Profile; recovered: boolean }
export class Conflict extends Error {}

const record = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const nonnegative = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0
const integer = (value: unknown): value is number => Number.isSafeInteger(value)
const textList = (value: unknown): value is string[] => Array.isArray(value) && value.every(x => typeof x === 'string')
const point = (x: unknown) => record(x) && nonnegative(x.x) && nonnegative(x.y)
function isItem(x: unknown): x is Item {
  if (!record(x) || !nonnegative(x.uid) || x.uid < 1 || typeof x.id !== 'string' || !Object.hasOwn(items, x.id) ||
    !integer(x.upgrade) || x.upgrade < forgeRules.minUpgrade || x.upgrade > forgeRules.maxUpgrade ||
    !nonnegative(x.charges) || x.charges < 1 || x.charges > 3 ||
    (x.catalogued !== undefined && x.catalogued !== x.id) || (x.favorite !== undefined && x.favorite !== true)) return false
  const def = items[x.id]
  const { inherited, socketBonus, locked, unidentified, eroded, erosionKnown } = x
  if (def.kind !== 'relic') return [inherited, socketBonus, locked, unidentified, eroded, erosionKnown].every(value => value === undefined)
  if (![unidentified, eroded, erosionKnown].every(value => value === undefined || value === true)) return false
  if (locked !== undefined && typeof locked !== 'boolean') return false
  if (socketBonus !== undefined && (!nonnegative(socketBonus) || socketBonus > forgeRules.maxExpansion)) return false
  return inherited === undefined || (Array.isArray(inherited) && inherited.length <= def.sockets + (socketBonus ?? 0) &&
    new Set(inherited).size === inherited.length &&
    inherited.every(flag => typeof flag === 'string' && flag !== def.passive && Object.hasOwn(abilityNames, flag)))
}
function validCodex(value: unknown) {
  return record(value) && record(value.items) && record(value.enemies) &&
    Object.entries(value.items).every(([id, entry]) => Object.hasOwn(items, id) && record(entry) &&
      nonnegative(entry.count) && integer(entry.highest) && entry.highest >= forgeRules.minUpgrade &&
      entry.highest <= forgeRules.maxUpgrade && [entry.used, entry.returned].every(flag => flag === undefined || flag === true)) &&
    Object.entries(value.enemies).every(([id, count]) => Object.hasOwn(enemies, id) && nonnegative(count)) &&
    validEnemyPlaces(value.enemyPlaces, value.enemies) &&
    (value.conditions === undefined || (textList(value.conditions) && new Set(value.conditions).size === value.conditions.length &&
      value.conditions.every(id => Object.hasOwn(statusNames, id)))) &&
    (value.fusions === undefined || (textList(value.fusions) && new Set(value.fusions).size === value.fusions.length &&
      value.fusions.every(id => forgeRecipes.some(recipe => recipe.result === id)))) &&
    textList(value.traps) && new Set(value.traps).size === value.traps.length && value.traps.every(id => Object.hasOwn(traps, id)) &&
    textList(value.terrain) && new Set(value.terrain).size === value.terrain.length && value.terrain.every(id => Object.hasOwn(terrain, id))
}
function validEnemyPlaces(value: unknown, counts: Record<string, unknown>) {
  return value === undefined || (record(value) && Object.entries(value).every(([id, dungeons]) =>
    Object.hasOwn(counts, id) && Number(counts[id]) > 0 && record(dungeons) &&
    Object.entries(dungeons).every(([dungeonId, floors]) => namedId(dungeonId) &&
      Array.isArray(floors) && new Set(floors).size === floors.length &&
      floors.every(floor => nonnegative(floor) && floor > 0))))
}
const list = (x: unknown, limit = 2200): x is Item[] => Array.isArray(x) && x.length <= limit && x.every(isItem)
const outcome = (x: unknown) => x === 'death' || x === 'clear' || x === 'return'
const namedId = (x: unknown) => typeof x === 'string' && /^[a-z][a-z0-9-]*$/.test(x)
const report = (x: unknown) => record(x) && outcome(x.outcome) &&
  [x.depth, x.turn, x.items, x.gold, x.shards].every(nonnegative)
const validCause = (x: unknown) => x === undefined || x === 'poison' || x === 'hunger' || x === 'collapse' ||
  (typeof x === 'string' && x.startsWith('enemy:') && Object.hasOwn(enemies, x.slice(6)))
const dungeon = (x: unknown) => record(x) && namedId(x.id) && typeof x.name === 'string' &&
  nonnegative(x.floors) && x.floors > 0 && typeof x.carry === 'boolean' &&
  typeof x.identified === 'boolean' && typeof x.boss === 'boolean' &&
  (x.identification === undefined || x.identification === 'all' || x.identification === 'partial' || x.identification === 'none') &&
  (x.specialFloors === undefined || specials(x.specialFloors)) &&
  (x.unlockAfter === undefined || typeof x.unlockAfter === 'string') &&
  (x.reward === undefined || (record(x.reward) && nonnegative(x.reward.clear) && nonnegative(x.reward.first))) &&
  (x.music === undefined || dungeonMusic.some(scene => scene === x.music)) &&
  (x.endless === undefined || (x.endless === true && x.boss === false)) &&
  (x.noNaturalRecovery === undefined || x.noNaturalRecovery === true) &&
  (x.bossId === undefined || (x.boss === true && typeof x.bossId === 'string' && Object.hasOwn(bosses, x.bossId)))
const specialId = (value: unknown) => typeof value === 'string' && Object.hasOwn(specialFloors, value)
const specials = (value: unknown) => textList(value) && new Set(value).size === value.length && value.every(specialId)
const knownAchievement = (value: unknown) => achievements.some(entry => entry.id === value)
function validJournal(value: unknown) {
  return record(value) && record(value.outcomes) && [value.outcomes.clear, value.outcomes.return, value.outcomes.death].every(nonnegative) &&
    record(value.dungeons) && Object.keys(value.dungeons).length <= 128 &&
    Object.entries(value.dungeons).every(([id, stat]) => namedId(id) && record(stat) && nonnegative(stat.attempts) &&
      nonnegative(stat.depth) && [stat.bestTurns, stat.clears, stat.returns].every(entry => entry === undefined || nonnegative(entry))) &&
    nonnegative(value.milliseconds) && nonnegative(value.shards) &&
    (value.title === undefined || knownAchievement(value.title)) &&
    (value.earned === undefined || (textList(value.earned) && new Set(value.earned).size === value.earned.length && value.earned.every(knownAchievement))) &&
    Array.isArray(value.history) && value.history.length <= journalRules.history &&
    value.history.every(entry => record(entry) && report(entry) && namedId(entry.dungeon) && nonnegative(entry.milliseconds) && validCause(entry.cause))
}
const validRanks = (value: unknown) => record(value) &&
  Object.entries(value).every(([key, rank]) => Object.hasOwn(trainingRules, key) && nonnegative(rank) &&
    rank <= trainingRules[key as TrainingStat].cap)
function validIdentification(value: unknown) {
  if (!record(value) || !textList(value.aliases) || !textList(value.known)) return false
  const marked = new Set(value.aliases)
  return marked.size === value.aliases.length && value.aliases.every(id => Object.hasOwn(items, id) && items[id].kind === 'relic') &&
    new Set(value.known).size === value.known.length && value.known.every(id => marked.has(id))
}
const actor = (x: unknown) => record(x) && point(x) && nonnegative(x.hp) && record(x.statuses) &&
  (x.fearOf === undefined || nonnegative(x.fearOf) && x.fearOf > 0 && Number(x.statuses.fear) > 0) &&
  Object.entries(x.statuses).every(([key, v]) => Object.hasOwn(statusNames, key) && nonnegative(v))

function equipment(raw: unknown, inventory: Item[]) {
  return record(raw) && new Set(Object.values(raw)).size === Object.keys(raw).length &&
    Object.entries(raw).every(([slot, uid]) => {
      const item = inventory.find(entry => entry.uid === uid)
      return slots.includes(slot as typeof slots[number]) && item &&
        items[item.id].kind === (slot === 'bag' ? 'bag' : 'relic')
    })
}

function validRun(raw: unknown, debug: boolean) {
  if (!record(raw) || !dungeon(raw.dungeon) || !record(raw.dungeon) ||
    !nonnegative(raw.depth) || raw.depth < 1 || (raw.dungeon.endless !== true && raw.depth > Number(raw.dungeon.floors)) ||
    ![raw.rng, raw.turn, raw.floorTurn, raw.serial].every(nonnegative) || !textList(raw.log) ||
    (raw.identification !== undefined && !validIdentification(raw.identification)) ||
    (raw.elapsed !== undefined && !nonnegative(raw.elapsed)) || (raw.journey !== undefined && !namedId(raw.journey)) ||
    (raw.collapseAt !== undefined && (!debug || !nonnegative(raw.collapseAt))) || !validCause(raw.fall)) return false
  const p = raw.player
  const f = raw.floor
  if (!record(p) || !actor(p) || !list(p.inventory) || !equipment(p.gear, p.inventory) ||
    ![p.level, p.maxHp, p.xp, p.stars, p.maxStars, p.gold, p.facing, p.guard].every(nonnegative) ||
    usedSlots(p.inventory) > capacity(p.inventory, p.gear as Profile['home']['gear']) ||
    Number(p.facing) > 7 || Number(p.level) < 1 || Number(p.hp) > Number(p.maxHp) ||
    Number(p.stars) > Number(p.maxStars) || Number(p.hp) < 1 || !record(f) || !nonnegative(f.width) ||
    !nonnegative(f.height) || f.width < 1 || f.height < 1 || f.width > 100 || f.height > 100) return false
  if (Object.hasOwn(p, 'debug') && (!debug || !record(p.debug) ||
    !Object.entries(p.debug).every(([key, value]) => (key === 'attack' || key === 'defense') && nonnegative(value) && value <= 999))) return false
  if (p.training !== undefined && (!raw.dungeon.carry || !validRanks(p.training))) return false
  const cells = f.width * f.height
  const within = (value: unknown) => record(value) && point(value) &&
    Number(value.x) < Number(f.width) && Number(value.y) < Number(f.height)
  const trapEvent = (value: unknown) => record(value) && point(value.at) && typeof value.id === 'string' &&
    Object.hasOwn(traps, value.id) && (value.outcome === 'activated' || value.outcome === 'missed' || value.outcome === 'blocked') &&
    typeof value.text === 'string' && typeof value.player === 'boolean' && nonnegative(value.turn) && value.turn <= Number(raw.turn)
  if (raw.trapHistory !== undefined && (!Array.isArray(raw.trapHistory) || raw.trapHistory.length > 24 ||
    !raw.trapHistory.every(trapEvent))) return false
  if (raw.trapFeedback !== undefined && (!trapEvent(raw.trapFeedback) ||
    !record(raw.trapFeedback) || raw.trapFeedback.player !== true || !within(raw.trapFeedback.at))) return false
  const roomInside = (room: unknown) => record(room) && within(room) && nonnegative(room.w) &&
    nonnegative(room.h) && Number(room.x) + room.w <= Number(f.width) && Number(room.y) + room.h <= Number(f.height)
  const shop = f.shop
  if (shop !== undefined && (!record(shop) || !roomInside(shop.room) || !nonnegative(shop.keeper) ||
    shop.keeper < 1 || shop.keeper > Number(raw.serial) || (shop.wanted !== undefined && shop.wanted !== true) ||
    !Array.isArray(shop.stock) || shop.stock.length > 100 ||
    !shop.stock.every(entry => record(entry) && nonnegative(entry.uid) && entry.uid > 0 &&
      entry.uid <= Number(raw.serial) && nonnegative(entry.price) && entry.price > 0) ||
    new Set(shop.stock.map(entry => entry.uid)).size !== shop.stock.length)) return false
  if (f.special !== undefined && (!record(f.special) || !specialId(f.special.id) ||
    (f.special.spent !== undefined && f.special.spent !== true))) return false
  if (f.secret !== undefined && (!record(f.secret) || !within(f.secret.entrance) || !roomInside(f.secret.room) ||
    (f.secret.opened !== undefined && f.secret.opened !== true))) return false
  const boss = f.boss
  if (boss !== undefined) {
    if (!record(boss) || boss.id !== raw.dungeon.bossId || typeof boss.id !== 'string' ||
      !nonnegative(boss.uid) || boss.uid < 1 || boss.uid > Number(raw.serial) ||
      !nonnegative(boss.ready) || (boss.lastAction !== undefined &&
        (!nonnegative(boss.lastAction) || boss.lastAction > Number(raw.floorTurn))) ||
      (boss.defeated !== undefined && boss.defeated !== true) || !Array.isArray(f.enemies)) return false
    const present = f.enemies.some(enemy => record(enemy) && enemy.uid === boss.uid && enemy.id === boss.id)
    if (present === !!boss.defeated) return false
    const attack = boss.attack
    if (attack !== undefined && (boss.defeated || !record(attack) || typeof attack.move !== 'string' ||
      !Object.hasOwn(bossMoves, attack.move) || !within(attack.center) || !nonnegative(attack.due))) return false
  } else if (raw.dungeon.bossId !== undefined && raw.depth === raw.dungeon.floors) return false
  return within(p) && within(f.start) && within(f.exit) &&
    (f.gate === undefined || (within(f.gate) && nonnegative(f.returnLimit))) &&
    Array.isArray(f.tiles) && f.tiles.length === cells && f.tiles.every(value => value === 0 || value === 1 || value === shallowWater) &&
    [f.known, f.visible].every(array => Array.isArray(array) && array.length === cells &&
      array.every(value => value === 0 || value === 1)) &&
    Array.isArray(f.rooms) && f.rooms.every(roomInside) &&
    Array.isArray(f.enemies) && f.enemies.every(e => record(e) && within(e) && actor(e) && nonnegative(e.uid) &&
      typeof e.id === 'string' && Object.hasOwn(enemies, e.id) && nonnegative(e.stolen) && typeof e.awake === 'boolean' &&
      (e.stolenItem === undefined || (enemies[e.id].trait === 'steal-item' && isItem(e.stolenItem)))) &&
    Array.isArray(f.ground) && f.ground.every(pile => record(pile) && within(pile) && (pile.item === undefined ? nonnegative(pile.gold) : isItem(pile.item))) &&
    Array.isArray(f.traps) && f.traps.every(t => record(t) && within(t) && typeof t.id === 'string' &&
      Object.hasOwn(traps, t.id) && typeof t.shown === 'boolean' && (t.debugChance === undefined ||
        (debug && nonnegative(t.debugChance) && t.debugChance <= 100))) &&
    Array.isArray(f.chests) && f.chests.every(c => record(c) && within(c) && isItem(c.item))
}

export function decode(value: unknown, debug = false): Profile {
  if (!record(value) || value.version !== 1 || !nonnegative(value.counter) || !record(value.home) || !record(value.settings)) {
    throw new Error('対応するセーブ形式ではありません。')
  }
  const allowDebug = (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && debug
  if ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && debug) {
    if (!record(value.debug) || typeof value.debug.invincible !== 'boolean' || !textList(value.debug.unlocked) ||
      new Set(value.debug.unlocked).size !== value.debug.unlocked.length ||
      !value.debug.unlocked.every(id => id === 'wardrobe:moon' || /^(dungeon|facility):[a-z0-9-]+$/.test(id))) {
      throw new Error('デバッグ用セーブの設定が無効です。')
    }
  } else if (Object.hasOwn(value, 'debug')) {
    throw new Error('セーブのプレイ区分が一致しません。')
  }
  const { home, settings } = value
  if (!list(home.carry) || !list(home.warehouse, storageRules.maximum * storageRules.stackLimit) || !equipment(home.gear, home.carry) ||
    (home.storageRank !== undefined && (!nonnegative(home.storageRank) || home.storageRank > maxStorageRank)) ||
    ![home.gold, home.bank, home.shards].every(nonnegative) || typeof home.cleared !== 'boolean' ||
    (home.resonances !== undefined && (!textList(home.resonances) || home.resonances.length > 4096 ||
      new Set(home.resonances).size !== home.resonances.length ||
      !home.resonances.every(id => /^[a-z][a-z0-9-]*$/.test(id)))) ||
    (home.last !== undefined && !report(home.last)) ||
    (home.exploration !== undefined && (!record(home.exploration) || !specials(home.exploration.floors) ||
      !nonnegative(home.exploration.secretRooms))) ||
    (home.clearedDungeons !== undefined && (!textList(home.clearedDungeons) || home.clearedDungeons.length > 128 ||
      new Set(home.clearedDungeons).size !== home.clearedDungeons.length ||
      !home.clearedDungeons.every(id => /^[a-z][a-z0-9-]*$/.test(id)))) ||
    (home.codex !== undefined && !validCodex(home.codex)) ||
    (home.journal !== undefined && !validJournal(home.journal)) ||
    (home.costume !== undefined && (typeof home.costume !== 'string' || !Object.hasOwn(costumes, home.costume))) ||
    (home.training !== undefined && !validRanks(home.training)) ||
    typeof settings.sound !== 'boolean' || typeof settings.pad !== 'boolean' ||
    (settings.ambience !== undefined && (!nonnegative(settings.ambience) || settings.ambience > 100)) ||
    (settings.fastEffects !== undefined && typeof settings.fastEffects !== 'boolean') ||
    ![settings.music, settings.effects].every(level => nonnegative(level) && level <= 100) ||
    (value.run !== undefined && !validRun(value.run, allowDebug))) {
    throw new Error('セーブの内容を読み取れません。')
  }
  const profile = value as unknown as Profile
  const run = profile.run
  const homeItems = [...profile.home.carry, ...profile.home.warehouse]
  if (homeItems.some(entry => entry.unidentified)) throw new Error('拠点に未識別の遺物があります。')
  const owned = homeItems.map(entry => entry.uid)
  if (run) {
    const found = [...run.player.inventory, ...run.floor.chests.map(entry => entry.item),
      ...run.floor.enemies.flatMap(enemy => enemy.stolenItem ? [enemy.stolenItem] : []),
      ...run.floor.ground.flatMap(entry => entry.item ? [entry.item] : [])]
    if (found.some(entry => entry.unidentified && !run.identification?.aliases.includes(entry.id))) {
      throw new Error('未識別の遺物の対応情報が無効です。')
    }
    if (run.player.inventory.some(entry => Object.values(run.player.gear).includes(entry.uid) && isUnknown(run, entry))) {
      throw new Error('装備中の未識別の遺物は読み込めません。')
    }
    owned.push(...found.map(entry => entry.uid), ...run.floor.enemies.map(entry => entry.uid))
  }
  if (new Set(owned).size !== owned.length || (run && owned.some(uid => uid > run.serial))) throw new Error('セーブ内の個体番号が無効です。')
  const codex = profile.home.codex
  if (codex && codex.fusions === undefined) {
    const inferred = legacyForgeRecipes.filter(recipe => codex.items[recipe.result]).map(recipe => recipe.result)
    if (inferred.length) codex.fusions = inferred
  }
  return profile
}

export function debugProfile(source: Profile = newProfile()): Profile {
  return { ...structuredClone(source), debug: { invincible: false, unlocked: [] } }
}

function snapshot(row: RecordValue | undefined, debug: boolean): Snapshot {
  if (!row) return { profile: (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && debug ? debugProfile() : newProfile(), revision: 0, recovered: false }
  try { return { profile: decode(row.current, debug), revision: row.revision, recovered: false } }
  catch { return { profile: decode(row.backup, debug), revision: row.revision, recovered: true } }
}

export async function openStore(debug = false): Promise<IDBDatabase> {
  if (debug && !(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__)) throw new Error('このビルドでは利用できません。')
  return new Promise((resolve, reject) => {
    const request = indexedDB.open((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && debug ? DEBUG_DB : DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('別のタブでセーブを開いています。'))
  })
}

function key(slot: number) {
  if (!Number.isInteger(slot) || slot < 1 || slot > slotCount) throw new Error('セーブ枠が無効です。')
  return slot
}

export async function load(db: IDBDatabase, slot: number): Promise<Snapshot> {
  const id = key(slot)
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(id)
    request.onsuccess = () => {
      try { resolve(snapshot(request.result, (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && db.name === DEBUG_DB)) } catch (error) { reject(error) }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function save(db: IDBDatabase, slot: number, current: Profile, expected: number, replaceDebug = false): Promise<number> {
  const id = key(slot)
  const debug = (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && db.name === DEBUG_DB
  if (debug) decode(current, true)
  else if (Object.hasOwn(current, 'debug') || (current.run && Object.hasOwn(current.run.player, 'debug'))) {
    throw new Error('通常セーブにはデバッグ用データを書き込めません。')
  }
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    const read = store.get(id)
    let failure: unknown
    read.onsuccess = () => {
      try {
        const row = snapshot(read.result, debug)
        if (row.revision !== expected) throw new Conflict('別のタブで更新されました。最新のセーブを読み込みます。')
        store.put({ revision: expected + 1, current, backup: debug && replaceDebug ? current : row.profile } satisfies RecordValue, id)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(expected + 1)
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('保存を中断しました。'))
  })
}
