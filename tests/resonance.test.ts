import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, items } from '../src/content/content.ts'
import { resonances } from '../src/content/resonances.ts'
import type { CombatEvent } from '../src/core/combat.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { activeResonances, equippedResonances, recordResonances } from '../src/core/resonance.ts'
import { applyAction } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'

function set(ids: string[]) {
  const profile = newProfile()
  const equipment = ids.map((id, i) => item(20 + i, id))
  profile.home.carry.push(...equipment)
  const gear = profile.home.gear
  if (equipment[0]) gear.attack = equipment[0].uid
  if (equipment[1]) gear.defense = equipment[1].uid
  if (equipment[2]) gear.ability = equipment[2].uid
  return { profile, equipment, gear }
}

function scene(ids: string[]) {
  const { profile } = set(ids)
  start(profile, 17)
  const run = profile.run!
  const { player: p } = run
  run.floor.enemies = []
  run.floor.traps = []
  run.floor.chests = []
  run.rng = 1
  return { profile, run, p }
}

test('二種・三種の固有IDだけを評価し、枠順、継承能力、強化値、侵蝕に左右されない', () => {
  assert.equal(resonances.length, 30)
  assert.equal(new Set(resonances.map(entry => entry.id)).size, resonances.length)
  assert.ok(resonances.every(entry => entry.relics.every(id => items[id]?.kind === 'relic')))
  const { profile, equipment: [a, b, c], gear } = set(['flint', 'dagger', 'bell'])
  b.inherited = ['lucid', 'reflect']
  b.eroded = true
  a.upgrade = 12
  assert.deepEqual(activeResonances(profile).map(entry => entry.id), ['night-ember', 'requiem'])
  assert.deepEqual(equippedResonances(profile.home.carry, { attack: c.uid, defense: a.uid, ability: b.uid })
    .map(entry => entry.id), ['night-ember', 'requiem'])
  delete gear.ability
  assert.deepEqual(activeResonances(profile).map(entry => entry.id), ['night-ember'])
  gear.defense = c.uid
  assert.deepEqual(activeResonances(profile), [])
  b.id = 'void' // shares dagger's leech but has a different intrinsic ID
  gear.defense = b.uid
  assert.deepEqual(activeResonances(profile), [])
})

test('追加共鳴30種の構成は一意で、各組の装備を外すと記録だけ残る', () => {
  assert.equal(new Set(resonances.map(entry => [...entry.relics].sort().join('+'))).size, resonances.length)
  for (const entry of resonances) {
    const { profile, gear } = set([...entry.relics].reverse())
    assert.ok(recordResonances(profile).some(found => found.id === entry.id))
    delete gear.attack
    assert.ok(!activeResonances(profile).some(found => found.id === entry.id))
    assert.ok(decode(structuredClone(profile)).home.resonances?.includes(entry.id))
  }
})

test('薬の共鳴で毒と混乱を解除し、階段探知は階層移動時に一度だけ記録する', () => {
  const medicine = scene(['topaz-ward', 'star-dropper'])
  const supply = item(++medicine.run.serial, 'moon-flask')
  medicine.p.inventory.push(supply)
  medicine.p.statuses = { poison: 5, confuse: 5, slow: 5 }
  assert.ok(applyAction(medicine.profile, { type: 'use', uid: supply.uid }))
  assert.deepEqual(medicine.p.statuses, {})
  assert.equal(medicine.run.turn, 1)

  const guide = scene(['forked-dowser', 'sky-sextant'])
  Object.assign(guide.p, guide.run.floor.exit)
  assert.ok(applyAction(guide.profile, { type: 'descend' }))
  assert.equal(guide.run.depth, 2)
  const messages = () => guide.run.log.filter(line => line.startsWith('階段は'))
  assert.equal(messages().length, 1)
  assert.ok(applyAction(guide.profile, { type: 'wait' }))
  assert.equal(messages().length, 1)
})

test('装備の成立時に発見し、外すと効果だけ解除。死亡・保存再開後も発見を維持', () => {
  const { profile, run, p } = scene(['shield', 'bell'])
  assert.deepEqual(profile.home.resonances, ['still-tide'])
  assert.deepEqual(recordResonances(profile), [])
  assert.equal(applyAction(profile, { type: 'unequip', slot: 'defense' }), true)
  assert.deepEqual(activeResonances(profile), [])
  p.hp = 1
  p.stars = 0
  assert.equal(applyAction(profile, { type: 'wait' }), true)
  assert.equal(profile.run, undefined)
  assert.equal(profile.home.last?.outcome, 'death')
  assert.deepEqual(decode(JSON.parse(JSON.stringify(profile))).home.resonances, ['still-tide'])
  assert.ok(!run.player.gear.defense)
})

test('未識別の構成品は装備で識別された時点から共鳴を記録する', () => {
  const { profile, equipment } = set(['lens'])
  const dungeon = { ...corridor, identified: false, identification: 'none' } as const
  start(profile, 7, dungeon)
  const run = profile.run!
  run.floor.enemies = []
  const mirror = { ...item(++run.serial, 'mirror'), unidentified: true } as const
  run.player.inventory.push(mirror)
  assert.deepEqual(recordResonances(profile), [])
  assert.equal(applyAction(profile, { type: 'equip', uid: mirror.uid, slot: 'defense' }), true)
  assert.equal(mirror.unidentified, undefined)
  assert.equal(run.player.gear.attack, equipment[0].uid)
  assert.deepEqual(profile.home.resonances, ['mirror-dream'])
})

test('連刃は同じターンに追撃し、同時発動する鐘は撃破時に回復', () => {
  const { profile, run, p } = scene(['flint', 'dagger', 'bell'])
  const enemy = { uid: ++run.serial, id: 'crab', hp: 90, x: p.x + 1, y: p.y, statuses: {}, stolen: 0, awake: true }
  run.floor.enemies.push(enemy)
  run.turn = 2
  p.hp = 9
  const log: CombatEvent[] = []
  assert.equal(applyAction(profile, { type: 'attack', target: enemy.uid }, log), true)
  assert.equal(run.turn, 3)
  const hits = log.filter(entry => entry.attacker?.kind === 'mio' && entry.target.kind === 'enemy' && entry.target.uid === enemy.uid)
  assert.equal(hits.length, 2)
  assert.equal(hits[1].damage, Math.max(1, Math.floor(hits[0].damage / 2)))
  enemy.hp = 1
  run.rng = 1
  p.hp = 9
  const cap = p.maxHp
  assert.equal(applyAction(profile, { type: 'attack', target: enemy.uid }), true)
  assert.equal(p.hp - (p.maxHp - cap), 12)
})

test('探索と足踏みの効果は説明どおりに動作し、眠っている間は足踏み回復を発動しない', () => {
  const { profile, run, p } = scene(['compass', 'lantern'])
  const trap = { x: p.x + 4, y: p.y, id: 'spike', shown: false }
  run.floor.traps = [trap]
  assert.equal(applyAction(profile, { type: 'wait' }), true)
  assert.equal(trap.shown, true)
  const rest = scene(['shield', 'bell'])
  rest.p.hp = 10
  assert.equal(applyAction(rest.profile, { type: 'wait' }), true)
  assert.equal(rest.p.hp, 12)
  rest.p.statuses.sleep = 1
  assert.equal(applyAction(rest.profile, { type: 'wait' }), true)
  assert.equal(rest.p.hp, 12)
})

test('鈍足と星力回復の浄化が状態異常の通常処理を継続する', () => {
  const { profile, run, p } = scene(['lens', 'mirror'])
  const enemy = { uid: ++run.serial, id: 'armor', hp: 100, x: p.x + 1, y: p.y, statuses: {}, stolen: 0, awake: true }
  run.floor.enemies.push(enemy)
  run.turn = 2
  assert.equal(applyAction(profile, { type: 'attack', target: enemy.uid }), true)
  assert.ok('slow' in enemy.statuses)
  const cleansed = scene(['orb', 'fossil'])
  cleansed.p.statuses = { poison: 4, slow: 3, regen: 3 }
  const fruit = cleansed.p.inventory.find(value => value.id === 'fruit')!
  assert.equal(applyAction(cleansed.profile, { type: 'use', uid: fruit.uid }), true)
  assert.deepEqual(cleansed.p.statuses, { regen: 2 })
})

test('デバッグ専用の検証セットは通常プロファイルに配布されない', () => {
  const profile = newProfile()
  const debug = debugProfile(profile)
  const grant = { type: 'resonance-kit', id: 'requiem' } as const
  assert.ok(applyDebug(profile, grant))
  assert.equal(applyDebug(debug, grant), undefined)
  assert.equal(debug.home.carry.length, profile.home.carry.length + 3)
  assert.equal(applyDebug(debug, grant), undefined)
  assert.equal(debug.home.carry.length, profile.home.carry.length + 3)
  assert.ok(!profile.home.resonances)
  assert.throws(() => decode(debug))
})
