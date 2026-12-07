import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, forgeRules } from '../src/content/content.ts'
import { abilities, applyForge, fusionOptions, previewForge, sockets } from '../src/core/forge.ts'
import type { Action, ForgeRequest } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { generateFloor, item } from '../src/world/generate.ts'

test('星片で確実に＋1、費用が上がり＋99で止まる。資金不足では変更しない', () => {
  const profile = newProfile()
  profile.home.carry = [{ ...item(10, 'flint', 4), locked: true }]
  profile.home.shards = 2
  const request = { type: 'enhance', base: 10 } as const
  const before = structuredClone(profile)
  const preview = previewForge(profile, request)
  assert.ok('result' in preview)
  assert.deepEqual([preview.base.upgrade, preview.result.upgrade, preview.shards], [4, 5, 1])
  assert.deepEqual(profile, before)
  assert.equal(applyForge(profile, request), true)
  assert.deepEqual([profile.home.carry[0].upgrade, profile.home.shards], [5, 1])
  const tooPoor = structuredClone(profile)
  assert.equal(applyForge(profile, request), false)
  assert.deepEqual(profile, tooPoor)
  profile.home.carry[0].upgrade = 98
  profile.home.shards = 100
  assert.equal(applyForge(profile, request), true)
  assert.equal(profile.home.carry[0].upgrade, forgeRules.maxUpgrade)
  assert.equal(profile.home.shards, 80)
  assert.equal(applyForge(profile, request), false)
})

test('通常合成は強化値を加算し、継承を適用して素材の装備を外す。重複・保護素材は拒否', () => {
  const profile = newProfile()
  const base = { ...item(10, 'shield', 97), locked: true }
  const donor = { ...item(11, 'mirror', 4), locked: true }
  profile.home.carry = [base, donor, item(12, 'whorl', 2)]
  profile.home.gear = { defense: base.uid, ability: donor.uid }
  profile.home.shards = 6
  const request: ForgeRequest = { type: 'fuse', base: base.uid, material: donor.uid, inherit: ['reflect'] }
  const locked = structuredClone(profile)
  assert.equal(applyForge(profile, request), false)
  assert.deepEqual(profile, locked)
  donor.locked = false
  assert.equal(applyForge(profile, { ...request, inherit: ['reflect', 'reflect'] }), false)
  assert.equal(applyForge(profile, request), true)
  const result = profile.home.carry[0]
  assert.deepEqual([result.uid, result.id, result.upgrade, result.locked, profile.home.shards], [base.uid, base.id, 99, true, 4])
  assert.deepEqual(abilities(result), ['shell', 'reflect'])
  assert.deepEqual(profile.home.gear, { defense: base.uid })
  assert.deepEqual(fusionOptions(result, profile.home.carry[1]).choices, [])
  assert.equal(applyForge(profile, { ...request, material: 12, inherit: ['reflect'] }), false)
  start(profile, 17)
  assert.ok(stats(profile.run!.player).passives.has('reflect'))
})

test('枠拡張は星晶1個で＋1、＋2枠まで。上限超過と無効果な合成では何も失わない', () => {
  const profile = newProfile()
  profile.home.carry = [
    { ...item(10, 'watch'), inherited: ['lucid'] },
    item(11, 'bell'), item(12, forgeRules.socketStone), item(13, forgeRules.socketStone), item(14, forgeRules.socketStone),
  ]
  profile.home.shards = 2
  const request: ForgeRequest = { type: 'fuse', base: 10, material: 11, inherit: ['mender'] }
  const before = structuredClone(profile)
  assert.equal(applyForge(profile, request), false)
  assert.equal(applyForge(profile, { ...request, inherit: [] }), false)
  assert.deepEqual(profile, before)
  for (const tool of [12, 13]) assert.equal(applyForge(profile, { type: 'expand', base: 10, tool }), true)
  assert.equal(sockets(profile.home.carry[0]), 3)
  assert.equal(applyForge(profile, { type: 'expand', base: 10, tool: 14 }), false)
  assert.equal(applyForge(profile, request), true)
  assert.deepEqual(abilities(profile.home.carry[0]), ['haste', 'lucid', 'mender'])
  assert.deepEqual(profile.home.carry.map(entry => entry.uid), [10, 14])
  assert.equal(profile.home.shards, 0)
})

test('特殊合成の順序を問わず、固有能力を維持して新しい遺物になる', () => {
  for (const [baseId, donorId] of [['lantern', 'lens'], ['lens', 'lantern']]) {
    const profile = newProfile()
    const base = { ...item(10, baseId, 3), locked: true, socketBonus: 1 }
    const donor = item(11, donorId, -2)
    profile.home.carry = [base, donor]
    profile.home.shards = 3
    const options = fusionOptions(base, donor)
    const request: ForgeRequest = { type: 'fuse', base: 10, material: 11, inherit: options.choices }
    assert.equal(applyForge(profile, request), false)
    base.locked = false
    assert.equal(applyForge(profile, request), true)
    const result = profile.home.carry[0]
    assert.deepEqual([result.id, result.upgrade, result.socketBonus, profile.home.shards], ['dream-beacon', 1, 1, 0])
    assert.deepEqual(abilities(result), ['lucid', 'scout'])
  }
})

test('探索中は専用品を1個消費して1ターン進み、星片と不成立の試行は無消費', () => {
  const profile = newProfile()
  profile.home.shards = 7
  profile.home.carry = [
    item(10, 'flint', 1), item(11, 'orb', 2), item(12, forgeRules.crucible), item(13, forgeRules.socketStone),
  ]
  start(profile, 17)
  const run = profile.run!
  run.floor.enemies = []
  run.player.statuses.regen = 5
  const fuse: Action = { type: 'forge', request: { type: 'fuse', base: 10, material: 11, tool: 12, inherit: ['antidote'] } }
  const before = structuredClone(profile)
  assert.equal(applyAction(profile, { ...fuse, request: { ...fuse.request, tool: 13 } }), false)
  assert.equal(applyAction(profile, { type: 'forge', request: { type: 'enhance', base: 10 } }), false)
  assert.deepEqual(profile, before)
  assert.equal(applyAction(profile, fuse), true)
  assert.equal(applyAction(profile, { type: 'forge', request: { type: 'expand', base: 10, tool: 13 } }), true)
  assert.equal(applyAction(profile, fuse), false)
  assert.deepEqual([run.turn, run.player.statuses.regen, profile.home.shards], [2, 3, 7])
  assert.deepEqual(run.player.inventory.map(value => value.uid), [10])
  assert.deepEqual(decode(JSON.parse(JSON.stringify(profile))), profile)
})

test('保護は投棄、投擲、消滅する発動を防ぎ、セーブから復元される', () => {
  const profile = newProfile()
  profile.home.carry = [{ ...item(10, 'flint'), locked: true }]
  start(profile, 17)
  const before = structuredClone(profile)
  for (const action of [{ type: 'drop', uid: 10 }, { type: 'throw', uid: 10, direction: { x: 0, y: 1 } },
    { type: 'use', uid: 10 }] as const) assert.equal(applyAction(profile, action), false)
  assert.deepEqual(profile, before)
  assert.equal(decode(JSON.parse(JSON.stringify(profile))).run!.player.inventory[0].locked, true)
  const value = profile.run!.player.inventory[0]
  value.inherited = ['shell', 'shell']
  assert.throws(() => decode(profile))
  value.inherited = ['keen']
  assert.throws(() => decode(profile))
  value.inherited = ['shell']
  value.socketBonus = 3
  assert.throws(() => decode(profile))
})

test('星器は3F、星晶は7Fから床に出現し、特殊合成の遺物は自然出現しない', () => {
  const found = new Set<string>()
  for (const depth of [2, 3, 6, 7, 10]) {
    for (let seed = 1; seed <= 128; seed++) {
      const floor = generateFloor({ dungeon: corridor, depth, rng: seed * 12379, serial: 0 })
      for (const entry of [...floor.ground, ...floor.chests]) {
        const id = entry.item?.id
        assert.notEqual(id, 'dream-beacon')
        if (id === forgeRules.crucible) assert.ok(depth >= 3)
        if (id === forgeRules.socketStone) assert.ok(depth >= 7)
        if (id) found.add(id)
      }
    }
  }
  assert.ok(found.has(forgeRules.crucible) && found.has(forgeRules.socketStone))
})
