import type { Ability, Dungeon, Status } from '../content/content.ts'
import type { SpecialFloorId } from '../content/special-floors.ts'
import type { Codex } from './codex.ts'
import type { FallCause, Journal } from './adventure.ts'
import type { Costume } from './wardrobe.ts'
import type { TrainingRanks } from './training.ts'
import type { BossId, BossMove } from '../content/bosses.ts'

export interface Point { x: number; y: number }
export interface Room extends Point { w: number; h: number }
export interface Item {
  uid: number; id: string; upgrade: number; charges: number
  inherited?: Ability[]; socketBonus?: number; locked?: boolean; favorite?: true
  unidentified?: true; eroded?: true; erosionKnown?: true
  catalogued?: string
}
export const slots = ['attack', 'defense', 'ability', 'bag'] as const
export type Slot = typeof slots[number]
export const slotNames: Record<Slot, string> = { attack: '攻撃', defense: '防御', ability: '能力', bag: '収納' }
export interface Actor extends Point { hp: number; statuses: Partial<Record<Status, number>>; fearOf?: number }
export interface Player extends Actor {
  level: number; xp: number; maxHp: number; stars: number; maxStars: number; gold: number
  inventory: Item[]; gear: Partial<Record<Slot, number>>; guard: number; facing: number
  debug?: { attack?: number; defense?: number }
  training?: TrainingRanks
}
export interface Enemy extends Actor { uid: number; id: string; stolen: number; awake: boolean; stolenItem?: Item }
export interface Ground extends Point { item?: Item; gold?: number }
export interface Trap extends Point { id: string; shown: boolean; debugChance?: number }
export interface TrapEvent {
  at: Point; id: string; outcome: 'activated' | 'missed' | 'blocked'; text: string; player: boolean; turn: number
}
export interface Chest extends Point { item: Item }
export interface DungeonShop {
  room: Room
  keeper: number
  stock: { uid: number; price: number }[]
  wanted?: true
}
export interface BossEncounter {
  id: BossId; uid: number; ready: number; lastAction?: number; defeated?: true
  attack?: { move: BossMove; center: Point; due: number }
}
export interface Floor {
  width: number; height: number; tiles: number[]; rooms: Room[]; start: Point; exit: Point
  enemies: Enemy[]; ground: Ground[]; traps: Trap[]; chests: Chest[]
  known: number[]; visible: number[]; gate?: Point; returnLimit?: number
  shop?: DungeonShop
  special?: { id: SpecialFloorId; spent?: true }
  secret?: { entrance: Point; room: Room; opened?: true }
  boss?: BossEncounter
}
export interface Run {
  dungeon: Dungeon; rng: number; depth: number; turn: number; floorTurn: number; serial: number
  floor: Floor; player: Player; log: string[]
  identification?: { aliases: string[]; known: string[] }
  journey?: string
  elapsed?: number
  fall?: FallCause
  trapHistory?: TrapEvent[]
  trapFeedback?: TrapEvent
  collapseAt?: number
}
export type Outcome = 'death' | 'return' | 'clear'
export interface Report { outcome: Outcome; depth: number; turn: number; items: number; gold: number; shards: number }
export interface Home {
  carry: Item[]; warehouse: Item[]; gear: Player['gear']; gold: number; bank: number
  shards: number; cleared: boolean; last?: Report
  resonances?: string[]
  exploration?: { floors: SpecialFloorId[]; secretRooms: number }
  clearedDungeons?: string[]
  codex?: Codex
  journal?: Journal
  costume?: Costume
  training?: TrainingRanks
  storageRank?: number
}
export interface Profile {
  version: 1; counter: number; home: Home; run?: Run
  settings: { sound: boolean; pad: boolean; music: number; effects: number; ambience?: number; fastEffects?: boolean }
  debug?: { invincible: boolean; unlocked: string[] }
}
export type ForgeRequest =
  | { type: 'enhance'; base: number }
  | { type: 'cleanse'; base: number }
  | { type: 'expand'; base: number; tool: number }
  | { type: 'fuse'; base: number; material: number; tool?: number; inherit: Ability[] }
export type Action =
  | { type: 'move'; to: Point }
  | { type: 'attack'; target?: number }
  | { type: 'wait' | 'pick' | 'descend' | 'attune' }
  | { type: 'open'; at: Point }
  | { type: 'equip'; uid: number; slot: Slot }
  | { type: 'unequip'; slot: Slot }
  | { type: 'use'; uid: number; target?: number; upgradeSlot?: Slot }
  | { type: 'throw' | 'shot'; uid: number; direction: Point }
  | { type: 'drop' | 'swap'; uid: number }
  | { type: 'gate'; chosen: number[] }
  | { type: 'forge'; request: ForgeRequest }
  | { type: 'appraise' | 'cleanse'; uid: number; itemTarget: number }
  | { type: 'shop-pay' }
  | { type: 'shop-sell'; uid: number }
