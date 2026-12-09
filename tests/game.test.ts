import assert from 'node:assert/strict'
import { usedSlots } from '../src/core/storage.ts'
import { test } from 'node:test'
import { bags, balance, corridor, enemies, enemyList, items, relics, supplies, trapList } from '../src/content/content.ts'
import type { Enemy, Point } from '../src/core/model.ts'
import { capacity, changeGear, enterFloor, newProfile, start, transfer } from '../src/core/profile.ts'
import { applyAction, canShoveTarget, meleeTarget, pressure, stats } from '../src/core/turn.ts'
import { returnSlots } from '../src/core/relic-tactics.ts'
import { decode, debugProfile } from '../src/save/store.ts'
import type { CombatEvent } from '../src/core/combat.ts'
import { item } from '../src/world/generate.ts'
import { canStep, directions, index, route, safePath, same, sight, walkable } from '../src/world/grid.ts'

function fixture(seed = 17) {
  const profile = newProfile()
  start(profile, seed)
  const run = profile.run!
  run.floor.enemies = []
  run.floor.chests = []
  run.floor.traps = []
  return { profile, run, p: run.player, f: run.floor }
}
const neighbor = ({ p, f }: ReturnType<typeof fixture>): Point =>
  directions.map(dir => ({ x: p.x + dir.x, y: p.y + dir.y })).find(to => canStep(f, p, to))!

function skirmish() {
  const state = fixture()
  const { p, f, run } = state
  Object.assign(p, { x: 10, y: 10 })
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    f.tiles[index(f, { x: p.x + dx, y: p.y + dy })] = 1
  }
  f.ground = []
  const foe = (dx: number, dy: number, hp = 20): Enemy => {
    const e: Enemy = { uid: ++run.serial, id: 'slime', x: p.x + dx, y: p.y + dy, hp, statuses: {}, awake: true, stolen: 0 }
    f.enemies.push(e)
    return e
  }
  p.facing = 2
  run.rng = 17
  sight(f, p)
  return { ...state, foe }
}

test('収納の薬効と複合消耗品は通常の装備・使用を通じて作用する', () => {
  const { profile, run, p } = skirmish()
  const bandage = item(++run.serial, 'moon-flask')
  const bag = item(++run.serial, 'medicine-roll')
  p.inventory.push(bandage, bag)
  p.gear.bag = bag.uid
  p.hp = 5
  assert.ok(applyAction(profile, { type: 'use', uid: bandage.uid }))
  assert.equal(p.hp, Math.min(p.maxHp, 5 + 12 + 4))
  assert.equal(p.guard, 2)
  assert.ok(!p.inventory.includes(bandage))

  const wayfarer = item(++run.serial, 'wayfarer-case')
  const drawstring = item(++run.serial, 'starlit-drawstring')
  p.inventory.push(wayfarer, drawstring)
  p.gear.bag = wayfarer.uid
  const slotsWithBag = returnSlots(run)
  p.gear.ability = drawstring.uid
  assert.equal(returnSlots(run), slotsWithBag)
  delete p.gear.bag
  assert.equal(returnSlots(run), slotsWithBag)
})

test('押し引きは視認した有効な敵に作用し、着地した罠を1ターン内で発動する', () => {
  const { profile, run, p, f, foe } = skirmish()
  const enemy = foe(1, 0)
  enemy.statuses.sleep = 3
  f.traps.push({ id: 'binding-vine', x: p.x + 2, y: p.y, shown: false, debugChance: 100 })
  const whistle = item(++run.serial, 'bone-whistle')
  const magnet = item(++run.serial, 'tide-magnet')
  p.inventory.push(whistle, magnet)
  assert.ok(canShoveTarget(run, enemy))
  assert.ok(applyAction(profile, { type: 'use', uid: whistle.uid, target: enemy.uid }))
  assert.equal(enemy.x, p.x + 2)
  assert.equal(f.traps[0].shown, true)
  assert.ok(enemy.statuses.slow)
  assert.equal(run.turn, 1)
  assert.ok(!canShoveTarget(run, enemy))
  assert.ok(canShoveTarget(run, enemy, true))
  assert.ok(applyAction(profile, { type: 'use', uid: magnet.uid, target: enemy.uid }))
  assert.equal(enemy.x, p.x + 1)
  assert.equal(run.turn, 2)
})

test('落星の穴は持ち物と罠の履歴を保持し、次の階の0ターンから再開できる', () => {
  const profile = debugProfile()
  start(profile, 73, corridor, 8)
  const run = profile.run!
  const p = run.player
  const floor = run.floor
  const to = directions.map(dir => ({ x: p.x + dir.x, y: p.y + dir.y })).find(point => canStep(floor, p, point))!
  floor.enemies = []
  floor.chests = []
  floor.traps = [{ id: 'hollow-well', ...to, shown: false, debugChance: 100 }]
  p.inventory.push(item(++run.serial, 'wayfarer-case'))
  p.gold = 38
  const bag = p.inventory.map(value => value.uid)
  assert.ok(applyAction(profile, { type: 'move', to }))
  assert.equal(run.depth, 9)
  assert.equal(run.turn, 1)
  assert.equal(run.floorTurn, 0)
  assert.equal(p.gold, 38)
  assert.deepEqual(p.inventory.map(value => value.uid), bag)
  const saved = decode(JSON.parse(JSON.stringify(profile)), true).run!
  assert.equal(saved.depth, 9)
  assert.equal(saved.trapHistory?.at(-1)?.id, 'hollow-well')
  assert.ok(profile.home.codex?.traps.includes('hollow-well'))
})

test('近接は隣接フォーカス、正面、他の隣接の順。遠い対象には移動も攻撃もしない', () => {
  const a = skirmish()
  const other = a.foe(0, 1)
  const front = a.foe(1, 0)
  const remote = a.foe(-3, 0)
  assert.equal(meleeTarget(a.run, other.uid), other)
  assert.equal(meleeTarget(a.run), front)
  assert.equal(meleeTarget(a.run, remote.uid), front)
  assert.equal(meleeTarget(a.run, 9999), front)
  a.f.enemies = [other, remote]
  assert.equal(meleeTarget(a.run, remote.uid), other)
  a.f.enemies = [remote]
  const before = { x: a.p.x, y: a.p.y }
  const combat: CombatEvent[] = []
  assert.ok(applyAction(a.profile, { type: 'attack', target: remote.uid }, combat))
  assert.ok(same(a.p, before))
  assert.equal(remote.hp, 20)
  assert.equal(a.run.turn, 1)
  assert.ok(a.run.log.includes('ミオは素振りした。'))
  assert.ok(!combat.some(event => event.attacker?.kind === 'mio'))
})

test('斜めの壁角の敵を自動攻撃せず、素振りで近くの罠を発見する', () => {
  const { profile, p, f, run, foe } = skirmish()
  const enemy = foe(1, 1)
  f.tiles[index(f, { x: p.x + 1, y: p.y })] = 0
  f.traps.push({ x: p.x, y: p.y - 1, id: 'spike', shown: false })
  assert.equal(meleeTarget(run, enemy.uid), undefined)
  assert.ok(applyAction(profile, { type: 'attack', target: enemy.uid }))
  assert.ok(f.traps[0].shown)
  assert.equal(enemy.hp, 20)
})

test('一手で撃破と複数の反撃を記録し、演出の有無がセーブや乱数を変えない', () => {
  const { profile, run, p, f, foe } = skirmish()
  const target = foe(1, 0, 1)
  const south = foe(0, 1)
  const north = foe(0, -1)
  const oldCopy = structuredClone(profile)
  const initialHp = p.hp
  const combat: CombatEvent[] = []
  assert.ok(applyAction(profile, { type: 'attack' }, combat))
  assert.ok(applyAction(oldCopy, { type: 'attack' }))
  assert.deepEqual(profile, oldCopy)
  assert.equal(run.turn, 1)
  assert.ok(!f.enemies.includes(target))
  assert.deepEqual(combat.map(event => event.attacker?.kind === 'enemy' ? event.attacker.uid : 'mio'), ['mio', south.uid, north.uid])
  assert.deepEqual(combat[0].target, { kind: 'enemy', uid: target.uid, id: target.id, at: { x: target.x, y: target.y } })
  assert.ok(combat[0].defeated)
  assert.equal(combat.slice(1).reduce((loss, event) => loss + event.damage, 0), initialHp - p.hp)
  assert.ok(combat.slice(1).every(event => event.melee && event.target.kind === 'mio'))
})

test('会心と外れの表示用の結果が実際のダメージと一致する', () => {
  for (const chance of ['critical', 'miss'] as const) {
    const { profile, run, foe } = skirmish()
    const front = foe(1, 0, 50)
    const seed = chance === 'miss' ? 15360 : 1
    // The seeds are fixed so the rendering test does not depend on random outcomes.
    run.rng = seed
    const combat: CombatEvent[] = []
    assert.ok(applyAction(profile, { type: 'attack' }, combat))
    const first = combat[0]
    assert.equal(first.attacker?.kind, 'mio')
    assert.equal(first.damage, 50 - front.hp)
    if (chance === 'critical') assert.equal(first.critical, true)
    else assert.equal(first.damage, 0)
  }
})

test('階段で道具を拾っても同じ階に留まり、進む操作は別の一手', () => {
  const { profile, run, p, f } = fixture()
  Object.assign(p, f.exit)
  const treasure = item(++run.serial, 'flint')
  f.ground = [{ ...f.exit, item: treasure }]
  assert.ok(applyAction(profile, { type: 'pick' }))
  assert.ok(p.inventory.some(value => value.uid === treasure.uid))
  assert.equal(run.depth, 1)
  assert.equal(run.turn, 1)
  assert.ok(same(p, f.exit))
  assert.ok(applyAction(profile, { type: 'descend' }))
  assert.equal(run.depth, 2)
  assert.equal(run.turn, 2)
})

test('全定義の個数・IDと敵ドロップが一致', () => {
  assert.deepEqual([relics.length, supplies.length, enemyList.length, trapList.length, bags.length], [150, 60, 78, 20, 10])
  assert.equal(Object.keys(items).length, 220)
  const foes = Object.values(enemies)
  assert.equal(foes.length, 86)
  for (const enemy of foes) assert.ok(items[enemy.drop], enemy.id)
  assert.equal(new Set([...relics, ...supplies, ...bags, ...foes, ...trapList].map(def => def.id)).size, 326)
})

test('固定seed96通り・960階層で全最終出口へ到達できる', () => {
  for (let seed = 1; seed <= 96; seed++) {
    const profile = newProfile()
    start(profile, seed)
    const run = profile.run!
    for (let floor = 1; floor <= 10; floor++) {
      if (floor > 1) {
        run.depth = floor
        enterFloor(run)
      }
      const f = run.floor
      assert.ok(route(f, f.start, f.exit, () => true).length, `seed=${seed} floor=${floor}`)
      assert.equal(f.gate, undefined)
      assert.ok(f.enemies.every(e => e.id in enemies && walkable(f, e)))
      assert.ok(f.ground.every(g => walkable(f, g)))
      assert.ok(f.traps.every(t => walkable(f, t) && !t.shown))
    }
  }
})

test('同じseedと入力は全状態を再現し、無効移動は乱数もターンも進めない', () => {
  const { profile, p, f } = fixture()
  const saved = structuredClone(profile)
  assert.equal(applyAction(profile, { type: 'move', to: { x: -1, y: p.y } }), false)
  assert.deepEqual(profile, saved)
  const to = neighbor({ profile, run: profile.run!, p, f })
  assert.ok(applyAction(profile, { type: 'move', to }))
  assert.ok(applyAction(saved, { type: 'move', to }))
  assert.deepEqual(profile, saved)
})

test('斜めの壁角禁止、既知の罠を通らず、発見は自動移動の停止条件になる', () => {
  const { profile, run, p, f } = fixture()
  const side = { x: p.x + 1, y: p.y }
  const diag = { x: p.x + 1, y: p.y + 1 }
  f.tiles[index(f, diag)] = 1
  f.tiles[index(f, side)] = 0
  assert.equal(canStep(f, p, diag), false)
  f.tiles[index(f, side)] = 1
  f.traps.push({ ...side, id: 'spike', shown: false })
  assert.ok(!pressure(run).some(value => value.startsWith('trap-')))
  assert.ok(applyAction(profile, { type: 'attack' }))
  assert.equal(f.traps[0].shown, true)
  assert.ok(pressure(run).some(value => value.startsWith('trap-')))
  assert.deepEqual(safePath(f, p, side), [])
})

test('装備・発動・強化と容量を反映、0で発動した遺物は装備枠からも消える', () => {
  const { profile, run, p } = fixture()
  const [flint, bag, symbol] = [item(++run.serial, 'flint', 1), item(++run.serial, 'satchel'), item(++run.serial, 'upgrade')]
  p.inventory.push(flint, bag, symbol)
  assert.ok(applyAction(profile, { type: 'equip', uid: flint.uid, slot: 'attack' }))
  assert.equal(stats(p).attack, balance.baseAttack + 4)
  assert.ok(applyAction(profile, { type: 'use', uid: symbol.uid, upgradeSlot: 'attack' }))
  assert.equal(flint.upgrade, 2)
  const lens = item(++run.serial, 'lens', 1)
  p.inventory.push(lens)
  assert.ok(applyAction(profile, { type: 'equip', uid: lens.uid, slot: 'ability' }))
  assert.ok(applyAction(profile, { type: 'use', uid: lens.uid }))
  assert.equal(lens.upgrade, 0)
  assert.ok(applyAction(profile, { type: 'use', uid: lens.uid }))
  assert.ok(!p.inventory.includes(lens))
  assert.equal(p.gear.ability, undefined)
  assert.ok(applyAction(profile, { type: 'equip', uid: bag.uid, slot: 'bag' }))
  assert.equal(capacity(p.inventory, p.gear), 23)
  while (usedSlots(p.inventory) < 22) p.inventory.push(item(++run.serial, 'tonic'))
  assert.equal(changeGear(p.inventory, p.gear, undefined, 'bag'), undefined)
  assert.equal(applyAction(profile, { type: 'drop', uid: bag.uid }), false)
  assert.equal(changeGear(p.inventory, p.gear, flint.uid, 'bag'), undefined)
})

test('投げた薬が霊火を倒して経験値が入る。普通の敵に当たれば回復', () => {
  for (const id of ['wisp', 'slime']) {
    const state = fixture()
    const { profile, f, p, run } = state
    const to = neighbor(state)
    const foe: Enemy = { ...to, id, uid: ++run.serial, hp: 6, awake: true, statuses: {}, stolen: 0 }
    f.enemies.push(foe)
    sight(f, p)
    run.rng = 17
    const salve = p.inventory.find(value => value.id === 'salve')!
    assert.ok(applyAction(profile, { type: 'throw', uid: salve.uid, direction: { x: to.x - p.x, y: to.y - p.y } }))
    assert.ok(!p.inventory.includes(salve))
    if (id === 'wisp') {
      assert.ok(!f.enemies.includes(foe))
      assert.equal(p.level, 2)
    } else assert.equal(foe.hp, enemies.slime.hp)
  }
})

test('満杯時は取得を保留し、足元と交換できる', () => {
  const { profile, run, f, p } = fixture()
  while (usedSlots(p.inventory) < balance.bagCapacity) p.inventory.push(item(++run.serial, 'tonic'))
  const pickup = item(++run.serial, 'flint')
  f.ground = [{ x: p.x, y: p.y, item: pickup }]
  assert.equal(applyAction(profile, { type: 'pick' }), false)
  const old = p.inventory.at(-1)!
  assert.ok(applyAction(profile, { type: 'swap', uid: old.uid }))
  assert.ok(p.inventory.includes(pickup))
  assert.equal(f.ground[0].item, old)
})

test('自然回復と星力減少、睡眠、星力0でHP減少', () => {
  const { profile, run, p } = fixture()
  p.hp = 10
  p.statuses.sleep = 2
  assert.equal(applyAction(profile, { type: 'attack' }), false)
  for (let i = 0; i < 10; i++) assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(run.turn, 10)
  assert.equal(p.statuses.sleep, undefined)
  assert.equal(p.hp, 11)
  assert.equal(p.stars, 99)
  p.stars = 0
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(p.hp, 10)
})

test('睡眠罠の付与から解除までミオは行動せず、敵と状態異常のターンは進む', () => {
  const { profile, run, f, p, foe } = skirmish()
  const to = { x: p.x + 1, y: p.y }
  foe(2, 0)
  f.traps.push({ ...to, id: 'lull', shown: false })
  assert.ok(applyAction(profile, { type: 'move', to }))
  assert.equal(p.statuses.sleep, 4)
  p.statuses.haste = 2
  p.statuses.slow = 2
  for (let left = 4; left > 0; left--) {
    assert.equal(applyAction(profile, { type: 'attack' }), false)
    const combat: CombatEvent[] = []
    assert.ok(applyAction(profile, { type: 'wait' }, combat))
    assert.equal(combat.filter(event => event.target.kind === 'mio').length, 1)
    assert.equal(p.statuses.sleep, left > 1 ? left - 1 : undefined)
    assert.ok(same(p, to))
  }
  assert.equal(p.statuses.haste, undefined)
  assert.equal(p.statuses.slow, undefined)
  assert.equal(run.turn, 5)
  assert.equal(run.log.at(-1), 'ミオは目を覚ました。')
  assert.ok(applyAction(profile, { type: 'move', to: { x: to.x, y: to.y + 1 } }))
})

test('同じ残りターン数で睡眠をかけ直されても他の状態は減り、被弾死も確定する', () => {
  const { profile, run, p, foe, f } = skirmish()
  Object.assign(foe(1, 0), { id: 'spore' })
  run.rng = 1
  p.statuses = { sleep: 3, confuse: 2 }
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(p.statuses.sleep, 3)
  assert.equal(p.statuses.confuse, 1)
  p.hp = 1
  assert.ok(applyAction(profile, { type: 'wait' }))
  assert.equal(profile.run, undefined)
  assert.equal(profile.home.last?.outcome, 'death')
  assert.equal(profile.home.last?.turn, 2)
  assert.equal(f.enemies.length, 1)
})

test('毒罠・再生の星薬・倍速遺物による状態がターン経過で解除される', () => {
  const { profile, run, f, p } = skirmish()
  f.traps.push({ x: p.x + 1, y: p.y, id: 'venom', shown: false })
  assert.ok(applyAction(profile, { type: 'move', to: f.traps[0] }))
  assert.equal(p.statuses.poison, 5)
  const dew = item(++run.serial, 'dew')
  const watch = item(++run.serial, 'watch', 1)
  p.inventory.push(dew, watch)
  assert.ok(applyAction(profile, { type: 'use', uid: dew.uid }))
  assert.equal(p.statuses.poison, 4)
  assert.equal(p.statuses.regen, 8)
  assert.ok(applyAction(profile, { type: 'use', uid: watch.uid }))
  assert.equal(p.statuses.haste, 7)
  for (let i = 0; i < 7; i++) assert.ok(applyAction(profile, { type: 'wait' }))
  assert.deepEqual(p.statuses, {})
})

test('星弾で敵に付いた鈍足・混乱は経過で解除され、鈍足の敵は倍速で追撃しない', () => {
  for (const [shot, status] of [['frost', 'slow'], ['fog', 'confuse']] as const) {
    const { profile, run, p, foe } = skirmish()
    const enemy = foe(1, 0, 20)
    enemy.id = 'bat'
    run.turn = 2
    run.floorTurn = 1
    const ammo = item(++run.serial, shot)
    p.inventory.push(ammo)
    const combat: CombatEvent[] = []
    assert.ok(applyAction(profile, { type: 'shot', uid: ammo.uid, direction: { x: 1, y: 0 } }, combat))
    assert.equal(enemy.statuses[status], 4)
    if (status === 'slow') {
      assert.equal(combat.filter(event => event.target.kind === 'mio').length, 1)
      combat.length = 0
      assert.ok(applyAction(profile, { type: 'wait' }, combat))
      assert.equal(combat.filter(event => event.target.kind === 'mio').length, 0)
      assert.equal(enemy.statuses.slow, 3)
    }
    while (enemy.statuses[status]) {
      const before = enemy.statuses[status]!
      assert.ok(applyAction(profile, { type: 'wait' }))
      assert.equal(enemy.statuses[status] ?? 0, before - 1)
    }
    assert.ok(applyAction(profile, { type: 'wait' }))
  }
})

test('帰還符は自身を消費、死亡は所持品と星貨だけを失う', () => {
  const a = fixture()
  const token = a.p.inventory.find(value => value.id === 'home')!
  a.p.gold = 19
  assert.ok(applyAction(a.profile, { type: 'use', uid: token.uid }))
  assert.equal(a.profile.home.gold, 19)
  assert.equal(a.profile.home.last?.outcome, 'return')
  assert.ok(!a.profile.home.carry.includes(token))
  assert.equal(a.profile.home.shards, 0)
  const b = fixture()
  b.profile.home.shards = 8
  b.profile.home.warehouse.push(item(++b.run.serial, 'flint'))
  b.p.hp = 1
  b.p.stars = 0
  b.p.gold = 27
  assert.ok(applyAction(b.profile, { type: 'wait' }))
  assert.equal(b.profile.run, undefined)
  assert.deepEqual([b.profile.home.last?.outcome, b.profile.home.carry.length, b.profile.home.gold, b.profile.home.warehouse.length, b.profile.home.shards],
    ['death', 0, 0, 1, 8])
})

test('10Fはクリア優先、初回報酬は一度、11Fテストマップでは選択帰還', () => {
  const a = fixture()
  a.run.depth = 10
  enterFloor(a.run)
  assert.ok(!a.run.floor.gate)
  Object.assign(a.p, a.run.floor.exit)
  assert.ok(applyAction(a.profile, { type: 'descend' }))
  assert.equal(a.profile.home.shards, 7)
  assert.equal(applyAction(a.profile, { type: 'descend' }), false)
  assert.ok(start(a.profile, 31))
  const next = a.profile.run!
  next.depth = 10
  enterFloor(next)
  Object.assign(next.player, next.floor.exit)
  assert.ok(applyAction(a.profile, { type: 'descend' }))
  assert.equal(a.profile.home.shards, 10)

  const b = fixture()
  b.run.dungeon = { ...corridor, floors: 11 }
  b.run.depth = 10
  enterFloor(b.run)
  assert.ok(b.run.floor.gate)
  const gateLimit = b.run.floor.returnLimit!
  assert.ok(gateLimit >= 5 && gateLimit <= 10)
  assert.ok(route(b.run.floor, b.p, b.run.floor.gate!, () => true).length)
  Object.assign(b.p, b.run.floor.gate)
  while (b.p.inventory.length < 12) b.p.inventory.push(item(++b.run.serial, 'salve'))
  const uid = b.p.inventory[0].uid
  b.p.gold = 27
  assert.equal(applyAction(b.profile, { type: 'gate', chosen: b.p.inventory.map(value => value.uid) }), false)
  assert.ok(applyAction(b.profile, { type: 'gate', chosen: [uid] }))
  assert.deepEqual(b.profile.home.carry.map(value => value.uid), [uid])
  assert.equal(b.profile.home.gold, 27)
  assert.equal(b.profile.home.shards, 0)
})

test('倉庫は初期品を保護し、持ち込み禁止で拠点の品や通貨を消費しない', () => {
  const profile = newProfile()
  const home = profile.home
  const uid = home.carry[0].uid
  assert.ok(transfer(home, uid, true))
  assert.ok(transfer(home, uid, false))
  assert.equal(home.carry.length, balance.starter.length)
  assert.equal(home.warehouse.length, 0)
  home.gold = 20
  start(profile, 3, { ...corridor, carry: false })
  assert.equal(profile.run?.player.inventory.length, 0)
  assert.equal(profile.run?.player.gold, 0)
  assert.equal(home.gold, 20)
  assert.ok(!same(profile.run!.floor.start, profile.run!.floor.exit))
})
