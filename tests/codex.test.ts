import assert from 'node:assert/strict'
import { test } from 'node:test'
import { debugDungeons, applyDebug } from '../src/debug/actions.ts'
import { readableCodex } from '../src/core/codex.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { add, directions, canStep } from '../src/world/grid.ts'

test('未識別の遺物は図鑑へ登録せず、識別・装備・持ち帰りの段階を記録', () => {
  const profile = newProfile()
  const dungeon = debugDungeons.find(def => def.id === 'trial-unidentified')!
  start(profile, 71, dungeon)
  const run = profile.run!
  run.floor.enemies = []
  const found = { ...item(++run.serial, 'astrolabe', 4), unidentified: true as const }
  run.floor.ground.push({ x: run.player.x, y: run.player.y, item: found })
  assert.ok(applyAction(profile, { type: 'pick' }))
  assert.equal(profile.home.codex?.items.astrolabe, undefined)
  const appraisal = item(++run.serial, 'appraisal')
  run.player.inventory.push(appraisal)
  assert.ok(applyAction(profile, { type: 'appraise', uid: appraisal.uid, itemTarget: found.uid }))
  assert.deepEqual(profile.home.codex?.items.astrolabe, { count: 1, highest: 4 })
  assert.ok(applyAction(profile, { type: 'equip', uid: found.uid, slot: 'attack' }))
  assert.ok(profile.home.codex?.items.astrolabe?.used)
  assert.ok(applyAction(profile, { type: 'unequip', slot: 'attack' }))
  assert.ok(applyAction(profile, { type: 'drop', uid: found.uid }))
  assert.ok(applyAction(profile, { type: 'pick' }))
  assert.equal(profile.home.codex?.items.astrolabe?.count, 1)
  const home = run.player.inventory.find(value => value.id === 'home')!
  assert.ok(applyAction(profile, { type: 'use', uid: home.uid }))
  assert.deepEqual(decode(structuredClone(profile)).home.codex?.items.astrolabe,
    { count: 1, highest: 4, used: true, returned: true })
})

test('敵の討伐と罠の発見が死亡後にも残る', () => {
  const profile = newProfile()
  start(profile, 12)
  const run = profile.run!
  const at = directions.map(dir => add(run.player, dir)).find(point => canStep(run.floor, run.player, point))!
  const enemy = spawnEnemy(run, at, 'wisp')
  enemy.hp = 1
  run.floor.enemies = [enemy]
  run.floor.traps = [{ ...at, id: 'spike', shown: false }]
  for (let i = 0; i < 7 && run.floor.enemies.length; i++) assert.ok(applyAction(profile, { type: 'attack', target: enemy.uid }))
  assert.equal(profile.home.codex?.enemies.wisp, 1)
  assert.ok(profile.home.codex?.traps.includes('spike'))
  run.player.hp = 1
  run.player.stars = 0
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(profile.home.last?.outcome, 'death')
  assert.equal(decode(structuredClone(profile)).home.codex?.enemies.wisp, 1)
})

test('旧セーブの所持品は読み取り時に表示し、図鑑の見本はデバッグ専用', () => {
  const normal = decode(newProfile())
  const pristine = structuredClone(normal)
  assert.ok(readableCodex(normal.home).items.salve.count)
  assert.ok(applyDebug(normal, { type: 'codex-sample' }))
  const debug = debugProfile(normal)
  assert.equal(applyDebug(debug, { type: 'codex-sample' }), undefined)
  assert.equal(applyDebug(debug, { type: 'codex-sample' }), undefined)
  assert.equal(readableCodex(debug.home).items.flint?.count, 1)
  assert.ok(debug.home.resonances?.length && debug.home.codex?.enemies.wisp)
  assert.deepEqual(normal, pristine)
})
