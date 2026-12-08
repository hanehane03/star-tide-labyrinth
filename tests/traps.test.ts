import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trapList } from '../src/content/content.ts'
import type { CombatEvent } from '../src/core/combat.ts'
import type { TrapEvent } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { index, same } from '../src/world/grid.ts'

function fixture(id: string, seed = 17, debug = false) {
  const profile = debug ? debugProfile() : newProfile()
  assert.ok(start(profile, seed))
  const run = profile.run!
  const { floor, player } = run
  Object.assign(player, { x: 10, y: 10 })
  floor.tiles.fill(1)
  floor.known.fill(0)
  floor.visible.fill(0)
  floor.chests = []
  floor.enemies = []
  floor.rooms = [{ x: 8, y: 8, w: 5, h: 5 }, { x: 17, y: 9, w: 3, h: 3 }]
  const to = { x: 11, y: 10 }
  floor.traps = [{ ...to, id, shown: false }]
  run.rng = seed
  const combat: CombatEvent[] = []
  const events: TrapEvent[] = []
  const step = () => applyAction(profile, { type: 'move', to }, combat, events)
  return { profile, run, player, to, combat, events, step }
}

test('既存の5種類は個別の発動率で処理し、発動結果・踏んだマス・ダメージを通知する', () => {
  for (const def of trapList.filter(value => !('atlas' in value))) {
    const { run, player, to, combat, events, step } = fixture(def.id)
    assert.equal(def.chance, 66)
    assert.ok(step())
    assert.equal(run.turn, 1)
    assert.equal(run.floor.traps[0].shown, true)
    assert.equal(run.floor.known[index(run.floor, to)], 1)
    assert.equal(events.length, 1)
    assert.equal(events[0].outcome, 'activated')
    assert.match(events[0].text, new RegExp(`ミオが${def.name}を踏んだ。発動`))
    assert.deepEqual(events[0].at, to)
    assert.equal(run.trapHistory?.[0], run.trapFeedback)
    switch (def.effect) {
      case 'damage':
        assert.equal(player.hp, player.maxHp - 7)
        assert.equal(combat[0]?.damage, 7)
        assert.equal(combat[0]?.trap, true)
        break
      case 'sleep': assert.equal(player.statuses.sleep, 4); break
      case 'poison': assert.equal(player.statuses.poison, 5); break
      case 'warp': assert.ok(!same(player, to)); break
      case 'drain': assert.equal(player.stars, player.maxStars - 16); break
    }
  }
})

test('追加の4種の罠は装備・混乱・出現・落とし物を更新し、履歴を保存する', () => {
  for (const id of ['rust-bed', 'mist-rune', 'calling-bell', 'spill-rune']) {
    const { profile, run, player, to, events, step } = fixture(id)
    run.floor.ground = []
    run.floor.rooms.push({ x: 7, y: 7, w: 3, h: 3 })
    const relic = item(++run.serial, 'flint', 3)
    player.inventory.push(relic)
    player.gear.attack = relic.uid
    player.inventory.push({ ...item(++run.serial, 'mirror'), locked: true })
    assert.ok(step())
    assert.equal(events[0].outcome, 'activated')
    if (id === 'rust-bed') assert.equal(relic.upgrade, 2)
    if (id === 'mist-rune') assert.equal(player.statuses.confuse, 3)
    if (id === 'calling-bell') assert.equal(run.floor.enemies.length, 1)
    if (id === 'spill-rune') {
      assert.equal(run.floor.ground.length, 1)
      assert.ok(!player.inventory.some(value => value.uid === run.floor.ground[0].item?.uid))
      assert.ok(player.inventory.includes(relic))
      assert.ok(player.inventory.some(value => value.locked))
      assert.ok(!same(run.floor.ground[0], to))
    }
    assert.equal(decode(structuredClone(profile)).run?.trapHistory?.at(-1)?.id, id)
  }
})

test('不発、睡眠耐性、毒耐性、罠よけでも発見し、結果の理由を履歴とセーブに残す', () => {
  for (const config of [
    { id: 'spike', seed: 13579, reason: /不発/, outcome: 'missed' },
    { id: 'lull', seed: 17, relic: 'lens', reason: /睡眠耐性/, outcome: 'blocked' },
    { id: 'venom', seed: 17, relic: 'orb', reason: /毒耐性/, outcome: 'blocked' },
    { id: 'spike', seed: 8192, relic: 'key', reason: /罠よけ/, outcome: 'blocked' },
  ]) {
    const { profile, player, run, step } = fixture(config.id, config.seed)
    if (config.relic) {
      const relic = item(++run.serial, config.relic)
      player.inventory.push(relic)
      player.gear.ability = relic.uid
    }
    assert.ok(step())
    assert.equal(player.hp, player.maxHp)
    assert.deepEqual(player.statuses, {})
    const saved = decode(structuredClone(profile)).run!
    assert.ok(saved.floor.traps[0].shown)
    assert.equal(saved.trapFeedback?.outcome, config.outcome)
    assert.match(saved.trapHistory![0].text, config.reason)
  }
})

test('睡眠の自動ターン相当の足踏みと保存再開をまたいで通知を保持する', () => {
  const { profile, run, step } = fixture('lull')
  assert.ok(step())
  const saved = decode(structuredClone(profile))
  for (let remaining = 3; remaining >= 0; remaining--) {
    assert.ok(applyAction(saved, { type: 'wait' }))
    assert.equal(saved.run!.player.statuses.sleep ?? 0, remaining)
    assert.deepEqual(saved.run!.trapFeedback, run.trapFeedback)
  }
  assert.ok(applyAction(saved, { type: 'wait' }))
  assert.equal(saved.run!.trapFeedback, undefined)
  assert.deepEqual(saved.run!.trapHistory, run.trapHistory)
})

test('敵に吹き飛ばされて踏んだ罠の座標と理由を記録する', () => {
  const { profile, run, player, to } = fixture('spike', 8)
  run.floor.enemies = [spawnEnemy(run, { x: player.x - 1, y: player.y }, 'armor')]
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.ok(same(player, to))
  assert.match(run.trapFeedback!.text, /^吹き飛ばされてミオが古びた針床を踏んだ。/)
})

test('罠ごとのデバッグ発動率と未発見配置を保存でき、通常セーブへ持ち込めない', () => {
  const { profile, run, to, step } = fixture('lull', 17, true)
  run.floor.traps = []
  assert.equal(applyDebug(profile, { type: 'trap', id: 'lull', point: to, chance: 0, hidden: true }), undefined)
  assert.equal(run.floor.traps[0].shown, false)
  assert.ok(step())
  assert.equal(run.trapFeedback?.outcome, 'missed')
  assert.ok(decode(structuredClone(profile), true).run?.floor.traps[0].shown)
  const normal = { ...structuredClone(profile), debug: undefined }
  delete normal.debug
  assert.throws(() => decode(normal))
})
