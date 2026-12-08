import assert from 'node:assert/strict'
import { test } from 'node:test'
import { achievements, chooseTitle, currentTitle, hasAchievement, journalRules, recordAchievements } from '../src/core/adventure.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'

test('踏破・途中帰還・死亡の回数、最短ターン、死因、探索時間が保存される', () => {
  const profile = newProfile()
  for (const turn of [82, 70]) {
    start(profile, 81)
    const run = profile.run!
    run.depth = run.dungeon.floors
    run.turn = turn
    run.elapsed = 4000
    Object.assign(run.player, run.floor.exit)
    assert.ok(applyAction(profile, { type: 'descend' }))
  }
  start(profile, 81)
  const home = profile.run!.player.inventory.find(value => value.id === 'home')!
  assert.ok(applyAction(profile, { type: 'use', uid: home.uid }))
  start(profile, 81)
  const run = profile.run!
  run.floor.enemies = []
  run.player.hp = 1
  run.player.stars = 0
  assert.ok(applyAction(profile, { type: 'wait' }))
  const saved = decode(structuredClone(profile)).home.journal!
  assert.deepEqual(saved.outcomes, { clear: 2, return: 1, death: 1 })
  assert.deepEqual(saved.dungeons['star-lantern'], { attempts: 4, bestTurns: 71, depth: 10, clears: 2, returns: 1 })
  assert.deepEqual(saved.history.map(entry => entry.cause), ['hunger', undefined, undefined, undefined])
  assert.equal(saved.milliseconds, 8000)
  assert.equal(saved.shards, 10)
})

test('実績と称号は100組以上あり、個々の発見や達成を通常・デバッグで別々に保存する', () => {
  assert.ok(achievements.length >= 100)
  assert.equal(new Set(achievements.map(entry => entry.id)).size, achievements.length)
  assert.equal(new Set(achievements.map(entry => entry.title)).size, achievements.length)
  const profile = newProfile()
  const debug = debugProfile(profile)
  const secret = achievements.find(entry => entry.id === 'resonance-stellar-angle')!
  assert.ok(secret.hidden)
  assert.ok(!hasAchievement(profile.home, secret))
  profile.home.resonances = ['stellar-angle']
  profile.home.bank = 100
  recordAchievements(profile.home)
  profile.home.bank = 0
  const restored = decode(structuredClone(profile))
  assert.ok(restored.home.journal?.earned?.includes(secret.id))
  assert.ok(restored.home.journal?.earned?.includes('bank-100'))
  assert.equal(applyDebug(debug, { type: 'achievement-unlock', id: 'boss-lunar-oracle' }), undefined)
  assert.ok(decode(structuredClone(debug), true).home.journal?.earned?.includes('boss-lunar-oracle'))
  assert.ok(!restored.home.journal?.earned?.includes('boss-lunar-oracle'))
})

test('隠し実績は条件成立まで未達で、称号を自由に設定・解除して保存できる', () => {
  const profile = newProfile()
  const hidden = achievements.find(entry => entry.hidden)!
  assert.ok(!hasAchievement(profile.home, hidden))
  assert.ok(!chooseTitle(profile.home, hidden.id))
  profile.home.exploration = { floors: [], secretRooms: 1 }
  recordAchievements(profile.home)
  assert.ok(profile.home.journal?.earned?.includes(hidden.id))
  assert.ok(chooseTitle(profile.home, hidden.id))
  assert.equal(currentTitle(decode(structuredClone(profile)).home), hidden.title)
  assert.ok(chooseTitle(profile.home, ''))
  assert.equal(currentTitle(profile.home), undefined)
})

test('冒険履歴は最新を残すデータ構造で、見本はデバッグ側だけで作成する', () => {
  const normal = newProfile()
  const before = structuredClone(normal)
  const debug = debugProfile(normal)
  assert.ok(applyDebug(normal, { type: 'achievement-sample' }))
  assert.equal(applyDebug(debug, { type: 'achievement-sample' }), undefined)
  assert.deepEqual(debug.home.journal?.history.map(entry => entry.outcome), ['return', 'death'])
  for (let i = 0; i < journalRules.history + 2; i++) {
    start(debug, 98)
    const run = debug.run!
    run.floor.enemies = []
    run.player.hp = 1
    run.player.stars = 0
    assert.ok(applyAction(debug, { type: 'wait' }))
  }
  assert.equal(decode(structuredClone(debug), true).home.journal?.history.length, journalRules.history)
  assert.deepEqual(normal, before)
})
