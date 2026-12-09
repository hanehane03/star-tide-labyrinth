import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, dungeons, enemies, items, type Dungeon } from '../src/content/content.ts'
import { finalEnemies } from '../src/content/final-foes.ts'
import { finalRelics } from '../src/content/final-relics.ts'
import { finalSupplies } from '../src/content/final-tools.ts'
import { enemyVisible } from '../src/core/perception.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { roll } from '../src/core/random.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { enemyPool, item, spawnEnemy } from '../src/world/generate.ts'
import { sight } from '../src/world/grid.ts'

function scene(dungeon: Dungeon = corridor) {
  const profile = newProfile()
  assert.ok(start(profile, 17, dungeon))
  const run = profile.run!
  run.floor.tiles.fill(1)
  run.floor.enemies = []; run.floor.traps = []; run.floor.chests = []
  Object.assign(run.player, { x: 10, y: 10 })
  sight(run.floor, run.player)
  run.rng = 17
  return { profile, run, p: run.player }
}

test('正式版追加142種は固有のアトラスコマを持ち、通常の出現と敵固有報酬に経路がある', () => {
  const additions = [...finalEnemies, ...finalRelics, ...finalSupplies]
  assert.deepEqual([finalRelics.length, finalEnemies.length, finalSupplies.length], [61, 55, 26])
  assert.equal(new Set(additions.map(entry => `${entry.atlas}:${entry.art}`)).size, additions.length)
  for (const foe of finalEnemies) {
    assert.ok(items[foe.drop], foe.drop)
    assert.ok(dungeons.some(dungeon => enemyPool({ dungeon, depth: foe.min }, {}).some(entry => entry.id === foe.id)), foe.id)
  }
  for (const relic of finalRelics.filter(entry => !entry.weight)) {
    assert.equal(finalEnemies.filter(entry => entry.drop === relic.id).length, 1, relic.id)
  }
  for (const dungeon of dungeons.filter(entry => entry.floors > 1)) {
    assert.ok(enemyPool({ dungeon, depth: dungeon.endless ? 95 : dungeon.floors }, {}).filter(foe => foe.atlas?.startsWith('finalFoes')).length >= 5,
      dungeon.name)
  }
})

test('隠れている敵は選択できず、投擲が当たれば距離があっても姿が見える', () => {
  const { profile, run, p } = scene()
  const foe = spawnEnemy(run, { x: 13, y: 10 }, 'obsidian-wing')
  run.floor.enemies = [foe]
  assert.equal(enemyVisible(run, foe), false)
  const tool = item(++run.serial, 'dull-sapphire')
  p.inventory = [tool]
  assert.equal(applyAction(profile, { type: 'use', uid: tool.uid, target: foe.uid }), false)
  assert.ok(applyAction(profile, { type: 'throw', uid: tool.uid, direction: { x: 1, y: 0 } }))
  assert.equal(enemyVisible(run, foe), true)
  assert.ok(foe.statuses.slow)
  assert.equal(run.turn, 1)
  assert.equal(decode(structuredClone(profile)).run?.floor.enemies[0].id, foe.id)
})

test('負の強化値の修復と侵蝕解除を独立して扱い、道具の使用を図鑑に残す', () => {
  const { profile, run, p } = scene()
  const relic = { ...item(++run.serial, 'halo-lance', -3), eroded: true, erosionKnown: true } as const
  const restore = item(++run.serial, 'gear-whet')
  const purge = item(++run.serial, 'embersilk-vial')
  p.inventory = [relic, restore, purge]
  p.gear.attack = relic.uid
  assert.ok(applyAction(profile, { type: 'use', uid: restore.uid }))
  assert.equal(relic.upgrade, 0)
  assert.equal(relic.eroded, true)
  assert.ok(applyAction(profile, { type: 'use', uid: purge.uid }))
  assert.equal(p.gear.attack, relic.uid)
  assert.equal(relic.eroded, undefined)
  assert.equal(profile.home.codex?.items[purge.id].used, true)
})

test('星力を使う武器は近接が当たった時にだけ消費し、敵の反撃でターンが増えない', () => {
  const { profile, run, p } = scene()
  const foe = spawnEnemy(run, { x: 11, y: 10 }, 'caged-current')
  foe.hp = enemies[foe.id].hp + 100
  run.floor.enemies = [foe]
  const weapon = item(++run.serial, 'halo-lance')
  p.inventory = [weapon]; p.gear.attack = weapon.uid
  run.rng = Array.from({ length: 50 }, (_, i) => i + 1).find(seed => roll({ rng: seed }, 100) < 85)!
  assert.ok(applyAction(profile, { type: 'attack', target: foe.uid }))
  assert.ok(run.log.some(line => line.includes('打撃を返した')))
  assert.equal(p.stars, p.maxStars - 2)
  assert.equal(run.turn, 1)
})
