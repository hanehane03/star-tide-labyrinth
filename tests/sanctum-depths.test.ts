import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, moonMaze } from '../src/content/content.ts'
import { resolveFloorBalance } from '../src/content/dungeon-balance.ts'
import { drownedSanctum } from '../src/content/sanctum.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { shallowWater } from '../src/world/flood.ts'
import { enemyPool, item, spawnEnemy } from '../src/world/generate.ts'
import { index } from '../src/world/grid.ts'

function setup() {
  const profile = newProfile()
  profile.home.clearedDungeons = [moonMaze.id]
  assert.ok(start(profile, 17, drownedSanctum, 18))
  const run = profile.run!
  const { floor, player } = run
  floor.tiles.fill(1)
  floor.visible.fill(1)
  floor.traps = []
  floor.chests = []
  floor.ground = []
  floor.enemies = []
  Object.assign(player, { x: 5, y: 5 })
  const at = { x: 5, y: 7 }
  floor.tiles[index(floor, at)] = shallowWater
  return { profile, run, at }
}

test('古クラゲは深星18F以降だけに出現し、浅瀬の防御を鈍足や灯塩で破れる', () => {
  const foes = (dungeon: typeof corridor, depth: number) =>
    enemyPool({ dungeon, depth }, resolveFloorBalance(dungeon, depth).enemies.weights)
  assert.ok(!foes(corridor, 20).some(def => def.id === 'weft-matron'))
  assert.ok(!foes(drownedSanctum, 17).some(def => def.id === 'weft-matron'))
  assert.ok(foes(drownedSanctum, 18).some(def => def.id === 'weft-matron'))
  const { profile, run, at } = setup()
  const matron = spawnEnemy(run, at, 'weft-matron')
  run.floor.enemies.push(matron)
  const shot = { type: 'shot', uid: run.player.inventory.find(v => v.id === 'bolt')!.uid, direction: { x: 0, y: 1 } } as const
  assert.ok(applyAction(profile, shot))
  assert.equal(matron.hp, 21)
  matron.statuses.slow = 2
  Object.assign(matron, at)
  assert.ok(applyAction(profile, shot))
  assert.equal(matron.hp, 11)
  const salt = item(++run.serial, 'flare-salt')
  run.player.inventory.push(salt)
  assert.ok(applyAction(profile, { type: 'use', uid: salt.uid }))
  assert.equal(run.floor.tiles[index(run.floor, at)], 1)
  assert.equal(decode(structuredClone(profile)).run!.floor.tiles[index(run.floor, at)], 1)
  assert.ok(run.player.inventory.every(value => value.uid !== salt.uid))
})

test('浮標の星嚢は荷物が軽いときだけ浅瀬の消費を防ぐ', () => {
  const { profile, run, at } = setup()
  Object.assign(run.player, { x: at.x, y: at.y - 1 })
  const bag = item(++run.serial, 'float-sling')
  run.player.inventory.push(bag)
  run.player.gear.bag = bag.uid
  const before = run.player.stars
  assert.ok(applyAction(profile, { type: 'move', to: at }))
  assert.equal(run.player.stars, before)
  while (run.player.inventory.length <= 12) run.player.inventory.push(item(++run.serial, 'fruit'))
  assert.ok(applyAction(profile, { type: 'move', to: { x: at.x, y: at.y - 1 } }))
  assert.ok(applyAction(profile, { type: 'move', to: at }))
  assert.equal(run.player.stars, before - 1)
})
