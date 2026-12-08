import assert from 'node:assert/strict'
import { test } from 'node:test'
import { items } from '../src/content/content.ts'
import { endlessCorridor, primordialSpire, voidAbyss } from '../src/content/endgame.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { generateFloor, item, spawnEnemy } from '../src/world/generate.ts'

test('99Fの床星貨は深層上限を使い、無限回廊深層に補給手段を残す', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const spire = generateFloor({ dungeon: primordialSpire, depth: 99, rng: seed, serial: 0 })
    const abyss = generateFloor({ dungeon: voidAbyss, depth: 99, rng: seed, serial: 0 })
    assert.ok(spire.ground.filter(pile => pile.gold !== undefined).every(pile => pile.gold! >= 21 && pile.gold! <= 29))
    assert.ok(abyss.ground.filter(pile => pile.gold !== undefined).every(pile => pile.gold! >= 19 && pile.gold! <= 27))
    const endless = generateFloor({ dungeon: endlessCorridor, depth: 41, rng: seed, serial: 0 })
    const stock = new Set(endless.shop?.stock.map(entry => entry.uid))
    const supplies = endless.ground.filter(pile => pile.item && !stock.has(pile.item.uid)).filter(({ item }) => {
      const def = items[item!.id]
      return def.kind === 'supply' && ['heal', 'food', 'feast'].includes(def.effect.type)
    })
    assert.ok(supplies.length >= 2)
  }
})

test('同じターンの複数討伐で共鳴を処理しても星力上限と消費ターンを超えない', () => {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const p = run.player
  Object.assign(p, { x: 5, y: 5, stars: p.maxStars - 1 })
  run.floor.tiles.fill(1)
  run.floor.traps = []
  run.floor.chests = []
  run.floor.enemies = [{ ...spawnEnemy(run, { x: 5, y: 6 }, 'slime'), hp: 1 },
    { ...spawnEnemy(run, { x: 6, y: 5 }, 'slime'), hp: 1 }]
  const compass = item(++run.serial, 'compass')
  const fossil = item(++run.serial, 'fossil')
  const meteor = item(++run.serial, 'meteor', 1)
  p.inventory.push(compass, fossil, meteor)
  p.gear.attack = compass.uid
  p.gear.ability = fossil.uid
  run.turn = 2
  assert.ok(applyAction(profile, { type: 'use', uid: meteor.uid }))
  assert.equal(profile.home.codex?.enemies.slime, 2)
  assert.equal(p.stars, p.maxStars)
  assert.equal(run.turn, 3)
  assert.equal(meteor.upgrade, 0)
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.turn, 4)
  assert.equal(profile.home.codex?.enemies.slime, 2)
})
