import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { corridor, forgeRules } from '../src/content/content.ts'
import { applyForge } from '../src/core/forge.ts'
import { canAccess, newProfile, start } from '../src/core/profile.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { Conflict, debugProfile, decode, load, openStore, save } from '../src/save/store.ts'
import { spawnEnemy } from '../src/world/generate.ts'
import { add, canStep, directions } from '../src/world/grid.ts'

test('デバッグセーブの複製、操作、競合と初期化が通常3枠に波及しない', async () => {
  const normalDb = await openStore()
  const debugDb = await openStore(true)
  try {
    assert.notEqual(normalDb.name, debugDb.name)
    const normal = newProfile()
    normal.home.shards = 4
    start(normal, 17)
    const normalRevision = await save(normalDb, 2, normal, 0)
    const untouched = await load(normalDb, 2)
    const sandbox = debugProfile(untouched.profile)
    assert.equal(applyDebug(sandbox, { type: 'currency', currency: 'shards', operation: 'add', amount: 10 }), undefined)
    assert.deepEqual(normal, untouched.profile)
    const debugRevision = await save(debugDb, 1, sandbox, 0)
    assert.equal((await load(debugDb, 1)).profile.home.shards, 14)
    await assert.rejects(save(normalDb, 2, sandbox, normalRevision), /通常セーブ/)
    await assert.rejects(save(debugDb, 1, normal, debugRevision), /デバッグ用セーブ/)
    assert.throws(() => decode(sandbox), /プレイ区分/)
    assert.throws(() => decode({ ...normal, run: { ...normal.run, player: { ...normal.run!.player, debug: { attack: 999 } } } }))
    const reset = debugProfile()
    const next = await save(debugDb, 1, reset, debugRevision, true)
    await assert.rejects(save(debugDb, 1, sandbox, debugRevision), Conflict)
    const row = await new Promise<{ current: unknown; backup: unknown }>((resolve, reject) => {
      const req = debugDb.transaction('slots').objectStore('slots').get(1)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    assert.deepEqual(row.current, reset)
    assert.deepEqual(row.backup, reset)
    assert.equal((await load(debugDb, 1)).revision, next)
    assert.deepEqual(await load(normalDb, 2), untouched)
    assert.equal((await load(normalDb, 1)).revision, 0)
    assert.equal((await load(normalDb, 3)).revision, 0)
  } finally { normalDb.close(); debugDb.close() }
})

test('デバッグの通貨と道具付与、強化値と継承枠の編集が工房で利用できる', () => {
  const normal = newProfile()
  const grant = { type: 'give', id: 'flint', amount: 1, where: 'carry' } as const
  assert.match(applyDebug(normal, grant)!, /デバッグ専用/)
  const profile = debugProfile(normal)
  assert.equal(applyDebug(profile, { type: 'currency', currency: 'shards', operation: 'set', amount: 100 }), undefined)
  assert.equal(applyDebug(profile, { type: 'currency', currency: 'gold', operation: 'add', amount: 90 }), undefined)
  assert.equal(applyDebug(profile, grant), undefined)
  assert.equal(applyDebug(profile, { ...grant, id: forgeRules.crucible }), undefined)
  assert.equal(applyDebug(profile, { ...grant, id: 'satchel', where: 'warehouse' }), undefined)
  const relic = profile.home.carry.find(entry => entry.id === 'flint')!
  assert.equal(applyDebug(profile, { type: 'relic', uid: relic.uid, upgrade: 24, socketBonus: 2, inherited: ['reflect'] }), undefined)
  assert.deepEqual(relic.inherited, ['reflect'])
  assert.equal(relic.socketBonus, 2)
  assert.equal(applyForge(profile, { type: 'enhance', base: relic.uid }), true)
  assert.equal(profile.home.carry.find(entry => entry.uid === relic.uid)?.upgrade, 25)
  assert.equal(profile.home.shards, 95)
  assert.equal(profile.home.gold, 90)
  assert.equal(profile.home.warehouse[0].id, 'satchel')
  const before = structuredClone(profile)
  assert.ok(applyDebug(profile, { type: 'relic', uid: relic.uid, upgrade: 100, socketBonus: 2, inherited: [] }))
  assert.ok(applyDebug(profile, { ...grant, id: 'unknown' }))
  assert.ok(applyDebug(profile, { ...grant, amount: 20 }))
  assert.deepEqual(profile, before)
})

test('階層移動、敵・罠の配置と解放をデータ定義に従って処理する', () => {
  const profile = debugProfile()
  const floor = { type: 'floor', id: corridor.id, depth: 5, seed: 17 } as const
  assert.equal(applyDebug(profile, floor), undefined)
  const run = profile.run!
  assert.equal(run.depth, 5)
  assert.equal(run.turn, 0)
  assert.equal(applyDebug(profile, { type: 'spawn', id: 'armor' }), undefined)
  assert.equal(run.floor.enemies.at(-1)?.id, 'armor')
  assert.equal(applyDebug(profile, { type: 'trap', id: 'spike' }), undefined)
  assert.equal(run.floor.traps.at(-1)?.shown, true)
  assert.ok(applyDebug(profile, { type: 'spawn', id: 'armor', point: run.player }))
  assert.ok(applyDebug(profile, { ...floor, depth: 11 }))
  const requiresClear = { ...corridor, requiresClear: true }
  assert.equal(canAccess(profile, 'dungeon', requiresClear), false)
  assert.equal(applyDebug(profile, { type: 'unlock', kind: 'dungeon', id: corridor.id }), undefined)
  assert.equal(applyDebug(profile, { type: 'unlock', kind: 'facility', id: '*' }), undefined)
  assert.equal(canAccess(profile, 'dungeon', requiresClear), true)
  assert.equal(canAccess(profile, 'facility', { id: 'forge', requiresClear: true }), true)
  assert.equal(newProfile().home.cleared, false)
  assert.equal(applyDebug(profile, { ...floor, depth: 8 }), undefined)
  assert.equal(run.depth, 8)
  assert.equal(run.floorTurn, 0)
  assert.equal(decode(profile, true), profile)
})

test('基礎値と状態異常を編集でき、無敵時は敵・罠・毒と星力切れによるHP減少を防ぐ', () => {
  const profile = debugProfile()
  start(profile, 17)
  const run = profile.run!
  const p = run.player
  assert.equal(applyDebug(profile, { type: 'mio', stats: { level: 12, hp: 1, maxHp: 64, stars: 0, maxStars: 110, attack: 70, defense: 0 } }), undefined)
  assert.deepEqual([stats(p).attack, stats(p).defense], [70, 0])
  assert.equal(applyDebug(profile, { type: 'status', id: 'poison', turns: 4 }), undefined)
  assert.equal(applyDebug(profile, { type: 'invincible', enabled: true }), undefined)
  const step = directions.map(direction => add(p, direction)).find(point => canStep(run.floor, p, point))!
  run.floor.traps = [{ ...step, shown: true, id: 'spike' }]
  run.floor.enemies = []
  run.rng = 1
  assert.equal(applyAction(profile, { type: 'move', to: step }), true)
  assert.equal(p.hp, 1)
  const near = directions.map(direction => add(p, direction)).find(point => canStep(run.floor, p, point))!
  run.floor.enemies = [spawnEnemy(run, near, 'armor')]
  assert.equal(applyAction(profile, { type: 'wait' }), true)
  assert.deepEqual([p.hp, p.statuses.poison], [1, 2])
  assert.equal(applyDebug(profile, { type: 'clear-status' }), undefined)
  assert.deepEqual(p.statuses, {})
  assert.equal(applyDebug(profile, { type: 'heal' }), undefined)
  assert.deepEqual([p.hp, p.stars], [64, 110])
  assert.equal(applyDebug(profile, { type: 'invincible', enabled: false }), undefined)
  p.hp = 1
  p.stars = 0
  assert.equal(applyAction(profile, { type: 'wait' }), true)
  assert.equal(profile.home.last?.outcome, 'death')
})
