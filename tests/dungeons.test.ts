import assert from 'node:assert/strict'
import { test } from 'node:test'
import { balance, blueRuins, corridor, moonMaze } from '../src/content/content.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { canAccess, enterFloor, hasDungeonClear, newProfile, start, transfer } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { shortestPath } from '../src/world/grid.ts'
import { item } from '../src/world/generate.ts'

function complete(profile: ReturnType<typeof newProfile>) {
  const run = profile.run!
  run.depth = run.dungeon.floors
  enterFloor(run)
  Object.assign(run.player, run.floor.exit)
  assert.ok(applyAction(profile, { type: 'descend' }))
}

test('旧セーブの踏破を引き継いで順にダンジョンが解放され、初回報酬を個別に記録する', () => {
  const profile = newProfile()
  assert.ok(!start(profile, 87, blueRuins))
  profile.home.cleared = true
  assert.ok(canAccess(decode(structuredClone(profile)), 'dungeon', blueRuins))
  assert.ok(!canAccess(profile, 'dungeon', moonMaze))
  assert.ok(start(profile, 87, blueRuins))
  complete(profile)
  assert.ok(hasDungeonClear(profile.home, corridor.id) && hasDungeonClear(profile.home, blueRuins.id))
  assert.ok(canAccess(profile, 'dungeon', moonMaze))
  assert.equal(profile.home.last?.shards, 15)
  assert.ok(start(profile, 87, blueRuins))
  complete(profile)
  assert.equal(profile.home.last?.shards, 9)
  assert.ok(start(profile, 87, moonMaze))
  complete(profile)
  assert.equal(profile.home.last?.shards, 20)
  assert.deepEqual(decode(structuredClone(profile)).home.clearedDungeons, [blueRuins.id, moonMaze.id])
})

test('月影の迷宮は手ぶらで始まり、帰還しても港の装備・星貨を維持する', () => {
  const profile = newProfile()
  profile.home.clearedDungeons = [blueRuins.id]
  profile.home.gold = 47
  profile.home.carry.push(item(6, 'flint', 4))
  profile.home.gear.attack = 6
  const packed = structuredClone(profile.home)
  assert.ok(start(profile, 87, moonMaze))
  const run = profile.run!
  assert.deepEqual([run.player.level, run.player.hp, run.player.gold, run.player.inventory, run.player.gear],
    [1, balance.baseHP, 0, [], {}])
  const { journal, ...supplies } = profile.home
  assert.deepEqual(supplies, packed)
  assert.equal(journal?.dungeons[moonMaze.id].attempts, 1)
  assert.ok(run.floor.ground.some(pile => pile.item?.id === 'flint' && pile.item.unidentified))
  const reward = item(++run.serial, 'wing')
  const escape = item(++run.serial, 'home')
  run.player.inventory.push(reward, escape)
  assert.ok(applyAction(profile, { type: 'use', uid: escape.uid }))
  assert.deepEqual(profile.home.gear, packed.gear)
  assert.equal(profile.home.gold, 47)
  assert.deepEqual(profile.home.carry, [...packed.carry, reward])
})

test('満杯の手荷物へ持ち帰った品は倉庫に届き、両方が満杯でも品を残す', () => {
  const profile = newProfile()
  profile.home.clearedDungeons = [blueRuins.id]
  profile.home.carry = Array.from({ length: balance.bagCapacity }, (_, i) => item(i + 1, 'salve'))
  assert.ok(start(profile, 87, moonMaze))
  const first = item(++profile.run!.serial, 'salve')
  profile.run!.player.inventory.push(first)
  complete(profile)
  assert.deepEqual(profile.home.warehouse, [first])
  profile.home.warehouse = Array.from({ length: balance.warehouseCapacity }, (_, i) => item(i + 50, 'salve'))
  assert.ok(start(profile, 87, moonMaze))
  const second = item(++profile.run!.serial, 'fruit')
  profile.run!.player.inventory.push(second)
  complete(profile)
  assert.equal(profile.home.carry.length, balance.bagCapacity + 1)
  assert.ok(!start(profile, 87, moonMaze))
  profile.home.warehouse.pop()
  assert.ok(transfer(profile.home, second.uid, true))
  assert.ok(start(profile, 87, moonMaze))
})

test('両方の30階・8つの固定seedで階段と帰還ポイントへの経路がある', () => {
  for (const dungeon of [blueRuins, moonMaze]) {
    for (const seed of [2, 3, 4, 5, 29, 30, 31, 32]) {
      const profile = debugProfile(newProfile())
      assert.ok(!applyDebug(profile, { type: 'floor', id: dungeon.id, depth: 1, seed }))
      const run = profile.run!
      for (let depth = 1; depth <= dungeon.floors; depth++) {
        run.depth = depth
        enterFloor(run)
        const { floor } = run
        assert.ok(shortestPath(floor, floor.start, floor.exit).length > 0, `${dungeon.id} ${seed} ${depth}F`)
        assert.equal(!!floor.gate, depth === 10 || depth === 20)
        if (floor.gate) assert.ok(shortestPath(floor, floor.start, floor.gate).length > 0)
      }
    }
  }
})

test('デバッグの解放と持ち込み方式を変える階層移動は通常セーブを変えない', () => {
  const normal = newProfile()
  normal.home.gold = 13
  const original = structuredClone(normal)
  const profile = debugProfile(normal)
  assert.ok(!applyDebug(profile, { type: 'unlock', kind: 'dungeon', id: moonMaze.id }))
  assert.ok(canAccess(profile, 'dungeon', moonMaze))
  assert.ok(!applyDebug(profile, { type: 'floor', id: corridor.id, depth: 1, seed: 84 }))
  assert.ok(!applyDebug(profile, { type: 'floor', id: moonMaze.id, depth: 1, seed: 84 }))
  assert.equal(profile.run!.player.inventory.length, 0)
  assert.equal(profile.run!.player.gold, 0)
  assert.equal(profile.home.gold, 13)
  assert.deepEqual(normal, original)
})
