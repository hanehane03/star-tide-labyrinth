import assert from 'node:assert/strict'
import { test } from 'node:test'
import { items } from '../src/content/content.ts'
import type { Action, Item, Run, Slot } from '../src/core/model.ts'
import { capacity, newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { isNeutralKeeper, unpaidPrice } from '../src/core/dungeon-shop.ts'
import { canStep, closedChest, distance, index, occupied, offset, route, same } from '../src/world/grid.ts'

function tactic(run: Run): Action {
  const { player: p, floor: f } = run
  const hold = (value: string) => p.inventory.find(item => item.id === value)
  if (p.statuses.sleep) return { type: 'wait' }
  if (p.hp < p.maxHp * 0.53) {
    const medicine = hold('tonic') ?? hold('salve') ?? hold('dew')
    if (medicine) return { type: 'use', uid: medicine.uid }
  }
  if (p.stars < 50) {
    const fruit = hold('feast') ?? hold('fruit') ?? hold('berry')
    if (fruit) return { type: 'use', uid: fruit.uid }
  }
  const threats = f.enemies.filter(e => f.visible[index(f, e)] && !isNeutralKeeper(run, e))
  const adjacent = threats.find(e => canStep(f, p, e))
  if (adjacent) {
    const sleep = hold('sleep')
    if (sleep && threats.length > 2 && !adjacent.statuses.sleep) return { type: 'use', uid: sleep.uid }
    const bolt = hold('bolt') ?? hold('frost') ?? hold('fog')
    if (bolt && (p.hp < p.maxHp * 0.6 || adjacent.id === 'crab')) {
      return { type: 'shot', uid: bolt.uid, direction: offset(p, adjacent) }
    }
    return { type: 'attack', target: adjacent.uid }
  }

  function strength(value: Item, slot: 'attack' | 'defense') {
    const def = items[value.id]
    return def.kind === 'relic' ? def[slot] + value.upgrade : 0
  }
  for (const slot of ['attack', 'defense'] as const) {
    const other: Slot = slot === 'attack' ? 'defense' : 'attack'
    const current = p.inventory.find(value => value.uid === p.gear[slot])
    const best = p.inventory.filter(value => value.uid !== p.gear[other] && items[value.id].kind === 'relic')
      .sort((a, b) => strength(b, slot) - strength(a, slot))[0]
    if (best && !Object.values(p.gear).includes(best.uid) && strength(best, slot) > (current ? strength(current, slot) : 0)) {
      return { type: 'equip', uid: best.uid, slot }
    }
  }
  const bestAbility = p.inventory.find(value => {
    const def = items[value.id]
    return def.kind === 'relic' && ['mender', 'reflect', 'leech', 'scout'].includes(def.passive) &&
      !Object.values(p.gear).includes(value.uid)
  })
  if (!p.gear.ability && bestAbility) return { type: 'equip', uid: bestAbility.uid, slot: 'ability' }
  const bag = p.inventory.find(value => items[value.id].kind === 'bag')
  if (bag && !p.gear.bag) return { type: 'equip', uid: bag.uid, slot: 'bag' }
  const upgrade = hold('upgrade')
  if (upgrade && p.gear.attack) return { type: 'use', uid: upgrade.uid, upgradeSlot: 'attack' }

  if (same(p, f.exit)) return { type: 'descend' }
  const allowed = (point: { x: number; y: number }) => !closedChest(f, point) && !occupied(f, point)
  const end = route(f, p, f.exit, allowed)
  if (p.inventory.length < capacity(p.inventory, p.gear)) {
    const useful = (value: Item) => {
      const def = items[value.id]
      if (def.kind === 'relic') return ['attack', 'defense'].some(slot => {
        const worn = p.inventory.find(value => value.uid === p.gear[slot as Slot])
        return strength(value, slot as 'attack' | 'defense') > (worn ? strength(worn, slot as 'attack' | 'defense') : 0)
      }) || (!p.gear.ability && ['mender', 'reflect', 'leech', 'scout'].includes(def.passive))
      if (def.kind === 'bag') return !bag
      return ['salve', 'tonic', 'fruit', 'berry', 'feast', 'frost', 'bolt', 'upgrade', 'sleep'].includes(def.id) &&
        p.inventory.filter(value => value.id === def.id).length < 2
    }
    const loot = f.ground.filter(pile => pile.item && unpaidPrice(run, pile.item.uid) === undefined && useful(pile.item) &&
      (run.depth === 1 || f.visible[index(f, pile)]))
    if (loot.some(pile => same(pile, p))) return { type: 'pick' }
    const detours = loot.map(pile => route(f, p, pile, allowed))
      .filter(path => path.length > 0 && path.length < (run.depth === 1 ? 10 : 5))
      .sort((a, b) => a.length - b.length)
    if (detours.length) return { type: 'move', to: detours[0][0] }
  }
  if (end.length) return { type: 'move', to: end[0] }
  const chest = f.chests.find(value => canStep(f, p, value))
  if (chest) return { type: 'open', at: chest }
  const first = route(f, p, f.exit, () => true)[0]
  return first && allowed(first) && distance(first, p) === 1 ? { type: 'move', to: first } : { type: 'wait' }
}

test('初期持ち物から探索し、道具を拾って10階を踏破できる', t => {
  const summaries: string[] = []
  let wins = 0
  for (const seed of [17, 31, 64, 123, 265, 901, 1719, 3017]) {
    const profile = newProfile()
    start(profile, seed)
    for (let i = 0; i < 1200 && profile.run; i++) {
      const action = tactic(profile.run)
      assert.ok(applyAction(profile, action), `seed=${seed} turn=${i} action=${JSON.stringify(action)}`)
    }
    const last = profile.home.last
    if (last?.outcome === 'clear') wins++
    summaries.push(`${seed}: ${last?.outcome ?? 'running'} ${last?.depth ?? profile.run?.depth}F/${last?.turn ?? profile.run?.turn}T`)
  }
  t.diagnostic(summaries.join(' | '))
  assert.ok(wins >= 2, `踏破は ${wins} / 8 seed`)
})
