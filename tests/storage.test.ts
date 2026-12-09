import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newProfile, start, transferItems } from '../src/core/profile.ts'
import { expandStorage, maxStorageRank, stackItems, storageCapacity, storageQuote, usedSlots } from '../src/core/storage.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { item } from '../src/world/generate.ts'
import { applyAction } from '../src/core/turn.ts'
import { floorStay } from '../src/content/floor-stay.ts'
import { combatPlayback } from '../src/ui/combat-playback.ts'

test('旧セーブは200枠で開き、拡張は星片を一度消費して保存され、2000枠で止まる', () => {
  const legacy = newProfile(); const { home } = legacy
  assert.deepEqual(decode(structuredClone(legacy)), legacy)
  assert.equal(storageCapacity(home), 200)
  assert.equal(expandStorage(home), false)
  home.shards = 2000
  for (let i = 0; i < maxStorageRank; i++) {
    const quote = storageQuote(home)!
    const before = home.shards
    assert.equal(expandStorage(home), true)
    assert.equal(before - home.shards, quote.cost)
    assert.equal(storageCapacity(home), quote.next)
  }
  assert.equal(storageCapacity(home), 2000)
  assert.equal(expandStorage(home), false)
  assert.equal(storageCapacity(decode(structuredClone(legacy)).home), 2000)
})

test('一括移動と容量検査は原子的で、侵蝕固定品を含む操作では他の品も移動しない', () => {
  const profile = newProfile(); const { home } = profile
  const relic = { ...item(10, 'shield'), eroded: true, favorite: true } as const
  home.carry.push(relic)
  home.gear.defense = relic.uid
  const before = structuredClone(home)
  assert.equal(transferItems(home, [1, 10], true), false)
  assert.equal(transferItems(home, [1, 1], true), false)
  assert.deepEqual(home, before)
  assert.equal(transferItems(home, [1, 2, 3], true), true)
  assert.deepEqual(home.warehouse.map(value => value.uid), [1, 2, 3])
  assert.equal(usedSlots(home.warehouse), 2)
  assert.equal(transferItems(home, [1, 2], false), true)
  assert.deepEqual(decode(structuredClone(profile)).home.carry.find(value => value.uid === 10), relic)
})

test('1枠に5個まで。拾得・使用・再開で個体を保持し、帰還枠では1個ずつ数える', () => {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const { player, floor } = run
  floor.enemies = []; floor.traps = []
  player.inventory = Array.from({ length: 5 }, () => item(++run.serial, 'salve'))
  assert.equal(usedSlots(player.inventory), 1)
  while (usedSlots(player.inventory) < 20) player.inventory.push(item(++run.serial, 'tonic'))
  const extra = item(++run.serial, 'salve')
  floor.ground = [{ x: player.x, y: player.y, item: extra }]
  assert.equal(applyAction(profile, { type: 'pick' }), false)
  const [first] = player.inventory
  player.hp = 15
  assert.ok(applyAction(profile, { type: 'use', uid: first.uid }))
  assert.ok(applyAction(profile, { type: 'pick' }))
  const restored = decode(structuredClone(profile))
  const stack = stackItems(restored.run!.player.inventory).find(group => group[0].id === 'salve')!
  assert.equal(stack.length, 5)
  assert.ok(stack.some(value => value.uid === extra.uid))
  floor.gate = { x: player.x, y: player.y }; floor.returnLimit = 1
  assert.equal(applyAction(profile, { type: 'gate', chosen: stack.map(value => value.uid) }), false)
  assert.ok(applyAction(profile, { type: 'gate', chosen: [extra.uid] }))
  assert.deepEqual(profile.home.carry.map(value => value.uid), [extra.uid])
})

test('警告・倉庫の検証操作はデバッグ用、演出速度だけが実時間の再生長を変える', () => {
  const normal = newProfile()
  const debug = debugProfile(normal)
  assert.ok(applyDebug(normal, { type: 'storage-kit' }))
  assert.equal(applyDebug(debug, { type: 'storage-kit' }), undefined)
  assert.equal(normal.home.shards, 0)
  assert.ok(start(debug, 17))
  assert.equal(applyDebug(debug, { type: 'stay-warning' }), undefined)
  assert.equal(debug.run!.floorTurn, floorStay.warning - 1)
  assert.ok(applyAction(debug, { type: 'wait' }))
  assert.ok(debug.run!.log.some(line => line.includes('星灯がかすかに揺れた')))
  const standard = combatPlayback([], [], 500)
  const fast = combatPlayback([], [], 500, 1.5)
  assert.equal(standard.end - standard.start, 240)
  assert.equal(fast.end - fast.start, 160)
})
