import { balance, corridor, dungeonDepthLimit, enemies, finalFloor, items, type Dungeon } from '../content/content.ts'
import type { Home, Item, Player, Profile, Run, Slot } from './model.ts'
import { generateFloor, item } from '../world/generate.ts'
import { shallowWater } from '../world/flood.ts'
import { sight } from '../world/grid.ts'
import { bound, startingIdentification } from './relic-state.ts'
import { recordResonances } from './resonance.ts'
import { recordSpecialFloor, type FloorPreview } from '../world/special.ts'
import { specialFloors } from '../content/special-floors.ts'
import { noteJourney } from './adventure.ts'
import { trainingBonus } from './training.ts'
import { storageCapacity, usedSlots } from './storage.ts'

export function newProfile(): Profile {
  return {
    version: 1, counter: 0,
    home: { carry: balance.starter.map((id, index) => item(index + 1, id)), warehouse: [], gear: {},
      gold: 0, bank: 0, shards: 0, cleared: false },
    settings: { sound: true, pad: false, music: 65, effects: 55 },
  }
}

export function capacity(inventory: Item[], gear: Player['gear']): number {
  return wornBag(inventory, gear)?.capacity ?? balance.bagCapacity
}

export function wornBag(inventory: Item[], gear: Player['gear']) {
  const bag = inventory.find(value => value.uid === gear.bag)
  const def = bag && items[bag.id]
  return def?.kind === 'bag' ? def : undefined
}

export function removeGear<T extends { gear: Player['gear'] }>(owner: T, uid: number): void {
  for (const slot of Object.keys(owner.gear) as Slot[]) {
    if (owner.gear[slot] === uid) delete owner.gear[slot]
  }
}

export function changeGear(inventory: Item[], gear: Player['gear'], uid: number | undefined, slot: Slot) {
  const held = inventory.find(entry => entry.uid === uid)
  const def = held && items[held.id]
  if (uid !== undefined && def?.kind !== (slot === 'bag' ? 'bag' : 'relic')) return undefined
  if (gear[slot] !== uid && (bound(gear, held) || bound(gear, inventory.find(entry => entry.uid === gear[slot])))) return undefined
  const next = { ...gear }
  if (uid !== undefined) {
    removeGear({ gear: next }, uid)
    next[slot] = uid
  } else {
    if (!next[slot]) return undefined
    delete next[slot]
  }
  return usedSlots(inventory) <= capacity(inventory, next) ? next : undefined
}

export function transfer(home: Home, uid: number, deposit: boolean): boolean {
  return transferItems(home, [uid], deposit)
}

export function transferItems(home: Home, uids: readonly number[], deposit: boolean): boolean {
  const ids = new Set(uids)
  if (!ids.size || ids.size !== uids.length) return false
  const from = deposit ? home.carry : home.warehouse
  const to = deposit ? home.warehouse : home.carry
  const selected = from.filter(entry => ids.has(entry.uid))
  if (selected.length !== ids.size || usedSlots([...to, ...selected]) > (deposit ? storageCapacity(home) : capacity(home.carry, home.gear))) return false
  if (deposit && selected.some(value => bound(home.gear, value))) return false
  const remaining = from.filter(entry => !ids.has(entry.uid))
  const gear = { ...home.gear }
  if (deposit) {
    for (const uid of ids) removeGear({ gear }, uid)
    if (removalWorsensCapacity(from, home.gear, remaining, gear)) return false
    home.gear = gear
    home.carry = remaining
  } else {
    home.warehouse = remaining
  }
  to.push(...selected)
  return true
}

export function removalWorsensCapacity(before: Item[], oldGear: Player['gear'], after: Item[], gear: Player['gear']) {
  const overflow = usedSlots(after) - capacity(after, gear)
  return overflow > 0 && overflow >= usedSlots(before) - capacity(before, oldGear)
}

export function hasDungeonClear(home: Home, id: string) {
  return home.clearedDungeons?.includes(id) === true || (id === corridor.id && home.cleared)
}

export function canAccess(profile: Profile, kind: 'dungeon' | 'facility', entry: { id: string; requiresClear?: boolean; unlockAfter?: string }) {
  if ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && profile.debug?.unlocked.includes(`${kind}:${entry.id}`)) return true
  if (entry.unlockAfter) return hasDungeonClear(profile.home, entry.unlockAfter)
  return !entry.requiresClear || profile.home.cleared
}

export function start(profile: Profile, seed: number, dungeon: Dungeon = corridor, depth = 1, preview?: FloorPreview): boolean {
  if (profile.run || !Number.isSafeInteger(depth) || depth < 1 || depth > dungeonDepthLimit(dungeon)) return false
  const { home } = profile
  if (usedSlots(home.carry) > capacity(home.carry, home.gear) || (!profile.debug && !canAccess(profile, 'dungeon', dungeon))) return false
  const training = dungeon.carry ? home.training : undefined
  const hp = balance.baseHP + trainingBonus(training, 'hp')
  const stars = balance.initialStars + trainingBonus(training, 'stars')
  const player: Player = {
    x: 0, y: 0, hp, maxHp: hp, level: 1, xp: 0, stars,
    maxStars: stars, gold: dungeon.carry ? home.gold : 0, guard: 0, facing: 0, statuses: {},
    inventory: dungeon.carry ? home.carry : [], gear: dungeon.carry ? home.gear : {},
  }
  if (training) player.training = { ...training }
  if (dungeon.carry) {
    home.carry = []
    home.gear = {}
    home.gold = 0
  }
  const serial = Math.max(0, ...[...home.warehouse, ...home.carry, ...player.inventory].map(value => value.uid))
  const generation = { dungeon, rng: seed >>> 0, depth, serial }
  const identification = startingIdentification(dungeon, seed)
  const state = identification ? { ...generation, identification } : generation
  const floor = generateFloor(state, preview)
  const run: Run = {
    ...state, turn: 0, floorTurn: 0, player, floor, log: [],
  }
  arrive(run)
  profile.run = run
  noteJourney(profile, run)
  recordSpecialFloor(profile)
  recordResonances(profile)
  return true
}

export function enterFloor(run: Run, preview?: FloorPreview): void {
  delete run.trapFeedback
  delete run.collapseAt
  delete run.player.fearOf
  run.floorTurn = 0
  if (!run.identification) {
    const state = startingIdentification(run.dungeon, run.rng)
    if (state) run.identification = state
  }
  run.floor = generateFloor(run, preview)
  arrive(run)
}

function arrive(run: Run): void {
  Object.assign(run.player, run.floor.start)
  sight(run.floor, run.player)
  run.log = [run.depth === 1 ? '足元から星灯がともる。' : finalFloor(run.dungeon, run.depth)
    ? '最深部。星門へ辿り着けば踏破。' : `${run.depth}F に降りた。`]
  if (run.floor.special) run.log.push(specialFloors[run.floor.special.id].hint)
  if (run.floor.boss) run.log = [`${enemies[run.floor.boss.id].name}が道を塞いでいる。光る床が強攻撃の予告。`]
  if (run.floor.tiles.includes(shallowWater)) run.log.push('淡く光る浅瀬へ踏み込むと星力が減る。')
  if (run.dungeon.noNaturalRecovery) run.log.push('この聖域ではHPが自然回復しない。道具や遺物で傷を癒やそう。')
}
