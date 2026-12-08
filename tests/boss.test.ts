import assert from 'node:assert/strict'
import { test } from 'node:test'
import { astralSanctum, corridor } from '../src/content/content.ts'
import { inBossDanger } from '../src/core/boss.ts'
import type { BossEncounter, Run } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'
import { add, canStep, directions, occupied, route, walkable } from '../src/world/grid.ts'

function fight() {
  const profile = newProfile()
  assert.equal(start(profile, 17, astralSanctum), false)
  profile.home.clearedDungeons = [corridor.id]
  assert.equal(start(profile, 17, astralSanctum), true)
  return { profile, run: profile.run!, boss: profile.run!.floor.enemies[0] }
}

function step(run: Run, to: typeof run.floor.exit) {
  return directions.map(dir => add(to, dir)).filter(at => canStep(run.floor, to, at) && !occupied(run.floor, at))
}

test('固定マップの全通行マスから、光条1ターン・余波2ターン以内に予告範囲を回避できる', () => {
  const { run, boss } = fight()
  assert.equal(run.floor.enemies.length, 1)
  assert.ok(route(run.floor, run.floor.start, run.floor.exit, at => !occupied(run.floor, at)).length > 0)
  for (let y = 0; y < run.floor.height; y++) {
    for (let x = 0; x < run.floor.width; x++) {
      const at = { x, y }
      if (!walkable(run.floor, at) || occupied(run.floor, at)) continue
      const beam: NonNullable<BossEncounter['attack']> = { move: 'beam', center: at, due: 1 }
      assert.ok(step(run, at).some(p => !inBossDanger(p, beam)), `beam ${x},${y}`)
      const burst: NonNullable<BossEncounter['attack']> = { move: 'burst', center: at, due: 2 }
      assert.ok(step(run, at).some(p => step(run, p).some(end => !inBossDanger(end, burst))), `burst ${x},${y}`)
    }
  }
  assert.equal(boss.id, 'astral-warden')
})

test('予告と発動を保存でき、回避と被弾の両方を1回だけ処理する', () => {
  const { profile, run, boss } = fight()
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.floor.boss!.attack?.move, 'beam')
  const restored = decode(structuredClone(profile))
  const p = restored.run!.player
  const hp = p.hp
  assert.ok(applyAction(restored, { type: 'move', to: { x: p.x, y: p.y + 1 } }))
  assert.equal(p.hp, hp)
  assert.match(restored.run!.log.at(-1)!, /回避した/)
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.player.hp, hp - 14)
  boss.hp = 17
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.floor.boss!.attack?.move, 'burst')
  assert.equal(run.floor.boss!.attack!.due, run.floorTurn + 2)
})

test('最深部の門は撃破まで閉じ、星弾で討伐すると固有遺物と図鑑を一度だけ記録する', () => {
  const { profile, run, boss } = fight()
  const { player } = run
  Object.assign(player, run.floor.exit)
  assert.equal(applyAction(profile, { type: 'descend' }), false)
  Object.assign(player, run.floor.start)
  boss.hp = 10
  const bolt = player.inventory.find(v => v.id === 'bolt')!
  assert.ok(applyAction(profile, { type: 'shot', uid: bolt.uid, direction: { x: 0, y: -1 } }))
  assert.equal(run.floor.boss!.defeated, true)
  assert.equal(profile.home.codex!.enemies[boss.id], 1)
  Object.assign(player, { x: boss.x, y: boss.y })
  assert.ok(applyAction(profile, { type: 'pick' }))
  const restored = decode(structuredClone(profile))
  const resumed = restored.run!
  assert.equal(resumed.player.inventory.filter(v => v.id === 'orbit-shard').length, 1)
  Object.assign(resumed.player, resumed.floor.exit)
  assert.ok(applyAction(restored, { type: 'descend' }))
  assert.equal(restored.home.last?.shards, 5)
  assert.equal(restored.home.codex!.items['orbit-shard'].returned, true)
  assert.equal(applyAction(restored, { type: 'descend' }), false)
})

test('睡眠星符で予告を遅らせることができ、専用デバッグ挑戦は通常セーブから分離される', () => {
  const normal = newProfile()
  const debug = debugProfile(normal)
  const action = { type: 'boss-fight', id: 'astral-warden', seed: 17 } as const
  assert.ok(applyDebug(normal, action))
  assert.equal(applyDebug(debug, action), undefined)
  const run = debug.run!
  const enemy = run.floor.enemies[0]
  run.player.inventory.push(item(++run.serial, 'sleep'))
  const sleep = run.player.inventory.at(-1)!
  Object.assign(run.player, { x: enemy.x, y: enemy.y + 2 })
  assert.ok(applyAction(debug, { type: 'use', uid: sleep.uid }))
  assert.equal(enemy.statuses.sleep, 1)
  assert.equal(decode(structuredClone(debug), true).run?.floor.boss?.id, 'astral-warden')
  assert.equal(normal.run, undefined)
})
