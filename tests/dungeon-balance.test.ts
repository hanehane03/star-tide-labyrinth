import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blueRuins, corridor, enemies, items, moonMaze, traps } from '../src/content/content.ts'
import { enemyDropChance, enemyExperience, experienceRequired, lootWeight, resolveFloorBalance,
  trapActivationChance, type DungeonBalance } from '../src/content/dungeon-balance.ts'
import { generateFloor } from '../src/world/generate.ts'
import { inRoom, same } from '../src/world/grid.ts'

test('ダンジョン・階層の順に設定を上書きし、範囲内では後の設定と明示した0を適用する', () => {
  const profiles: Record<string, DungeonBalance> = {
    [corridor.id]: {
      all: { loot: { bonusDraws: 4, kindWeights: { relic: 2 }, rarityWeights: { 2: 3 } }, shards: { clear: 5 } },
      floors: [
        { from: 3, through: 5, values: { loot: { kindWeights: { supply: 4 }, itemWeights: { mirror: 7 } },
          enemies: { xpById: { crab: 11 } }, drops: { normalByEnemy: { crab: 0 } }, traps: { activationById: { lull: 0 } },
          special: { chance: 30, weights: { treasure: 0 } }, progression: { xpGrowth: 3 }, shards: { first: 0 } } },
        { from: 5, through: 5, values: { loot: { bonusDraws: 0 }, recovery: { hpEvery: 0 }, hunger: { every: 0 } } },
      ],
    },
  }
  const at = (depth: number) => resolveFloorBalance({ ...corridor, reward: { clear: 1, first: 2 } }, depth, profiles)
  const fourth = at(4)
  assert.equal(lootWeight(items.mirror, fourth.loot), 7 * 2 * 3)
  assert.equal(lootWeight(items.salve, fourth.loot), 16 * 4)
  assert.equal(lootWeight(items.satchel, fourth.loot), 4)
  assert.equal(enemyExperience(enemies.crab, fourth), 11)
  assert.equal(enemyExperience(enemies.slime, fourth), 5)
  assert.equal(enemyDropChance(enemies.crab, fourth, false), 0)
  assert.equal(enemyDropChance(enemies.crab, fourth, true), 52)
  assert.equal(trapActivationChance(traps.lull, fourth), 0)
  assert.equal(trapActivationChance(traps.spike, fourth), 66)
  assert.equal(fourth.special.chance, 30)
  assert.equal(fourth.special.weights.treasure, 0)
  assert.equal(experienceRequired(3, fourth.progression), 15)
  assert.deepEqual(fourth.shards, { clear: 5, first: 0 })
  assert.equal(at(3).loot.bonusDraws, 4)
  assert.equal(at(5).loot.bonusDraws, 0)
  assert.equal(at(5).recovery.hpEvery, 0)
  assert.equal(at(5).hunger.every, 0)
  assert.equal(at(6).loot.bonusDraws, 4)
  assert.deepEqual(at(6).shards, { clear: 5, first: 2 })
  assert.equal(resolveFloorBalance(blueRuins, 4, profiles).loot.bonusDraws, 0)
})

test('床落ちを減らし、入口補給・初期敵・罠・星貨の従来数を保持する', () => {
  for (const [dungeon, firstLoot, secondLoot, firstEnemies] of [
    [corridor, 8, 7, 5], [blueRuins, 8, 7, 7], [moonMaze, 12, 9, 5],
  ] as const) {
    for (const [depth, lootCount, enemyCount] of [[1, firstLoot, firstEnemies], [2, secondLoot, firstEnemies + 1]]) {
      const floor = generateFloor({ dungeon, depth, rng: 17, serial: 0 })
      const loot = floor.ground.filter(pile => pile.item)
      assert.equal(loot.length, lootCount, `${dungeon.id} ${depth}F`)
      assert.equal(floor.enemies.length, enemyCount)
      assert.equal(floor.traps.length, 3)
      assert.equal(floor.ground.filter(pile => pile.gold).length, 3)
      assert.ok(floor.ground.every(pile => !floor.enemies.some(enemy => same(enemy, pile)) &&
        !floor.traps.some(trap => same(trap, pile)) && !floor.chests.some(chest => same(chest, pile))))
      assert.equal(new Set(floor.ground.map(pile => `${pile.x},${pile.y}`)).size, floor.ground.length)
      assert.ok(loot.every(({ item }) => items[item!.id].min <= depth && item!.id !== 'aurora'))
    }
  }
})

test('小部屋への密集を防ぎ、売り場がある階でも回復か星力の補給を保証する', () => {
  let shops = 0
  for (const dungeon of [corridor, blueRuins, moonMaze]) {
    for (const depth of [1, 4, dungeon.floors]) {
      for (let seed = 1; seed <= 48; seed++) {
        const generate = () => generateFloor({ dungeon, depth, rng: seed, serial: 0 })
        const floor = generate()
        if (seed === 1) assert.deepEqual(generate(), floor)
        if (floor.shop) shops++
        const loot = floor.ground.filter(pile => pile.item && !(floor.shop && inRoom(floor.shop.room, pile)))
        assert.ok(loot.some(({ item }) => {
          const def = items[item!.id]
          return def.kind === 'supply' && ['heal', 'dawn-heal', 'food', 'feast'].includes(def.effect.type)
        }))
        for (const room of floor.rooms.filter(room => !inRoom(room, floor.start))) {
          assert.ok(loot.filter(at => inRoom(room, at)).length <= (room.w * room.h <= 16 ? 2 : 3))
        }
      }
    }
  }
  assert.ok(shops > 0)
  const generation = Array.from({ length: 40 }, (_, rng) => ({ dungeon: blueRuins, depth: 4, rng, serial: 0 }))
    .find(state => !generateFloor({ ...state }).special)!
  const treasure = generateFloor({ ...generation }, { special: 'treasure' })
  const normal = generateFloor({ ...generation })
  assert.equal(treasure.chests.length, normal.chests.length + 2)
})

test('正式版候補では深層の補給枠を増やしても総抽選数を増やさず、幻の固有ドロップを制限する', () => {
  const before = resolveFloorBalance({ id: 'primordial-spire' }, 49)
  const deep = resolveFloorBalance({ id: 'primordial-spire' }, 50)
  assert.equal(deep.loot.draws, before.loot.draws)
  assert.equal(deep.loot.guaranteedRelics, before.loot.guaranteedRelics)
  assert.equal(deep.loot.supportDraws, before.loot.supportDraws + 1)
  const late = resolveFloorBalance({ id: 'primordial-spire' }, 69)
  assert.equal(late.drops.normalByEnemy['winding-key'], 8)
  assert.equal(late.drops.scavengingByEnemy['winding-key'], 16)
  const infinite = resolveFloorBalance({ id: 'endless-corridor' }, 5000)
  assert.equal(infinite.drops.normalByEnemy['prism-imp'], 6)
  assert.deepEqual(infinite.shards, { clear: 0, first: 0 })
})
