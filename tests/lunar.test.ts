import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lunarAltar, silentSanctum } from '../src/content/endgame.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { distance } from '../src/world/grid.ts'

function altar(depth = 6) {
  const profile = newProfile()
  profile.home.clearedDungeons = [silentSanctum.id]
  assert.ok(start(profile, 17, lunarAltar, depth))
  return { profile, run: profile.run! }
}

test('月映の神託者は距離を取り、十字予告と自分を中心とした輪を使い分ける', () => {
  const { profile, run } = altar()
  const enemy = run.floor.enemies[0]
  Object.assign(run.player, { x: enemy.x, y: enemy.y + 1 })
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(distance(enemy, run.player), 2)
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.floor.boss!.attack?.move, 'cross')
  assert.deepEqual(run.floor.boss!.attack?.center, { x: run.player.x, y: run.player.y })
  assert.ok(applyAction(profile, { type: 'move', to: { x: run.player.x + 1, y: run.player.y + 1 } }))
  const hp = run.player.hp
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.player.hp, hp)
  enemy.hp = 21
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.floor.boss!.attack?.move, 'ring')
  assert.deepEqual(run.floor.boss!.attack?.center, { x: enemy.x, y: enemy.y })
  assert.equal(decode(structuredClone(profile)).run!.floor.boss!.attack?.move, 'ring')
})

test('月縁の衛士の盾は眠りで無効化でき、夜明けの小瓶は状態異常中に回復量が増える', () => {
  const { profile, run } = altar(2)
  const p = run.player
  Object.assign(p, { x: 5, y: 5 })
  run.floor.tiles.fill(1)
  run.floor.traps = []
  run.floor.chests = []
  const enemy = spawnEnemy(run, { x: 5, y: 7 }, 'glint-guard')
  run.floor.enemies = [enemy]
  const bolt = p.inventory.find(value => value.id === 'bolt')!
  const shot = { type: 'shot', uid: bolt.uid, direction: { x: 0, y: 1 } } as const
  assert.ok(applyAction(profile, shot))
  assert.equal(enemy.hp, 11)
  Object.assign(enemy, { x: 5, y: 7 })
  enemy.statuses.sleep = 2
  assert.ok(applyAction(profile, shot))
  assert.equal(enemy.hp, 1)
  run.floor.enemies = []
  const tonic = item(++run.serial, 'dawn-tonic')
  p.inventory.push(tonic)
  p.hp = 8
  p.statuses.poison = 3
  assert.ok(applyAction(profile, { type: 'use', uid: tonic.uid }))
  assert.equal(p.hp, 24)
  assert.equal(p.statuses.poison, undefined)
})
