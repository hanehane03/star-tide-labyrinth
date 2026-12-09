import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, type Status } from '../src/content/content.ts'
import { conditionRules } from '../src/content/conditions.ts'
import { floorStay } from '../src/content/floor-stay.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction, stats } from '../src/core/turn.ts'
import { applyDebug } from '../src/debug/actions.ts'
import { roll } from '../src/core/random.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item, spawnEnemy } from '../src/world/generate.ts'
import { index, sight } from '../src/world/grid.ts'

function scene(debug = false) {
  const profile = debug ? debugProfile() : newProfile()
  assert.ok(start(profile, 17, corridor))
  const run = profile.run!
  const p = run.player
  run.floor.tiles.fill(1)
  run.floor.rooms = [{ x: 4, y: 4, w: 15, h: 14 }]
  run.floor.enemies = []; run.floor.traps = []; run.floor.chests = []; run.floor.ground = []
  Object.assign(p, { x: 10, y: 10 })
  sight(run.floor, p)
  run.rng = 17
  return { profile, run, p }
}

test('6種類をそれぞれミオと敵へ付与し、セーブ・自動経過・解除・通常枠との分離を確認', () => {
  for (const id of Object.keys(conditionRules.newDuration) as Status[]) {
    const { profile, run, p } = scene(true)
    profile.debug!.invincible = true
    const e = spawnEnemy(run, { x: 17, y: 10 }, 'slime')
    run.floor.enemies = [e]
    assert.equal(applyDebug(profile, { type: 'status', id, turns: 2 }), undefined)
    assert.equal(applyDebug(profile, { type: 'status', id, turns: 2, target: e.uid }), undefined)
    assert.equal(decode(structuredClone(profile), true).run?.player.statuses[id], 2)
    assert.throws(() => decode(structuredClone(profile)))
    assert.ok(applyAction(profile, { type: 'wait' }))
    assert.equal(p.statuses[id], 1)
    assert.ok(applyAction(profile, { type: 'wait' }))
    assert.equal(p.statuses[id], undefined)
    assert.equal(e.statuses[id], undefined)
    assert.equal(run.turn, 2)
  }
})

test('麻痺は敵の直接攻撃で解除し、毒が重なった自動ターンでは経過が進む', () => {
  const { profile, run, p } = scene()
  p.statuses = { paralysis: 2, poison: 3 }
  assert.equal(applyAction(profile, { type: 'move', to: { x: 11, y: 10 } }), false)
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(p.statuses.paralysis, 1)
  p.statuses.paralysis = 3
  run.floor.enemies = [spawnEnemy(run, { x: 11, y: 10 }, 'slime')]
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(p.statuses.paralysis, undefined)
  assert.equal(p.statuses.poison, 1)
  assert.ok(run.log.some(line => line.includes('麻痺が解けた')))
})

test('通常戦闘で状態を付与し、対応遺物を装備すると防ぐ。敵にも発動できる', () => {
  for (const protectedMio of [false, true]) {
    const { profile, run, p } = scene()
    const foe = spawnEnemy(run, { x: 11, y: 10 }, 'triple-clockworm')
    run.floor.enemies = [foe]
    const ward = item(++run.serial, 'moth-ribbon')
    p.inventory = [ward]
    if (protectedMio) p.gear.ability = ward.uid
    run.rng = Array.from({ length: 100 }, (_, i) => i + 1).find(seed => {
      const rng = { rng: seed }
      roll(rng, 3)
      return roll(rng, 100) < conditionRules.contactChance
    })!
    assert.ok(applyAction(profile, { type: 'wait' }))
    assert.equal(p.statuses.paralysis, protectedMio ? undefined : conditionRules.newDuration.paralysis)
    if (protectedMio) assert.ok(run.log.some(line => line.includes('麻痺を防いだ')))
    else assert.ok(profile.home.codex?.conditions?.includes('paralysis'))
  }
  const { profile, run, p } = scene()
  const foe = spawnEnemy(run, { x: 11, y: 10 }, 'slime')
  run.floor.enemies = [foe]
  const relic = item(++run.serial, 'bronze-tooth', 2)
  p.inventory = [relic]
  assert.ok(applyAction(profile, { type: 'use', uid: relic.uid, target: foe.uid }))
  assert.equal(foe.statuses.paralysis, 1)
  assert.equal(p.hp, p.maxHp)
})

test('封印は遺物だけを止め、暗闇の視界、恐怖の移動、衰弱の攻防を同じセーブで復元', () => {
  const { profile, run, p } = scene()
  const foe = spawnEnemy(run, { x: 13, y: 10 }, 'slime')
  run.floor.enemies = [foe]
  const lamp = item(++run.serial, 'forked-dowser', 2)
  const remedy = item(++run.serial, 'antidote')
  p.inventory = [lamp, remedy]
  const normal = stats(p)
  p.statuses = { seal: 4, darkness: 4, fear: 4, weakness: 4 }
  p.fearOf = foe.uid
  sight(run.floor, p)
  assert.equal(run.floor.visible[index(run.floor, foe)], 0)
  assert.equal(run.floor.known[index(run.floor, foe)], 1)
  assert.equal(stats(p).attack, Math.floor(normal.attack * .75))
  assert.equal(applyAction(profile, { type: 'move', to: { x: 11, y: 10 } }), false)
  assert.equal(applyAction(profile, { type: 'use', uid: lamp.uid }), false)
  const recovered = decode(structuredClone(profile))
  assert.equal(recovered.run?.player.fearOf, foe.uid)
  assert.ok(applyAction(profile, { type: 'use', uid: remedy.uid }))
  assert.equal(p.statuses.seal, undefined)
  assert.equal(p.fearOf, undefined)
})

test('強制退出候補は検証専用。操作不能時に延期し、階段で回避・留まると完全ロスト', () => {
  const normal = scene()
  normal.run.collapseAt = normal.run.floorTurn
  assert.throws(() => decode(structuredClone(normal.profile)))
  assert.ok(applyAction(normal.profile, { type: 'wait' }))
  assert.ok(normal.profile.run)

  const { profile, run, p } = scene(true)
  p.inventory.push(item(++run.serial, 'flint'))
  p.gold = 27
  assert.equal(applyDebug(profile, { type: 'test-collapse', enabled: true }), undefined)
  run.floorTurn = floorStay.collapse - 1
  p.statuses.paralysis = 3
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.ok(run.collapseAt! > floorStay.collapse)
  assert.ok(profile.run)
  const saved = decode(structuredClone(profile), true)
  Object.assign(saved.run!.player, saved.run!.floor.exit)
  saved.run!.player.statuses = {}
  assert.ok(applyAction(saved, { type: 'descend' }))
  assert.equal(saved.run!.collapseAt, undefined)
  p.statuses = {}
  run.floorTurn = run.collapseAt! - 1
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(profile.run, undefined)
  assert.equal(profile.home.last?.outcome, 'death')
  assert.equal(profile.home.last?.items, 0)
  assert.equal(profile.home.last?.gold, 0)
})
