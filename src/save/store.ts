import { abilityNames, forgeRules, items, enemies, traps, statusNames } from '../content/content.ts'
import type { Item, Profile } from '../core/model.ts'
import { slots } from '../core/model.ts'
import { capacity, newProfile } from '../core/profile.ts'

const DB = 'star-tide-labyrinth'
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
    !nonnegative(x.charges) || x.charges < 1 || x.charges > 3) return false
  const def = items[x.id]
  const { inherited, socketBonus, locked } = x
  if (def.kind !== 'relic') return inherited === undefined && socketBonus === undefined && locked === undefined
  if (locked !== undefined && typeof locked !== 'boolean') return false
  if (socketBonus !== undefined && (!nonnegative(socketBonus) || socketBonus > forgeRules.maxExpansion)) return false
  return inherited === undefined || (Array.isArray(inherited) && inherited.length <= def.sockets + (socketBonus ?? 0) &&
    new Set(inherited).size === inherited.length &&
    inherited.every(flag => typeof flag === 'string' && flag !== def.passive && Object.hasOwn(abilityNames, flag)))
}
const list = (x: unknown): x is Item[] => Array.isArray(x) && x.length <= 2200 && x.every(isItem)
const outcome = (x: unknown) => x === 'death' || x === 'clear' || x === 'return'
const dungeon = (x: unknown) => record(x) && typeof x.id === 'string' && typeof x.name === 'string' &&
  nonnegative(x.floors) && x.floors > 0 && typeof x.carry === 'boolean' &&
  typeof x.identified === 'boolean' && typeof x.boss === 'boolean'
const actor = (x: unknown) => record(x) && point(x) && nonnegative(x.hp) && record(x.statuses) &&
  Object.entries(x.statuses).every(([key, v]) => Object.hasOwn(statusNames, key) && nonnegative(v))

function equipment(raw: unknown, inventory: Item[]) {
  return record(raw) && new Set(Object.values(raw)).size === Object.keys(raw).length &&
    Object.entries(raw).every(([slot, uid]) => {
      const item = inventory.find(entry => entry.uid === uid)
      return slots.includes(slot as typeof slots[number]) && item &&
        items[item.id].kind === (slot === 'bag' ? 'bag' : 'relic')
    })
}

function validRun(raw: unknown) {
  if (!record(raw) || !dungeon(raw.dungeon) || !record(raw.dungeon) ||
    !nonnegative(raw.depth) || raw.depth < 1 || raw.depth > Number(raw.dungeon.floors) ||
    ![raw.rng, raw.turn, raw.floorTurn, raw.serial].every(nonnegative) || !textList(raw.log)) return false
  const p = raw.player
  const f = raw.floor
  if (!record(p) || !actor(p) || !list(p.inventory) || !equipment(p.gear, p.inventory) ||
    ![p.level, p.maxHp, p.xp, p.stars, p.maxStars, p.gold, p.facing, p.guard].every(nonnegative) ||
    p.inventory.length > capacity(p.inventory, p.gear as Profile['home']['gear']) ||
    Number(p.facing) > 7 || Number(p.level) < 1 || Number(p.hp) > Number(p.maxHp) ||
    Number(p.stars) > Number(p.maxStars) || Number(p.hp) < 1 || !record(f) || !nonnegative(f.width) ||
    !nonnegative(f.height) || f.width < 1 || f.height < 1 || f.width > 100 || f.height > 100) return false
  const cells = f.width * f.height
  const within = (value: unknown) => record(value) && point(value) &&
    Number(value.x) < Number(f.width) && Number(value.y) < Number(f.height)
  return within(p) && within(f.start) && within(f.exit) &&
    (f.gate === undefined || (within(f.gate) && nonnegative(f.returnLimit))) &&
    [f.tiles, f.known, f.visible].every(array => Array.isArray(array) && array.length === cells &&
      array.every(value => value === 0 || value === 1)) &&
    Array.isArray(f.rooms) && f.rooms.every(room => record(room) && within(room) && nonnegative(room.w) &&
      nonnegative(room.h) && Number(room.x) + room.w <= Number(f.width) && Number(room.y) + room.h <= Number(f.height)) &&
    Array.isArray(f.enemies) && f.enemies.every(e => record(e) && within(e) && actor(e) && nonnegative(e.uid) &&
      typeof e.id === 'string' && Object.hasOwn(enemies, e.id) && nonnegative(e.stolen) && typeof e.awake === 'boolean') &&
    Array.isArray(f.ground) && f.ground.every(pile => record(pile) && within(pile) && (isItem(pile.item) || nonnegative(pile.gold))) &&
    Array.isArray(f.traps) && f.traps.every(t => record(t) && within(t) && typeof t.id === 'string' &&
      Object.hasOwn(traps, t.id) && typeof t.shown === 'boolean') &&
    Array.isArray(f.chests) && f.chests.every(c => record(c) && within(c) && isItem(c.item))
}

export function decode(value: unknown): Profile {
  if (!record(value) || value.version !== 1 || !nonnegative(value.counter) || !record(value.home) || !record(value.settings)) {
    throw new Error('対応するセーブ形式ではありません。')
  }
  const { home, settings } = value
  if (!list(home.carry) || !list(home.warehouse) || !equipment(home.gear, home.carry) ||
    ![home.gold, home.bank, home.shards].every(nonnegative) || typeof home.cleared !== 'boolean' ||
    (home.last !== undefined && (!record(home.last) || !outcome(home.last.outcome) ||
      ![home.last.depth, home.last.turn, home.last.items, home.last.gold, home.last.shards].every(nonnegative))) ||
    typeof settings.sound !== 'boolean' || typeof settings.pad !== 'boolean' ||
    ![settings.music, settings.effects].every(level => nonnegative(level) && level <= 100) ||
    (value.run !== undefined && !validRun(value.run))) {
    throw new Error('セーブの内容を読み取れません。')
  }
  const profile = value as unknown as Profile
  const run = profile.run
  const owned: number[] = [...profile.home.carry, ...profile.home.warehouse].map(entry => entry.uid)
  if (run) {
    owned.push(...run.player.inventory.map(entry => entry.uid), ...run.floor.enemies.map(entry => entry.uid),
      ...run.floor.chests.map(entry => entry.item.uid))
    for (const pile of run.floor.ground) if (pile.item) owned.push(pile.item.uid)
  }
  if (new Set(owned).size !== owned.length || (run && owned.some(uid => uid > run.serial))) throw new Error('セーブ内の個体番号が無効です。')
  return profile
}

function snapshot(row: RecordValue | undefined): Snapshot {
  if (!row) return { profile: newProfile(), revision: 0, recovered: false }
  try { return { profile: decode(row.current), revision: row.revision, recovered: false } }
  catch { return { profile: decode(row.backup), revision: row.revision, recovered: true } }
}

export async function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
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
      try { resolve(snapshot(request.result)) } catch (error) { reject(error) }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function save(db: IDBDatabase, slot: number, current: Profile, expected: number): Promise<number> {
  const id = key(slot)
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    const read = store.get(id)
    let failure: unknown
    read.onsuccess = () => {
      try {
        const row = snapshot(read.result)
        if (row.revision !== expected) throw new Conflict('別のタブで更新されました。最新のセーブを読み込みます。')
        store.put({ revision: expected + 1, current, backup: row.profile } satisfies RecordValue, id)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(expected + 1)
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('保存を中断しました。'))
  })
}
