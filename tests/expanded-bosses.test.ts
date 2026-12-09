import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bossMoves, bosses, type BossId } from '../src/content/bosses.ts'
import { dungeons, enemies } from '../src/content/content.ts'
import { expandedBosses } from '../src/content/expanded-foes.ts'
import { inBossDanger } from '../src/core/boss.ts'
import type { BossEncounter, Floor, Point } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode, debugProfile } from '../src/save/store.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { generateArena } from '../src/world/arena.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { add, canStep, directions, index } from '../src/world/grid.ts'

type Warning = NonNullable<BossEncounter['attack']>
function escape(floor: Floor, start: Point, warning: Warning, turns: number) {
  let current = [start]
  const seen = new Set([index(floor, start)])
  for (let turn = 0; turn <= turns; turn++) {
    if (current.some(point => !inBossDanger(point, warning))) return true
    current = current.flatMap(point => directions.map(dir => add(point, dir)).filter(next => {
      const key = index(floor, next)
      if (seen.has(key) || !canStep(floor, point, next)) return false
      seen.add(key)
      return true
    }))
  }
  return false
}

test('追加ボス4体の固定マップ・予告は、通行マスから発動前に逃げ道がある', () => {
  for (const def of expandedBosses) {
    const id = def.id as BossId
    const floor = generateArena({ depth: def.min, rng: 17, serial: 0 }, id)
    const points = floor.tiles.flatMap((tile, i) => tile ? [{ x: i % floor.width, y: Math.floor(i / floor.width) }] : [])
    for (const move of bosses[id].pattern) {
      const spec = bossMoves[move]
      for (const point of points) {
        const centers = 'fromBoss' in spec ? points : [point]
        for (const center of centers) {
          assert.ok(escape(floor, point, { move, center, due: spec.warningTurns }, spec.warningTurns),
            `${id} ${move} ${JSON.stringify({ point, center })}`)
        }
      }
    }
  }
})

test('撃破前は出口を封鎖し、予告を復元・解除して固有遺物と図鑑を一度だけ記録する', () => {
  for (const def of expandedBosses) {
    const profile = debugProfile()
    assert.equal(applyDebug(profile, { type: 'boss-fight', id: def.id, seed: 17 }), undefined)
    const { floor, player } = profile.run!
    const boss = floor.enemies[0]
    Object.assign(player, floor.exit)
    assert.equal(applyAction(profile, { type: 'descend' }), false)
    for (let turn = 0; !floor.boss!.attack && turn < 4; turn++) assert.ok(applyAction(profile, { type: 'wait' }))
    assert.ok(floor.boss?.attack, def.id)
    const resumed = decode(structuredClone(profile), true)
    const run = resumed.run!
    Object.assign(run.player, { x: boss.x, y: boss.y + 1 })
    run.floor.enemies[0].hp = 1
    run.rng = 17
    assert.ok(applyAction(resumed, { type: 'attack', target: boss.uid }))
    assert.ok(run.floor.boss?.defeated)
    assert.equal(run.floor.boss?.attack, undefined)
    assert.equal(run.floor.ground.filter(pile => pile.item?.id === def.drop).length, 1)
    assert.equal(resumed.home.codex?.enemies[def.id], 1)
    Object.assign(run.player, run.floor.exit)
    assert.ok(applyAction(resumed, { type: 'descend' }))
    assert.equal(resumed.home.last?.outcome, 'clear')
  }
})

test('旧版で開始した深層のセーブは、元の出口条件で踏破できる', () => {
  const profile = newProfile()
  const current = dungeons.find(def => def.id === 'primordial-spire')!
  const legacy = { ...current, boss: false, bossId: undefined }
  profile.home.clearedDungeons = ['drowned-sanctum']
  assert.ok(start(profile, 17, legacy, 99))
  const restored = decode(JSON.parse(JSON.stringify(profile)))
  assert.equal(restored.run!.floor.boss, undefined)
  Object.assign(restored.run!.player, restored.run!.floor.exit)
  assert.ok(applyAction(restored, { type: 'descend' }))
  assert.equal(restored.home.last?.depth, 99)
})

test('分裂は空きマスに2体まで。子は再分裂しない', () => {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const { floor, player } = run
  floor.enemies = []; floor.traps = []
  const point = directions.map(dir => add(player, dir)).find(at => canStep(floor, player, at))!
  const shade = spawnEnemy(run, point, 'clay-shade')
  shade.hp = 1
  floor.enemies.push(shade)
  run.rng = 17
  assert.ok(applyAction(profile, { type: 'attack', target: shade.uid }))
  assert.ok(floor.enemies.length > 0 && floor.enemies.length <= 2)
  assert.ok(floor.enemies.every(enemy => enemy.id === 'starlit-silt' && enemies[enemy.id].trait !== 'split'))
})

test('盗難の対象は保護も装備もしていない品のみ。個体はセーブを挟んでも撃破で戻る', () => {
  const profile = debugProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const { floor, player } = run
  floor.traps = []
  const point = directions.map(dir => add(player, dir)).find(at => canStep(floor, player, at))!
  const thief = spawnEnemy(run, point, 'sand-mask')
  floor.enemies = [thief]
  const target = item(++run.serial, 'fruit')
  const protectedRelic = { ...item(++run.serial, 'shield'), locked: true } as const
  const favorite = { ...item(++run.serial, 'home'), favorite: true } as const
  const equipped = item(++run.serial, 'flint')
  player.inventory = [target, protectedRelic, favorite, equipped]
  player.gear = { attack: equipped.uid }
  profile.debug!.invincible = true
  for (let i = 0; i < 200 && !thief.stolenItem; i++) {
    Object.assign(thief, point)
    assert.ok(applyAction(profile, { type: 'wait' }))
  }
  assert.deepEqual(thief.stolenItem, target)
  assert.deepEqual(player.inventory.map(value => value.uid), [protectedRelic.uid, favorite.uid, equipped.uid])
  const restored = decode(structuredClone(profile), true)
  restored.run!.floor.enemies[0].hp = 1
  restored.run!.rng = 17
  assert.ok(applyAction(restored, { type: 'attack', target: thief.uid }))
  assert.ok(restored.run!.floor.ground.some(pile => pile.item?.uid === target.uid))
  assert.doesNotThrow(() => decode(structuredClone(restored), true))
})
