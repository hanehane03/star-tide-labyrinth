import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tideEnemyRules } from '../src/content/content.ts'
import type { Action } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'

function room() {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const { floor, player } = run
  floor.tiles.fill(1)
  floor.rooms = [{ x: 1, y: 1, w: floor.width - 2, h: floor.height - 2 }]
  floor.traps = []
  floor.chests = []
  floor.enemies = []
  Object.assign(player, { x: 5, y: 5 })
  const foe = (id: string, x: number, y: number) => {
    const enemy = spawnEnemy(run, { x, y }, id)
    floor.enemies.push(enemy)
    return enemy
  }
  return { profile, run, foe }
}

test('潮縫いクラゲはダメージを受けた仲間1体を癒やし、睡眠で止まる', () => {
  const { profile, run, foe } = room()
  const healer = foe('tide-healer', 7, 5)
  const ally = foe('crab', 8, 5)
  ally.hp = 3
  run.floorTurn = tideEnemyRules.support.every - 1
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(ally.hp, 8)
  healer.statuses.sleep = 1
  run.floorTurn = tideEnemyRules.support.every * 2 - 1
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(ally.hp, 8)
})

test('針星魚の遠距離攻撃は軸を外すと回避でき、返潮の襟飾りで軽減できる', () => {
  const { profile, run, foe } = room()
  foe('needle-fish', 5, 8)
  run.floorTurn = tideEnemyRules.ranged.every - 1
  const copy = structuredClone(profile)
  const protectedCopy = structuredClone(profile)
  const protectedPlayer = protectedCopy.run!.player
  const relic = item(++protectedCopy.run!.serial, 'ebb-mantle')
  protectedPlayer.inventory.push(relic)
  protectedPlayer.gear.ability = relic.uid
  const events: Parameters<typeof applyAction>[2] = []
  assert.ok(applyAction(profile, { type: 'wait' }, events))
  assert.ok(events.some(v => v.attacker?.kind === 'enemy' && !v.melee && v.damage === 6))
  assert.ok(applyAction(protectedCopy, { type: 'wait' }))
  assert.equal(protectedPlayer.hp - run.player.hp, tideEnemyRules.ranged.ward)
  assert.ok(applyAction(copy, { type: 'move', to: { x: 6, y: 5 } }))
  assert.equal(copy.run!.player.hp, copy.run!.player.maxHp)
})

test('星脈の針は回復役に特効があり、歩調の星砂で範囲内の敵を鈍らせる', () => {
  const { profile, run, foe } = room()
  const healer = foe('tide-healer', 6, 5)
  const plain = structuredClone(profile)
  const needle = item(++run.serial, 'wake-needle')
  run.player.inventory.push(needle)
  run.player.gear.ability = needle.uid
  run.player.guard = 30
  plain.run!.player.guard = 30
  const attack: Action = { type: 'attack', target: healer.uid }
  const base: Parameters<typeof applyAction>[2] = []
  const added: Parameters<typeof applyAction>[2] = []
  assert.ok(applyAction(plain, attack, base))
  assert.ok(applyAction(profile, attack, added))
  assert.equal(added[0].damage - base[0].damage, tideEnemyRules.support.weakness * (base[0].critical ? 2 : 1))
  const fish = foe('needle-fish', 6, 6)
  const distant = foe('crab', 10, 10)
  const sand = item(++run.serial, 'calm-sand')
  run.player.inventory.push(sand)
  assert.ok(applyAction(profile, { type: 'use', uid: sand.uid }))
  assert.ok(fish.statuses.slow)
  assert.equal(distant.statuses.slow, undefined)
  assert.ok(!run.player.inventory.includes(sand))
})
