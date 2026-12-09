import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blueRuins, corridor, forgeRecipes, forgeRules, items, legacyForgeRecipes, moonMaze } from '../src/content/content.ts'
import { drownedSanctum } from '../src/content/sanctum.ts'
import { applyForge } from '../src/core/forge.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { isUnknown } from '../src/core/relic-state.ts'
import { applyAction } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { shallowWater } from '../src/world/flood.ts'

test('特殊フロア4種の特徴が生成・識別・セーブに反映される', () => {
  for (const [special, dungeon, supply] of [
    ['veil', blueRuins, 'appraisal'], ['erosion', moonMaze, 'purification'],
    ['tidepool', drownedSanctum, 'flare-salt'], ['mimics', blueRuins, undefined],
  ] as const) {
    const profile = newProfile()
    profile.home.clearedDungeons = [corridor.id, blueRuins.id, moonMaze.id]
    assert.ok(start(profile, 17, dungeon, 8, { special }))
    const { floor } = profile.run!
    assert.equal(floor.special?.id, special)
    const relics = floor.ground.flatMap(pile => pile.item && items[pile.item.id].kind === 'relic' ? [pile.item] : [])
    if (supply) assert.ok(floor.ground.some(pile => pile.item?.id === supply))
    if (special === 'veil') assert.ok(relics.every(value => isUnknown(profile.run, value)))
    if (special === 'erosion') assert.ok(relics.some(value => value.eroded))
    if (special === 'tidepool') assert.ok(floor.tiles.includes(shallowWater))
    if (special === 'mimics') assert.ok(floor.enemies.filter(enemy => enemy.id === 'mimic' && !enemy.awake).length >= 3)
    assert.equal(decode(structuredClone(profile)).run?.floor.special?.id, special)
  }
})

test('特殊合成は全種デバッグで準備でき、既存の星片と継承ルールを使う', () => {
  const normal = newProfile()
  assert.equal(forgeRecipes.length, 20)
  assert.equal(new Set(forgeRecipes.map(recipe => [...recipe.pair].sort().join('+'))).size, 20)
  assert.equal(new Set(forgeRecipes.map(recipe => recipe.result)).size, 20)
  for (const recipe of forgeRecipes) {
    const profile = debugProfile(normal)
    assert.equal(applyDebug(profile, { type: 'forge-kit', id: recipe.result }), undefined)
    const [base, material] = recipe.pair.map(id => profile.home.carry.find(value => value.id === id)!)
    assert.ok(applyForge(profile, { type: 'fuse', base: base.uid, material: material.uid, inherit: [] }))
    assert.equal(profile.home.carry.find(v => v.uid === base.uid)!.id, recipe.result)
    assert.deepEqual(decode(structuredClone(profile), true).home.codex?.fusions, [recipe.result])
    const old = structuredClone(profile)
    delete old.home.codex!.fusions
    const legacy = legacyForgeRecipes.some(entry => entry.result === recipe.result)
    assert.equal(decode(old, true).home.codex?.fusions?.includes(recipe.result) ?? false, legacy)
    assert.equal(profile.home.shards, 0)
    assert.ok(!profile.home.carry.some(value => value.uid === material.uid))
    assert.ok(normal.home.shards < forgeRules.specialCost)
  }
})

test('星環の照準と錨星の糸は同時発動し、遠距離の星弾に威力と鈍足を加える', () => {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  run.floor.tiles.fill(1)
  run.floor.enemies = [spawnEnemy(run, { x: 5, y: 9 }, 'armor')]
  run.floor.traps = []
  run.floor.chests = []
  Object.assign(run.player, { x: 5, y: 5 })
  for (const [slot, id] of [['ability', 'goggles'], ['attack', 'orbit-shard'], ['defense', 'forge-spindle']] as const) {
    const value = item(++run.serial, id)
    run.player.inventory.push(value)
    run.player.gear[slot] = value.uid
  }
  run.turn = 2
  const bolt = run.player.inventory.find(value => value.id === 'bolt')!
  assert.ok(applyAction(profile, { type: 'shot', uid: bolt.uid, direction: { x: 0, y: 1 } }))
  assert.equal(run.floor.enemies[0].hp, 14)
  assert.ok(run.floor.enemies[0].statuses.slow)
  assert.ok(profile.home.resonances?.includes('stellar-angle'))
  assert.ok(profile.home.resonances?.includes('sewing-angle'))
})
