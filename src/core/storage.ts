import { storageRules } from '../content/storage.ts'
import type { Home, Item } from './model.ts'

const stackable = new Set<string>(storageRules.stackable)
const stackKey = (value: Item) => stackable.has(value.id) ? `${value.id}:${value.charges}:${value.upgrade}` : undefined

export function stackItems(values: readonly Item[], separate: (value: Item) => boolean = () => false) {
  const groups: Item[][] = []
  const current = new Map<string, Item[]>()
  for (const value of values) {
    const key = !separate(value) ? stackKey(value) : undefined
    let group = key ? current.get(key) : undefined
    if (!group || group.length >= storageRules.stackLimit) {
      group = []
      groups.push(group)
      if (key) current.set(key, group)
    }
    group.push(value)
  }
  return groups
}

export function usedSlots(values: readonly Item[]) {
  const stacks = new Map<string, number>()
  let used = 0
  for (const value of values) {
    const key = stackKey(value)
    if (!key) used++
    else stacks.set(key, (stacks.get(key) ?? 0) + 1)
  }
  for (const count of stacks.values()) used += Math.ceil(count / storageRules.stackLimit)
  return used
}

export const storageCapacity = (home: Home) => storageRules.initial + (home.storageRank ?? 0) * storageRules.step
export const maxStorageRank = (storageRules.maximum - storageRules.initial) / storageRules.step

export function storageQuote(home: Home) {
  const current = storageCapacity(home)
  if (current >= storageRules.maximum) return
  const cost = storageRules.firstCost + (home.storageRank ?? 0) * storageRules.costStep
  return { current, next: current + storageRules.step, cost }
}

export function expandStorage(home: Home) {
  const quote = storageQuote(home)
  if (!quote || home.shards < quote.cost) return false
  home.shards -= quote.cost
  home.storageRank = (home.storageRank ?? 0) + 1
  return true
}
