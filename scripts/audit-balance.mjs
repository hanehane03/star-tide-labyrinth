import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { tracks } from '../src/audio/music.ts'
import { dungeons, enemies, forgeRecipes, forgeRules, items, traps } from '../src/content/content.ts'
import { bosses } from '../src/content/bosses.ts'
import { resonances } from '../src/content/resonances.ts'
import { specialFloors } from '../src/content/special-floors.ts'
import { resolveFloorBalance, enemyDropChance, trapActivationChance, experienceRequired } from '../src/content/dungeon-balance.ts'
import { endlessCorridor } from '../src/content/endgame.ts'
import { achievements, recordAchievements } from '../src/core/adventure.ts'
import { previewForge } from '../src/core/forge.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { startingIdentification } from '../src/core/relic-state.ts'
import { salePrice } from '../src/core/shop.ts'
import { applyAction } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { generateFloor, item } from '../src/world/generate.ts'
import { route, walkable } from '../src/world/grid.ts'

const asRange = values => values.reduce((range, value) => [Math.min(range[0], value), Math.max(range[1], value)], [Infinity, -Infinity])
const ratio = (amount, total) => Math.round(1000 * amount / total) / 10
const healing = new Set(['heal', 'dawn-heal'])
const energy = new Set(['food', 'feast'])
const seeds = [3, 17, 19, 23, 29, 71, 109, 197]
const floorsByDungeon = dungeons.map(dungeon => {
  const samples = dungeon.endless ? [...Array.from({ length: 120 }, (_, i) => i + 1), 250, 500, 1000, 5000]
    : Array.from({ length: dungeon.floors }, (_, i) => i + 1)
  const counts = { floors: 0, items: 0, relics: 0, rare: 0, food: 0, hp: 0, deepHp: 0, deepFloors: 0, enemies: 0, traps: 0,
    gold: 0, special: 0, shops: 0, regularFloors: 0, regularItems: 0, specialItems: 0, mostItems: 0, maxEnemyAttack: 0,
    forging: 0, rarities: Array(6).fill(0), breeds: new Set() }
  for (const depth of samples) {
    const tuning = resolveFloorBalance(dungeon, depth)
    for (const rate of [tuning.drops.normal, tuning.drops.scavenging, tuning.gold.enemyChance, tuning.special.chance]) {
      assert.ok(rate >= 0 && rate <= 100)
    }
    for (const seed of seeds) {
      const floor = generateFloor({ dungeon, depth, rng: seed, serial: 0, identification: startingIdentification(dungeon, seed) })
      const key = `${dungeon.id} F${depth} seed ${seed}`
      assert.ok(route(floor, floor.start, floor.exit, () => true).length, key)
      if (floor.gate) assert.ok(route(floor, floor.start, floor.gate, () => true).length, key)
      assert.ok(floor.ground.every(at => walkable(floor, at)), key)
      assert.equal(new Set(floor.ground.map(at => `${at.x},${at.y}`)).size, floor.ground.length, key)
      const stock = new Set(floor.shop?.stock.map(value => value.uid))
      const loot = floor.ground.flatMap(entry => entry.item && !stock.has(entry.item.uid) ? [items[entry.item.id]] : [])
      const recovery = loot.filter(def => def.kind === 'supply').flatMap(({ effect }) =>
        (effect.type === 'mix' ? effect.effects : [effect]).map(part => part.type))
      counts.floors++
      counts.items += loot.length
      for (const def of loot) if (def.kind === 'relic') counts.rarities[def.rarity]++
      if (loot.some(def => def.id === forgeRules.crucible)) counts.forging++
      counts.relics += loot.filter(def => def.kind === 'relic').length
      counts.rare += loot.filter(def => def.kind === 'relic' && def.rarity >= 3).length
      const hasHp = Number(recovery.some(kind => healing.has(kind)))
      counts.hp += hasHp
      if (depth >= 40) {
        counts.deepHp += hasHp
        counts.deepFloors++
      }
      counts.food += Number(recovery.some(kind => energy.has(kind)))
      counts.enemies += floor.enemies.length
      for (const enemy of floor.enemies) counts.breeds.add(enemy.id)
      counts.maxEnemyAttack = Math.max(counts.maxEnemyAttack, ...floor.enemies.map(enemy => enemies[enemy.id].attack))
      counts.traps += floor.traps.length
      counts.gold += floor.ground.reduce((sum, entry) => sum + (entry.gold ?? 0), 0)
      counts.special += Number(!!floor.special)
      if (floor.special) counts.specialItems += loot.length
      else if (!floor.boss) {
        counts.regularFloors++
        counts.regularItems += loot.length
      }
      counts.mostItems = Math.max(counts.mostItems, loot.length)
      counts.shops += Number(!!floor.shop)
      if (!floor.boss && tuning.loot.supportDraws > 0) assert.ok(recovery.some(kind => healing.has(kind) || energy.has(kind)), key)
    }
  }
  return { dungeon: dungeon.name, floors: counts.floors, items: counts.items / counts.floors,
    regularItems: counts.regularFloors ? counts.regularItems / counts.regularFloors : undefined,
    specialItems: counts.special ? counts.specialItems / counts.special : undefined, mostItems: counts.mostItems,
    enemies: counts.enemies / counts.floors, traps: counts.traps / counts.floors, gold: counts.gold / counts.floors,
    maxEnemyAttack: counts.maxEnemyAttack,
    enemiesSeen: counts.breeds.size, forgeSupply: ratio(counts.forging, counts.floors),
    rarities: counts.rarities.map(count => counts.relics ? ratio(count, counts.relics) : 0),
    rareAmongRelics: counts.relics ? ratio(counts.rare, counts.relics) : 0,
    recoveryHp: ratio(counts.hp, counts.floors), recoveryStars: ratio(counts.food, counts.floors),
    deepRecoveryHp: counts.deepFloors ? ratio(counts.deepHp, counts.deepFloors) : undefined,
    special: ratio(counts.special, counts.floors), shop: ratio(counts.shops, counts.floors) }
})

const maxProfiles = dungeons.flatMap(dungeon => [resolveFloorBalance(dungeon, 1), resolveFloorBalance(dungeon, dungeon.endless ? 1000 : dungeon.floors)])
const drops = {
  normal: asRange(maxProfiles.flatMap(tuning => Object.values(enemies).map(def => enemyDropChance(def, tuning, false)))),
  equipped: asRange(maxProfiles.flatMap(tuning => Object.values(enemies).map(def => enemyDropChance(def, tuning, true)))),
}
const trapActivation = asRange(maxProfiles.flatMap(tuning => Object.values(traps).map(def => trapActivationChance(def, tuning))))
const targetDrops = ['caged-current', 'winding-key', 'echo-cinder', 'prism-imp', 'lantern-toad'].map(id => {
  const def = enemies[id]
  const dungeon = dungeons.find(value => value.id === def.onlyIn)
  assert.ok(dungeon)
  const tuning = resolveFloorBalance(dungeon, def.min)
  return { enemy: id, dungeon: dungeon.id, start: def.min, relic: def.drop,
    ordinary: enemyDropChance(def, tuning, false), scavenging: enemyDropChance(def, tuning, true) }
})
const spending = newProfile()
const forgeCosts = [0, 25, 50, 75, 98].map((strength, i) => {
  const value = item(50 + i, 'flint', strength)
  spending.home.carry.push(value)
  const preview = previewForge(spending, { type: 'enhance', base: value.uid })
  assert.ok(!('error' in preview))
  return { strength, shards: preview.shards, sale: salePrice(value) }
})
assert.ok(forgeCosts.every((row, i) => i === 0 || row.shards > forgeCosts[i - 1].shards))
assert.ok(achievements.length >= 100)
assert.equal(new Set(achievements.map(entry => entry.id)).size, achievements.length)
for (const enemy of Object.values(enemies)) assert.ok(Object.hasOwn(items, enemy.drop), enemy.id)
for (const recipe of forgeRecipes) assert.ok([...recipe.pair, recipe.result].every(id => items[id]?.kind === 'relic'))
for (const resonance of resonances) assert.ok(resonance.relics.every(id => items[id]?.kind === 'relic'))

let profile = debugProfile(newProfile())
profile.debug.invincible = true
assert.ok(start(profile, 17, endlessCorridor, 101))
global.gc?.()
const heapBefore = process.memoryUsage().heapUsed
const latencies = []
let maxSaveBytes = 0
let saves = 0
const started = performance.now()
for (let floor = 0; floor < 100; floor++) {
  for (let i = 0; i < 25; i++) {
    const time = performance.now()
    recordAchievements(profile.home)
    assert.ok(applyAction(profile, { type: 'wait' }))
    recordAchievements(profile.home)
    const serialized = JSON.stringify(profile)
    maxSaveBytes = Math.max(maxSaveBytes, Buffer.byteLength(serialized))
    profile = decode(JSON.parse(serialized), true)
    latencies.push(performance.now() - time)
    saves++
  }
  Object.assign(profile.run.player, profile.run.floor.exit)
  assert.ok(applyAction(profile, { type: 'descend' }))
}
const duration = performance.now() - started
global.gc?.()
const heapAfter = process.memoryUsage().heapUsed
latencies.sort((a, b) => a - b)
assert.equal(profile.run.depth, 201)
assert.equal(profile.home.journal.dungeons[endlessCorridor.id].depth, 201)
assert.equal(profile.home.shards, 0)
assert.ok(profile.run.log.length <= 12)
const progression = resolveFloorBalance(dungeons[0], 1).progression
console.log(JSON.stringify({
  counts: { dungeons: dungeons.length, relics: Object.values(items).filter(def => def.kind === 'relic').length,
    enemies: Object.keys(enemies).length - Object.keys(bosses).length,
    supplies: Object.values(items).filter(def => def.kind === 'supply').length,
    bags: Object.values(items).filter(def => def.kind === 'bag').length, traps: Object.keys(traps).length, resonances: resonances.length,
    recipes: forgeRecipes.length, specialFloors: Object.keys(specialFloors).length, bosses: Object.keys(bosses).length,
    achievements: achievements.length, bgm: Object.keys(tracks).length },
  seeds, generated: floorsByDungeon.reduce((total, row) => total + row.floors, 0), floorsByDungeon, drops, trapActivation, targetDrops,
  forge: { normal: forgeRules.normalCost, special: forgeRules.specialCost, enhancements: forgeCosts },
  xp: [1, 10, 50].map(level => [level, experienceRequired(level, progression)]),
  endurance: { start: 101, end: 201, turns: profile.run.turn, saves, duration,
    p95Ms: latencies[Math.floor(latencies.length * 0.95)], maxSaveBytes, heapBefore, heapAfter, explicitGC: !!global.gc },
}, null, 2))
