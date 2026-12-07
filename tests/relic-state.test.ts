import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, relicRules, relics } from '../src/content/content.ts'
import { applyForge, previewForge } from '../src/core/forge.ts'
import type { Action, Run } from '../src/core/model.ts'
import { changeGear, newProfile, start, transfer } from '../src/core/profile.ts'
import { bound, isUnknown, knownErosion, markFoundRelic, relicName, startingIdentification } from '../src/core/relic-state.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { applyDebug, debugDungeons } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'
import { add, canStep, directions } from '../src/world/grid.ts'

const partial = debugDungeons.find(dungeon => dungeon.id === 'trial-partial')!
const unknown = debugDungeons.find(dungeon => dungeon.id === 'trial-unidentified')!

function scene(dungeon = unknown) {
  const profile = newProfile()
  start(profile, 17, dungeon)
  const run = profile.run!
  run.floor.enemies = []
  function hold(id: string, upgrade = 0, mystery = false) {
    const value = item(++run.serial, id, upgrade)
    if (mystery) value.unidentified = true
    run.player.inventory.push(value)
    return value
  }
  return { profile, run, hold }
}

test('識別ルールはダンジョン別で、仮名称は探索ごとに変わり、同じ探索の階層間で維持される', () => {
  assert.equal(startingIdentification(corridor, 17), undefined)
  assert.deepEqual(startingIdentification(unknown, 17), startingIdentification(unknown, 17))
  assert.notDeepEqual(startingIdentification(unknown, 17)?.aliases, startingIdentification(unknown, 31)?.aliases)
  for (const dungeon of [corridor, partial, unknown]) {
    const { profile, run } = scene(dungeon)
    const kinds = relics.map((def, n) => markFoundRelic(run, item(n + 1, def.id)))
    const hidden = kinds.filter(value => isUnknown(run, value))
    if (dungeon === corridor) assert.equal(hidden.length, 0)
    else if (dungeon === partial) assert.equal(hidden.length, Math.ceil(relics.length / relicRules.partialDivisor))
    else assert.equal(hidden.length, kinds.length)
    assert.equal(new Set(hidden.map(value => relicName(run, value))).size, hidden.length)
    const saved = structuredClone(run.identification)
    Object.assign(run.player, run.floor.exit)
    assert.equal(applyAction(profile, { type: 'descend' }), true)
    assert.deepEqual(run.identification, saved)
  }
})

test('侵蝕は低確率の独立した状態で、通常の乱数や強化値を変えない', () => {
  const base = { dungeon: corridor, depth: relicRules.erosionDepth, rng: 76543 }
  let found = 0
  for (let uid = 1; uid <= 3000; uid++) {
    const value = markFoundRelic(base, item(uid, 'flint', 9))
    assert.equal(value.upgrade, 9)
    assert.equal(knownErosion(value), false)
    if (value.eroded) found++
    assert.equal(markFoundRelic({ ...base, depth: 1 }, item(uid, 'flint')).eroded, undefined)
  }
  assert.equal(base.rng, 76543)
  assert.ok(found > 90 && found < 220, String(found))
})

test('拾得と宝箱は仮名を表示し、識別符は同種に知識を共有する。持ち帰ると別種の正体も分かる', () => {
  const { profile, run, hold } = scene()
  const same = hold('lens', 7, true)
  const other = hold('mirror', 8, true)
  const tool = hold(relicRules.appraisal)
  const picked = item(++run.serial, 'lens', 2)
  picked.unidentified = true
  picked.eroded = true
  run.floor.ground = [{ x: run.player.x, y: run.player.y, item: picked }]
  const label = relicName(run, same)
  assert.match(label, /^未識別の遺物 /)
  const nearby = directions.map(dir => add(run.player, dir)).find(point => canStep(run.floor, run.player, point))!
  const treasure = { ...item(++run.serial, 'lens'), unidentified: true } as const
  run.floor.chests = [{ ...nearby, item: treasure }]
  assert.equal(applyAction(profile, { type: 'open', at: nearby }), true)
  assert.ok(run.log.includes(`宝箱に ${label} が入っていた。`))
  assert.equal(applyAction(profile, { type: 'pick' }), true)
  assert.ok(run.log.includes(label + 'を拾った。'))
  assert.ok(!run.log.join().includes('眠りのレンズ'))
  assert.equal(applyAction(profile, { type: 'appraise', uid: tool.uid, itemTarget: picked.uid }), true)
  assert.equal(isUnknown(run, same), false)
  assert.equal(isUnknown(run, other), true)
  assert.equal(knownErosion(picked), true)
  assert.equal(run.player.inventory.some(value => value.uid === tool.uid), false)
  assert.equal(run.turn, 3)
  assert.deepEqual(decode(JSON.parse(JSON.stringify(profile))), profile)
  const home = run.player.inventory.find(value => value.id === 'home')!
  assert.equal(applyAction(profile, { type: 'use', uid: home.uid }), true)
  assert.equal(profile.run, undefined)
  assert.ok(profile.home.carry.every(value => !value.unidentified))
  assert.equal(profile.home.carry.find(value => value.uid === other.uid)?.erosionKnown, true)
})

test('装備は正体と侵蝕を明かし、能力は有効なまま外せない。専用符で解除すると再装備できる', () => {
  const { profile, run, hold } = scene()
  const curse = hold('mirror', 0, true)
  const swap = hold('shield', 2)
  const tool = hold(relicRules.purification)
  const forge = hold('forge-crucible')
  curse.eroded = true
  assert.equal(applyAction(profile, { type: 'equip', uid: curse.uid, slot: 'defense' }), true)
  assert.equal(bound(run.player.gear, curse), true)
  assert.equal(isUnknown(run, curse), false)
  assert.ok(stats(run.player).passives.has('reflect'))
  const before = structuredClone(profile)
  const blocked: Action[] = [
    { type: 'unequip', slot: 'defense' }, { type: 'equip', uid: swap.uid, slot: 'defense' },
    { type: 'equip', uid: curse.uid, slot: 'ability' }, { type: 'drop', uid: curse.uid },
    { type: 'swap', uid: curse.uid }, { type: 'throw', uid: curse.uid, direction: { x: 1, y: 0 } },
    { type: 'use', uid: curse.uid },
    { type: 'forge', request: { type: 'fuse', base: swap.uid, material: curse.uid, tool: forge.uid, inherit: ['reflect'] } },
  ]
  for (const action of blocked) assert.equal(applyAction(profile, action), false, action.type)
  assert.deepEqual(profile, before)
  assert.equal(applyAction(profile, { type: 'cleanse', uid: tool.uid, itemTarget: curse.uid }), true)
  assert.equal(curse.eroded, undefined)
  assert.equal(curse.upgrade, 0)
  assert.equal(run.player.gear.defense, curse.uid)
  assert.equal(applyAction(profile, { type: 'unequip', slot: 'defense' }), true)
})

test('盲目の発動では正体が判明し、対象がいない場合は効果や強化消費なしで1ターンが経過する', () => {
  const { profile, run, hold } = scene()
  const flint = hold('flint', 3, true)
  const lens = hold('lens', 0, true)
  assert.equal(applyAction(profile, { type: 'use', uid: flint.uid }), true)
  assert.equal(isUnknown(run, flint), false)
  assert.equal(flint.upgrade, 3)
  assert.equal(run.turn, 1)
  assert.equal(applyAction(profile, { type: 'use', uid: lens.uid }), true)
  assert.ok(!run.player.inventory.includes(lens))
  assert.equal(run.turn, 2)
})

test('帰還枠を選ぶときは侵蝕で固定された装備を含めて持ち帰る', () => {
  const { profile, run, hold } = scene()
  const value = hold('mirror', 1)
  value.eroded = true
  assert.equal(applyAction(profile, { type: 'equip', uid: value.uid, slot: 'defense' }), true)
  run.floor.gate = { x: run.player.x, y: run.player.y }
  run.floor.returnLimit = 5
  assert.equal(applyAction(profile, { type: 'gate', chosen: [] }), false)
  assert.equal(applyAction(profile, { type: 'gate', chosen: [value.uid] }), true)
  assert.equal(profile.home.gear.defense, value.uid)
  assert.equal(profile.home.carry[0].eroded, true)
})

test('拠点の侵蝕解除と合成は強化・継承・装備枠を保ち、預け入れで固定を回避できない', () => {
  const profile = newProfile()
  const base = { ...item(11, 'lantern', 7), eroded: true, erosionKnown: true, inherited: ['first'] } as const
  profile.home.carry = [{ ...base, inherited: ['first'] }, item(12, 'lens', 2)]
  profile.home.gear.ability = base.uid
  profile.home.shards = 9
  const mix = { type: 'fuse', base: 11, material: 12, inherit: [] } as const
  assert.equal(changeGear(profile.home.carry, profile.home.gear, undefined, 'ability'), undefined)
  assert.equal(transfer(profile.home, base.uid, true), false)
  assert.ok('error' in previewForge(profile, { ...mix, inherit: [] }))
  assert.equal(applyForge(profile, { type: 'cleanse', base: base.uid }), true)
  assert.deepEqual([profile.home.shards, profile.home.carry[0].upgrade, profile.home.gear.ability], [9 - relicRules.workshopCleanse, 7, 11])
  assert.deepEqual(profile.home.carry[0].inherited, ['first'])
  assert.equal(applyForge(profile, { ...mix, inherit: [] }), true)
  assert.equal(profile.home.carry[0].id, 'dream-beacon')
  assert.deepEqual(profile.home.carry[0].inherited, ['scout', 'first'])
})

test('デバッグで侵蝕と未識別を再現でき、本番の星灯の回廊と保存区分を維持する', () => {
  const profile = debugProfile()
  assert.equal(applyDebug(profile, { type: 'floor', id: unknown.id, depth: 2, seed: 22 }), undefined)
  assert.equal(applyDebug(profile, { type: 'give', id: 'lotus', amount: 1, where: 'carry' }), undefined)
  const run: Run = profile.run!
  const lotus = run.player.inventory.find(value => value.id === 'lotus')!
  assert.equal(applyDebug(profile, { type: 'relic', uid: lotus.uid, upgrade: 8, socketBonus: 0, inherited: [],
    erosion: 'hidden', identity: 'unknown' }), undefined)
  assert.equal(isUnknown(run, lotus), true)
  assert.equal(knownErosion(lotus), false)
  assert.throws(() => decode(profile))
  assert.equal(decode(profile, true), profile)
  assert.equal(applyDebug(profile, { type: 'floor', id: corridor.id, depth: 1, seed: 33 }), undefined)
  assert.equal(run.identification, undefined)
  assert.equal(lotus.unidentified, undefined)
})
