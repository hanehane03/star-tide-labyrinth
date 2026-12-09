import assert from 'node:assert/strict'
import { test } from 'node:test'
import { balance } from '../src/content/content.ts'
import { start, newProfile } from '../src/core/profile.ts'
import { harborPurchase, harborSale, shopSale } from '../src/core/shop.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'
import { usedSlots } from '../src/core/storage.ts'

test('購入時の星貨と固有IDを確定し、資金不足・満杯・未知の商品では変化しない', () => {
  const { home } = newProfile()
  const before = structuredClone(home)
  assert.ok(harborPurchase(home, 'salve'))
  assert.ok(harborPurchase(home, 'crown'))
  assert.deepEqual(home, before)
  home.warehouse.push(item(99, 'flint'))
  home.gold = 15
  assert.equal(harborPurchase(home, 'salve'), undefined)
  assert.equal(home.carry.at(-1)?.uid, 100)
  assert.equal(home.gold, 5)
  home.gold = 100
  while (usedSlots(home.carry) < balance.bagCapacity) home.carry.push(item(101 + home.carry.length, 'tonic'))
  const full = structuredClone(home)
  assert.ok(harborPurchase(home, 'antidote'))
  assert.deepEqual(home, full)
  assert.equal(harborPurchase(home, 'salve'), undefined)
  assert.equal(usedSlots(home.carry), balance.bagCapacity)
})

test('保護・侵蝕・容量を検査し、装備した通常遺物は外してから星貨に換える', () => {
  const profile = newProfile()
  const { home } = profile
  const protectedItem = { ...item(75, 'flint', 2), locked: true } as const
  const erodedItem = { ...item(76, 'mirror'), eroded: true } as const
  const regular = item(77, 'bell', 2)
  const bag = item(78, 'satchel')
  home.carry.push(protectedItem, erodedItem, regular, bag)
  home.gear = { attack: regular.uid, defense: erodedItem.uid, bag: bag.uid }
  while (usedSlots(home.carry) < balance.bagCapacity + 2) home.carry.push(item(100 + home.carry.length, 'tonic'))
  const before = structuredClone(home)
  for (const id of [protectedItem.uid, erodedItem.uid, bag.uid]) assert.ok(harborSale(home, id))
  assert.deepEqual(home, before)
  const quote = shopSale(home.carry, home.gear, regular.uid)
  assert.ok(!('error' in quote))
  assert.equal(harborSale(home, regular.uid), undefined)
  assert.equal(home.gold, quote.price)
  assert.equal(home.gear.attack, undefined)
  assert.deepEqual(decode(JSON.parse(JSON.stringify(profile))), profile)
  assert.equal(start(profile, 42), true)
  assert.equal(profile.run?.player.gold, quote.price)
})

test('道具屋の検証キットは港のデバッグセーブのみに追加できる', () => {
  const profile = newProfile()
  const debug = debugProfile(profile)
  const command = { type: 'harbor-shop-kit' } as const
  assert.ok(applyDebug(profile, command))
  assert.equal(applyDebug(debug, command), undefined)
  assert.equal(debug.home.gold, 100)
  assert.equal(debug.home.carry.length, profile.home.carry.length + 1)
  assert.equal(profile.home.gold, 0)
  assert.equal(start(debug, 17), true)
  assert.ok(applyDebug(debug, command))
})
