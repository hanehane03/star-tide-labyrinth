import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appearsAt, dungeons, items } from '../src/content/content.ts'
import { expandedRelics } from '../src/content/expanded-relics.ts'
import type { CombatEvent } from '../src/core/combat.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { returnSlots, tacticBonus } from '../src/core/relic-tactics.ts'
import { applyAction } from '../src/core/turn.ts'
import { decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { add, canStep, directions } from '../src/world/grid.ts'

function scenario() {
  const profile = newProfile()
  assert.ok(start(profile, 17))
  const run = profile.run!
  const { floor, player } = run
  floor.traps = []; floor.enemies = []; floor.chests = []; floor.ground = []
  player.inventory = []; player.gear = {}
  const adjacent = directions.map(dir => add(player, dir)).find(point => canStep(floor, player, point))!
  return { profile, run, floor, player, adjacent }
}

test('新規遺物に専用アイコンと通常入手経路があり、限定階層の上下限を適用する', () => {
  assert.equal(expandedRelics.length, 36)
  const frames = new Set(expandedRelics.map(def => `${def.atlas}:${def.art}`))
  assert.equal(frames.size, expandedRelics.length)
  for (const def of expandedRelics) {
    assert.ok(def.art >= 0 && def.art < 12 && def.tactic && def.weight > 0)
    assert.ok(dungeons.some(dungeon => (dungeon.endless || dungeon.floors >= def.min) && appearsAt(def, dungeon.id, def.min)), def.id)
  }
  const short = items['comet-stiletto']
  assert.deepEqual([2, 3, 5, 6].map(depth => appearsAt(short, 'star-lantern', depth)), [false, true, true, false])
  assert.equal(appearsAt(short, 'moon-maze', 4), false)
})

test('攻撃特効は装備中だけ。硬い敵への加算は実ダメージに反映され、重複装備でも加算しない', () => {
  const { profile, run, floor, player, adjacent } = scenario()
  const first = item(++run.serial, 'chime-fork')
  const second = item(++run.serial, 'chime-fork')
  player.inventory.push(first, second)
  const crab = { ...spawnEnemy(run, adjacent, 'crab'), hp: 100 }
  floor.enemies.push(crab)
  assert.equal(tacticBonus(run, crab, 'melee'), 0)
  const standard = structuredClone(profile)
  player.gear.ability = first.uid
  assert.equal(tacticBonus(run, crab, 'melee'), 4)
  player.gear.defense = second.uid
  assert.equal(tacticBonus(run, crab, 'melee'), 4)
  delete player.gear.defense
  const combat: CombatEvent[] = [], reference: CombatEvent[] = []
  run.rng = standard.run!.rng = 17
  assert.ok(applyAction(profile, { type: 'attack', target: crab.uid }, combat))
  assert.ok(applyAction(standard, { type: 'attack', target: crab.uid }, reference))
  const strike = combat.find(event => event.attacker?.kind === 'mio')!
  const bare = reference.find(event => event.attacker?.kind === 'mio')!
  assert.equal(strike.damage - bare.damage, strike.critical ? 8 : 4)
})

test('帰り星の結び紐は途中帰還だけを1枠増やし、複数装備でも1枠。帰還後に保存と復元ができる', () => {
  const { profile, run, floor, player } = scenario()
  const a = { ...item(++run.serial, 'starlit-drawstring'), eroded: true } as const
  const b = item(++run.serial, 'starlit-drawstring')
  const c = item(++run.serial, 'salve')
  player.inventory.push(a, b, c)
  floor.gate = { x: player.x, y: player.y }
  floor.returnLimit = 1
  assert.equal(returnSlots(run), 1)
  assert.equal(applyAction(profile, { type: 'gate', chosen: [a.uid, c.uid] }), false)
  player.gear.ability = a.uid
  player.gear.defense = b.uid
  assert.equal(returnSlots(run), 2)
  assert.equal(applyAction(profile, { type: 'gate', chosen: [a.uid, b.uid, c.uid] }), false)
  assert.ok(applyAction(profile, { type: 'gate', chosen: [a.uid, c.uid] }))
  const resumed = decode(structuredClone(profile))
  assert.equal(resumed.home.last?.outcome, 'return')
  assert.deepEqual(resumed.home.carry.map(value => value.uid), [a.uid, c.uid])
  assert.equal(resumed.home.carry[0].eroded, true)
})

test('探り棒は足元を動かさず階段を探知し、地図を開かず、負の強化値では発動しない', () => {
  const { profile, run, floor, player } = scenario()
  const tool = item(++run.serial, 'forked-dowser', -1)
  player.inventory.push(tool)
  assert.equal(applyAction(profile, { type: 'use', uid: tool.uid }), false)
  tool.upgrade = 1
  const before = { x: player.x, y: player.y, known: floor.known.slice() }
  assert.ok(applyAction(profile, { type: 'use', uid: tool.uid }))
  assert.ok(run.log.some(line => /階段は.*マス先/.test(line)))
  assert.deepEqual({ x: player.x, y: player.y, known: floor.known }, before)
  assert.equal(tool.upgrade, 0)
})
