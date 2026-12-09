import assert from 'node:assert/strict'
import { test } from 'node:test'
import { balance } from '../src/content/content.ts'
import { drownedSanctum } from '../src/content/sanctum.ts'
import { primordialSpire, voidAbyss } from '../src/content/endgame.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { generateFloor, item } from '../src/world/generate.ts'
import { route } from '../src/world/grid.ts'

test('持ち込み可・禁止の各99Fで階段と10階おきの帰還星門に到達できる', () => {
  for (const dungeon of [primordialSpire, voidAbyss]) {
    for (const seed of [3, 17, 71, 109]) {
      for (let depth = 1; depth <= 99; depth++) {
        const floor = generateFloor({ dungeon, depth, rng: seed, serial: 0 })
        assert.ok(route(floor, floor.start, floor.exit, () => true).length, `${dungeon.id} ${depth}F seed ${seed}`)
        assert.equal(!!floor.gate, depth % 10 === 0)
        if (floor.gate) {
          assert.ok(route(floor, floor.start, floor.gate, () => true).length)
          assert.ok(floor.returnLimit! >= balance.returnMin && floor.returnLimit! <= balance.returnMax)
        }
      }
    }
  }
})

test('持ち込み可と禁止のルール、90Fでの帰還枠、99Fの初回報酬を適用する', () => {
  const profile = newProfile()
  const sword = item(40, 'flint', 45)
  profile.home.carry.push(sword)
  profile.home.gear.attack = sword.uid
  profile.home.gold = 99
  profile.home.training = { hp: 3, attack: 3 }
  assert.equal(start(profile, 17, primordialSpire), false)
  assert.equal(start(profile, 17, voidAbyss), false)
  profile.home.clearedDungeons = [drownedSanctum.id]
  const carry = structuredClone(profile)
  assert.ok(start(carry, 17, primordialSpire, 90))
  const resumed = decode(structuredClone(carry))
  assert.equal(resumed.run!.player.level, 1)
  assert.ok(resumed.run!.player.maxHp > balance.baseHP)
  assert.equal(resumed.run!.player.gear.attack, sword.uid)
  const { floor, player } = resumed.run!
  Object.assign(player, floor.gate)
  assert.ok(applyAction(resumed, { type: 'gate', chosen: [sword.uid] }))
  assert.equal(resumed.home.last?.outcome, 'return')
  assert.equal(resumed.home.last?.shards, 0)
  assert.deepEqual(resumed.home.carry.map(value => value.uid), [sword.uid])
  assert.ok(start(resumed, 17, primordialSpire, 99))
  Object.assign(resumed.run!.player, resumed.run!.floor.exit)
  assert.equal(applyAction(resumed, { type: 'descend' }), false)
  const serpent = resumed.run!.floor.enemies[0]
  Object.assign(resumed.run!.player, { x: serpent.x, y: serpent.y + 1 })
  serpent.hp = 1
  resumed.run!.rng = 17
  assert.ok(applyAction(resumed, { type: 'attack', target: serpent.uid }))
  Object.assign(resumed.run!.player, resumed.run!.floor.exit)
  assert.ok(applyAction(resumed, { type: 'descend' }))
  assert.equal(resumed.home.last?.shards, 40)
  assert.ok(start(profile, 17, voidAbyss, 99))
  const p = profile.run!.player
  assert.equal(p.level, 1)
  assert.equal(p.maxHp, balance.baseHP)
  assert.equal(p.maxStars, balance.initialStars)
  assert.equal(stats(p).attack, balance.baseAttack)
  assert.deepEqual(p.inventory, [])
  assert.deepEqual(p.gear, {})
  assert.equal(p.gold, 0)
  Object.assign(p, profile.run!.floor.exit)
  assert.equal(applyAction(profile, { type: 'descend' }), false)
  const keeper = profile.run!.floor.enemies[0]
  Object.assign(p, { x: keeper.x, y: keeper.y + 1 })
  keeper.hp = 1
  profile.run!.rng = 17
  assert.ok(applyAction(profile, { type: 'attack', target: keeper.uid }))
  Object.assign(p, profile.run!.floor.exit)
  assert.ok(applyAction(profile, { type: 'descend' }))
  assert.equal(profile.home.last?.shards, 48)
  assert.ok(profile.home.carry.some(value => value.uid === sword.uid))
  assert.equal(profile.home.gold, 99)
})
