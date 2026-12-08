import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { debugDungeons, applyDebug } from '../src/debug/actions.ts'
import { readableCodex } from '../src/core/codex.ts'
import { totalKills } from '../src/core/adventure.ts'
import { applyForge } from '../src/core/forge.ts'
import { harborSale } from '../src/core/shop.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { debugProfile, decode, load, openStore, save } from '../src/save/store.ts'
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
  assert.deepEqual(profile.home.codex?.enemyPlaces?.wisp, { 'star-lantern': [1] })
})

test('途中出現した衛兵が同じターンに倒れたときも図鑑へ登録する', () => {
  const profile = newProfile()
  start(profile, 71, undefined, 3)
  const run = profile.run!
  const { player, floor } = run
  Object.assign(player, { x: 10, y: 10, facing: 2 })
  floor.tiles.fill(1)
  floor.known.fill(1)
  floor.visible.fill(1)
  floor.rooms = [{ x: 10, y: 8, w: 1, h: 1 }]
  floor.traps = []
  floor.chests = []
  floor.enemies = [[10, 9], [10, 7], [9, 8], [11, 7], [11, 8]].map(([x, y]) =>
    ({ ...spawnEnemy(run, { x, y }, 'pursuer'), statuses: { confuse: 3 } }))
  const keeper = spawnEnemy(run, { x: 11, y: 10 }, 'shopkeeper')
  floor.enemies.push(keeper)
  floor.shop = { room: { x: 7, y: 7, w: 7, h: 7 }, keeper: keeper.uid, stock: [] }
  run.rng = 8
  assert.ok(applyAction(profile, { type: 'attack', target: keeper.uid }))
  assert.ok(run.floor.shop.wanted)
  assert.ok(run.log.includes('追徴の衛兵を倒した。'))
  assert.equal(totalKills(profile.home), 1)
  assert.deepEqual(profile.home.codex?.enemyPlaces?.pursuer, { 'star-lantern': [3] })
})

test('連続討伐を加算し、帰還・再開後にも通常とデバッグで別々に保持する', async () => {
  const profile = newProfile()
  start(profile, 71, undefined, 2)
  const run = profile.run!
  const { player, floor } = run
  floor.tiles.fill(1)
  floor.traps = []
  floor.chests = []
  const bolt = player.inventory.find(value => value.id === 'bolt')!
  for (const depth of [2, 2, 3]) {
    run.depth = depth
    floor.enemies = [spawnEnemy(run, add(player, directions[2]), 'bat')]
    floor.enemies[0].hp = 1
    assert.ok(applyAction(profile, { type: 'shot', uid: bolt.uid, direction: directions[2] }))
  }
  const scope = debugProfile(profile)
  const copied = scope.run!
  copied.floor.enemies = [spawnEnemy(copied, add(copied.player, directions[2]), 'bat')]
  copied.floor.enemies[0].hp = 1
  copied.rng = 17
  assert.ok(applyAction(scope, { type: 'attack' }))
  assert.equal(totalKills(scope.home), 4)
  assert.equal(totalKills(profile.home), 3)
  const token = player.inventory.find(value => value.id === 'home')!
  assert.ok(applyAction(profile, { type: 'use', uid: token.uid }))
  const saved = decode(structuredClone(profile))
  assert.equal(saved.home.last?.outcome, 'return')
  assert.equal(saved.home.codex?.enemies.bat, 3)
  assert.deepEqual(saved.home.codex?.enemyPlaces?.bat, { 'star-lantern': [2, 3] })
  const normalDb = await openStore()
  const debugDb = await openStore(true)
  try {
    await save(normalDb, 1, profile, 0)
    await save(debugDb, 1, scope, 0)
    assert.equal(totalKills((await load(normalDb, 1)).profile.home), 3)
    assert.equal(totalKills((await load(debugDb, 1)).profile.home), 4)
  } finally {
    normalDb.close()
    debugDb.close()
  }
})

test('従来の討伐数を保持し、場所は新しい討伐から記録する', () => {
  const profile = newProfile()
  profile.home.codex = { items: {}, enemies: { bat: 6 }, traps: [], terrain: [] }
  const saved = decode(structuredClone(profile))
  assert.equal(readableCodex(saved.home).enemies.bat, 6)
  assert.equal(saved.home.codex?.enemyPlaces, undefined)
})

test('道具の売却や特殊合成で手元から消えた旧セーブの品も図鑑に残る', () => {
  const profile = newProfile()
  profile.home.shards = 10
  profile.home.carry.push(item(10, 'lantern'), item(11, 'lens'), item(12, 'satchel'))
  assert.equal(harborSale(profile.home, 12), undefined)
  assert.ok(applyForge(profile, { type: 'fuse', base: 10, material: 11, inherit: [] }))
  const book = readableCodex(decode(profile).home)
  for (const id of ['satchel', 'lantern', 'lens', 'dream-beacon']) assert.equal(book.items[id].count, 1)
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
