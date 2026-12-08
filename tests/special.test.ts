import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, forgeRules } from '../src/content/content.ts'
import { specialFloors, type SpecialFloorId } from '../src/content/special-floors.ts'
import { defaultFloorBalance } from '../src/content/dungeon-balance.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { add, directions, shortestPath, walkable } from '../src/world/grid.ts'

test('各特殊フロアを再現でき、出口への通路と限定報酬・発見記録を保持する', () => {
  for (const id of Object.keys(specialFloors) as SpecialFloorId[]) {
    const profile = newProfile()
    start(profile, 71, corridor, 4, { special: id })
    const { floor } = profile.run!
    assert.equal(floor.special?.id, id)
    assert.ok(shortestPath(floor, floor.start, floor.exit).length > 0)
    if (id === 'forge') assert.ok(floor.chests.some(chest => chest.item.id === forgeRules.crucible))
    if (id === 'phantom') assert.ok(floor.chests.some(chest => chest.item.id === 'astrolabe'))
    assert.deepEqual(decode(structuredClone(profile)).home.exploration?.floors, [id])
  }
})

test('星力の泉と休息地は入口で一度だけ回復する', () => {
  for (const id of ['spring', 'rest'] as const) {
    const profile = newProfile()
    start(profile, 71, corridor, 4, { special: id })
    const { player, floor } = profile.run!
    floor.enemies = []
    const key = id === 'spring' ? 'stars' : 'hp'
    player[key] = 1
    assert.ok(applyAction(profile, { type: 'attune' }))
    assert.equal(player[key], Math.min(id === 'spring' ? player.maxStars : player.maxHp,
      1 + (id === 'spring' ? defaultFloorBalance.special.starRecovery : defaultFloorBalance.special.restRecovery)))
    assert.equal(floor.special?.spent, true)
    assert.ok(!applyAction(profile, { type: 'attune' }))
    assert.ok(decode(structuredClone(profile)).run!.floor.special?.spent)
  }
})

test('隠し部屋は壁のまま保存でき、近くで素振りすると一度だけ開く', () => {
  const normal = newProfile()
  const profile = debugProfile(normal)
  assert.ok(applyDebug(normal, { type: 'floor', id: corridor.id, depth: 5, seed: 67, secret: true }))
  for (let seed = 60; seed < 80; seed++) {
    assert.equal(applyDebug(profile, { type: 'floor', id: corridor.id, depth: 5, seed, secret: true }), undefined)
    assert.ok(profile.run!.floor.secret)
  }
  const { floor, player } = profile.run!
  floor.enemies = []
  const secret = floor.secret!
  const entrance = secret.entrance
  assert.ok(!walkable(floor, entrance))
  assert.ok(!decode(structuredClone(profile), true).run!.floor.secret?.opened)
  const beside = directions.filter(dir => !dir.x || !dir.y).map(dir => add(entrance, dir)).find(at => walkable(floor, at))!
  Object.assign(player, beside)
  assert.ok(applyAction(profile, { type: 'attack' }))
  assert.ok(walkable(floor, entrance))
  assert.ok(shortestPath(floor, player, secret.room).length > 0)
  assert.ok(applyAction(profile, { type: 'attack' }))
  assert.equal(profile.home.exploration?.secretRooms, 1)
  assert.equal(decode(structuredClone(profile), true).home.exploration?.secretRooms, 1)
  assert.equal(normal.home.exploration, undefined)
})
