import { items } from '../content/content.ts'
import type { Home, Item, Player } from './model.ts'
import { capacity, removalWorsensCapacity, removeGear } from './profile.ts'
import { bound } from './relic-state.ts'
import { item } from '../world/generate.ts'
import { catalogueItem } from './codex.ts'
import { usedSlots } from './storage.ts'

export const harborStock = [
  { id: 'salve', price: 10 }, { id: 'fruit', price: 8 }, { id: 'antidote', price: 12 },
  { id: 'bolt', price: 18 }, { id: 'upgrade', price: 24 }, { id: 'home', price: 30 },
  { id: 'appraisal', price: 14 }, { id: 'purification', price: 18 }, { id: 'satchel', price: 45 },
]

export function salePrice(value: Item) {
  const def = items[value.id]
  if (def.kind === 'relic') return 8 + def.rarity * 6 + Math.max(0, value.upgrade) * 2 + (value.inherited?.length ?? 0) * 2
  const listed = harborStock.find(entry => entry.id === value.id)?.price ?? (def.kind === 'bag' ? 30 : 14)
  return Math.max(1, Math.floor(listed * (def.kind === 'supply' && def.charges ? value.charges / def.charges : 1) / 2))
}

export function shopSale(inventory: Item[], gear: Player['gear'], uid: number) {
  const held = inventory.find(value => value.uid === uid)
  if (!held) return { error: '手荷物に道具がありません。' } as const
  if (held.locked) return { error: '保護中の遺物は売却できません。' } as const
  if (bound(gear, held)) return { error: '侵蝕で固定された装備は売却できません。' } as const
  const next = inventory.filter(value => value.uid !== uid)
  const after = { ...gear }
  removeGear({ gear: after }, uid)
  if (removalWorsensCapacity(inventory, gear, next, after)) return { error: '収納を外すと手荷物が満杯になります。' } as const
  return { held, price: salePrice(held), next, gear: after }
}

export function harborPurchase(home: Home, id: string): string | undefined {
  const listing = harborStock.find(entry => entry.id === id)
  if (!listing) return '商品が見つかりません。'
  if (listing.price > home.gold) return '星貨が足りません。'
  const uid = Math.max(0, ...home.carry.map(entry => entry.uid), ...home.warehouse.map(entry => entry.uid)) + 1
  if (!Number.isSafeInteger(uid)) return '個体番号の上限に達しています。'
  const purchased = item(uid, id)
  if (usedSlots([...home.carry, purchased]) > capacity(home.carry, home.gear)) return '手荷物が満杯です。'
  home.carry.push(purchased)
  catalogueItem(home, purchased)
  home.gold -= listing.price
}

export function harborSale(home: Home, uid: number): string | undefined {
  const quote = shopSale(home.carry, home.gear, uid)
  if ('error' in quote) return quote.error
  if (!Number.isSafeInteger(home.gold + quote.price)) return '星貨の上限に達しています。'
  catalogueItem(home, quote.held)
  home.carry = quote.next
  home.gear = quote.gear
  home.gold += quote.price
}
