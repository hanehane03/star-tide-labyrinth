import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, moonMaze } from '../src/content/content.ts'
import { drownedSanctum, undertowSigil } from '../src/content/sanctum.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { shallowAt, shallowWater } from '../src/world/flood.ts'
import { generateFloor, item } from '../src/world/generate.ts'
import { add, canStep, directions, route } from '../src/world/grid.ts'

test('深星の聖域は月影の迷宮で解放し、50階の固定シード生成で浅瀬を避けて到達できる', () => {
  const profile = newProfile()
  assert.equal(start(profile, 17, drownedSanctum), false)
  profile.home.clearedDungeons = [moonMaze.id]
  assert.ok(start(profile, 17, drownedSanctum, 50))
  const { run } = profile
  Object.assign(run!.player, run!.floor.exit)
  assert.equal(applyAction(profile, { type: 'descend' }), false)
  const sentry = run!.floor.enemies[0]
  Object.assign(run!.player, { x: sentry.x, y: sentry.y + 1 })
  sentry.hp = 1
  run!.rng = 17
  assert.ok(applyAction(profile, { type: 'attack', target: sentry.uid }))
  Object.assign(run!.player, run!.floor.exit)
  assert.ok(applyAction(profile, { type: 'descend' }))
  assert.equal(profile.home.last?.shards, 26)
  for (const seed of [2, 7, 17, 31, 55]) {
    for (let depth = 1; depth <= 50; depth++) {
      const floor = generateFloor({ dungeon: drownedSanctum, depth, rng: seed, serial: 0 })
      assert.ok(floor.tiles.includes(shallowWater))
      const dry = (at: typeof floor.exit) => !shallowAt(floor, at)
      assert.ok(route(floor, floor.start, floor.exit, dry).length > 0, `seed=${seed} depth=${depth}`)
      if (floor.gate) assert.ok(route(floor, floor.start, floor.gate, dry).length > 0)
    }
  }
})

test('浅瀬を踏むと星力を1消費し、淵潮の水晶を装備すると防げる。地形を保存する', () => {
  const profile = newProfile()
  profile.home.clearedDungeons = [moonMaze.id]
  assert.ok(start(profile, 17, drownedSanctum))
  const run = profile.run!
  run.floor.enemies = []
  run.floor.traps = []
  const i = run.floor.tiles.indexOf(shallowWater)
  const at = { x: i % run.floor.width, y: Math.floor(i / run.floor.width) }
  const dry = directions.map(dir => add(at, dir)).find(p => !shallowAt(run.floor, p) && canStep(run.floor, p, at))!
  Object.assign(run.player, dry)
  const warded = decode(structuredClone(profile))
  const protectedRun = warded.run!
  const relic = item(++protectedRun.serial, undertowSigil.id)
  protectedRun.player.inventory.push(relic)
  protectedRun.player.gear.ability = relic.uid
  const initial = run.player.stars
  assert.ok(applyAction(profile, { type: 'move', to: at }))
  assert.ok(applyAction(warded, { type: 'move', to: at }))
  assert.equal(run.player.stars, initial - 1)
  assert.equal(protectedRun.player.stars, initial)
  assert.ok(decode(structuredClone(profile)).home.codex?.terrain.includes('shallows'))
})

test('希少遺物の抽選は聖域8F以降だけに限定する', () => {
  const hasRelic = (floor: ReturnType<typeof generateFloor>) => [...floor.ground, ...floor.chests]
    .some(pile => pile.item?.id === undertowSigil.id)
  let finds = 0
  for (let seed = 1; seed <= 128; seed++) {
    assert.ok(!hasRelic(generateFloor({ dungeon: corridor, depth: 8, rng: seed, serial: 0 }, { special: 'treasure' })))
    assert.ok(!hasRelic(generateFloor({ dungeon: drownedSanctum, depth: 7, rng: seed, serial: 0 }, { special: 'treasure' })))
    if (hasRelic(generateFloor({ dungeon: drownedSanctum, depth: 8, rng: seed, serial: 0 }, { special: 'treasure' }))) finds++
  }
  assert.ok(finds > 0)
})
