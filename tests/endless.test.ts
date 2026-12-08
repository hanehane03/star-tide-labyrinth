import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drownedSanctum } from '../src/content/sanctum.ts'
import { endlessCorridor, primordialSpire, silentSanctum } from '../src/content/endgame.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'

test('無限回廊は120Fから続き、到達記録を保存し、区切りで通常と別の報酬を得る', () => {
  const p = newProfile()
  assert.equal(start(p, 17, endlessCorridor, 120), false)
  p.home.clearedDungeons = [primordialSpire.id]
  assert.ok(start(p, 17, endlessCorridor, 120))
  const run = p.run!
  assert.ok(run.floor.chests.some(chest => chest.item.id === 'endless-glass'))
  assert.ok(run.floor.gate)
  const returning = decode(structuredClone(p))
  const returnRun = returning.run!
  Object.assign(returnRun.player, returnRun.floor.gate)
  assert.ok(applyAction(returning, { type: 'gate', chosen: [] }))
  assert.equal(returning.home.last?.outcome, 'return')
  assert.equal(returning.home.last?.shards, 0)
  Object.assign(run.player, run.floor.exit)
  assert.ok(applyAction(p, { type: 'descend' }))
  assert.equal(p.run!.depth, 121)
  const loaded = decode(structuredClone(p))
  assert.equal(loaded.run?.depth, 121)
  assert.equal(loaded.home.journal?.dungeons[endlessCorridor.id].depth, 121)
  assert.ok(!loaded.home.clearedDungeons?.includes(endlessCorridor.id))
})

test('静星の禁域では自然回復を止め、薬と再生の効果は利用できる', () => {
  const p = newProfile()
  p.home.clearedDungeons = [drownedSanctum.id]
  assert.ok(start(p, 17, silentSanctum))
  const run = p.run!
  run.floor.enemies = []
  const relic = item(++run.serial, 'bell')
  run.player.inventory.push(relic)
  run.player.gear.ability = relic.uid
  run.player.hp = 8
  for (let turn = 0; turn < 6; turn++) assert.ok(applyAction(p, { type: 'wait' }))
  assert.equal(run.player.hp, 8)
  const salve = run.player.inventory.find(value => value.id === 'salve')!
  assert.ok(applyAction(p, { type: 'use', uid: salve.uid }))
  assert.equal(run.player.hp, 26)
  run.player.statuses.regen = 2
  assert.ok(applyAction(p, { type: 'wait' }))
  assert.equal(run.player.hp, 28)
  const restored = decode(structuredClone(p))
  assert.equal(restored.run?.dungeon.noNaturalRecovery, true)
})
