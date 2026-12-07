import assert from 'node:assert/strict'
import { test } from 'node:test'
import { balance, blueRuins, moonMaze } from '../src/content/content.ts'
import { train, trainingOffer, trainingRules, trainingStats } from '../src/core/training.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'

test('星片の不足、上限、段階的な費用と性能を確定前後で一致させる', () => {
  const profile = newProfile()
  assert.ok(!train(profile, 'hp'))
  assert.equal(profile.home.training, undefined)
  for (const stat of trainingStats) {
    profile.home.shards = 100
    const rule = trainingRules[stat]
    for (let rank = 0; rank < rule.cap; rank++) {
      const { before, after, cost } = trainingOffer(profile.home, stat)
      assert.equal(after - before, rule.step)
      assert.equal(cost, rule.initialCost + rank * rule.costStep)
      const wallet = profile.home.shards
      assert.ok(train(profile, stat))
      assert.equal(profile.home.shards, wallet - cost)
      assert.equal(trainingOffer(profile.home, stat).before, after)
    }
    const wallet = profile.home.shards
    assert.ok(trainingOffer(profile.home, stat).capped)
    assert.ok(!train(profile, stat))
    assert.equal(profile.home.shards, wallet)
  }
  assert.deepEqual(decode(structuredClone(profile)).home.training, { hp: 5, attack: 4, defense: 4, stars: 5 })
})

test('永続強化は持ち込み可能な探索だけで利き、死亡・旧セーブ・保存再開を扱える', () => {
  const profile = decode(newProfile())
  profile.home.shards = 100
  profile.home.clearedDungeons = [blueRuins.id]
  for (const stat of trainingStats) assert.ok(train(profile, stat))
  assert.ok(start(profile, 82))
  const player = profile.run!.player
  assert.equal(player.maxHp, balance.baseHP + 2)
  assert.equal(player.maxStars, balance.initialStars + 5)
  assert.equal(stats(player).attack, balance.baseAttack + 1)
  assert.equal(stats(player).defense, balance.baseDefense + 1)
  assert.ok(!train(profile, 'hp'))
  assert.deepEqual(decode(structuredClone(profile)).run?.player.training, profile.home.training)
  profile.run!.floor.enemies = []
  player.hp = 1
  player.stars = 0
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(profile.home.last?.outcome, 'death')
  const saved = decode(structuredClone(profile))
  assert.ok(start(saved, 83, moonMaze))
  const restricted = saved.run!.player
  assert.equal(restricted.maxHp, balance.baseHP)
  assert.equal(restricted.maxStars, balance.initialStars)
  assert.equal(stats(restricted).attack, balance.baseAttack)
  assert.equal(stats(restricted).defense, balance.baseDefense)
  assert.equal(restricted.training, undefined)
  assert.deepEqual(saved.home.training, profile.home.training)
})

test('デバッグで段階を設定・解除し、通常セーブの星片と強化を変更しない', () => {
  const normal = newProfile()
  const debug = debugProfile(normal)
  assert.ok(applyDebug(normal, { type: 'training-kit' }))
  assert.equal(applyDebug(debug, { type: 'training-kit' }), undefined)
  assert.equal(debug.home.shards, 100)
  assert.ok(applyDebug(debug, { type: 'training-rank', stat: 'attack', rank: 5 }))
  assert.equal(applyDebug(debug, { type: 'training-rank', stat: 'attack', rank: 4 }), undefined)
  assert.equal(trainingOffer(debug.home, 'attack').capped, true)
  assert.equal(applyDebug(debug, { type: 'training-rank', stat: 'attack', rank: 0 }), undefined)
  assert.equal(debug.home.training, undefined)
  assert.equal(normal.home.training, undefined)
  assert.equal(normal.home.shards, 0)
})
