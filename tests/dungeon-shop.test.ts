import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyDebug } from '../src/debug/actions.ts'
import { isNeutralKeeper, placeDungeonShop, shopDebt, shopInside, shopOpen, shopWanted, unpaidPrice } from '../src/core/dungeon-shop.ts'
import { newProfile, start, enterFloor } from '../src/core/profile.ts'
import { applyAction, meleeTarget } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'
import { item } from '../src/world/generate.ts'
import { canStep, directions, add, index, same } from '../src/world/grid.ts'

function market() {
  const profile = newProfile()
  start(profile, 371)
  const run = profile.run!
  run.depth = 3
  enterFloor(run)
  assert.ok(run.floor.shop || placeDungeonShop(run, run.floor, true))
  const shop = run.floor.shop!
  const keeper = run.floor.enemies.find(enemy => enemy.uid === shop.keeper)!
  const stock = run.floor.ground.find(entry => entry.item?.uid === shop.stock[0].uid)!
  run.floor.enemies = [keeper]
  Object.assign(run.player, { x: stock.x, y: stock.y, gold: 100 })
  return { profile, run, stock: stock.item!, keeper, shop }
}

test('床の商品は精算まで未払いで、売買確認と保存後も金額が一致する', () => {
  const { profile, run, stock, keeper } = market()
  const price = unpaidPrice(run, stock.uid)!
  assert.ok(isNeutralKeeper(run, keeper) && shopOpen(run))
  assert.ok(applyAction(profile, { type: 'pick' }))
  assert.equal(shopDebt(run), price)
  assert.equal(run.player.gold, 100)
  const saved = decode(structuredClone(profile)).run!
  assert.equal(shopDebt(saved), price)
  assert.ok(!applyAction(profile, { type: 'shop-sell', uid: stock.uid }))
  assert.ok(!applyAction(profile, { type: 'throw', uid: stock.uid, direction: directions[0] }))
  assert.ok(!applyAction(profile, { type: 'equip', uid: stock.uid, slot: 'attack' }))
  run.player.gold = price - 1
  assert.ok(!applyAction(profile, { type: 'shop-pay' }))
  run.player.gold = 100
  assert.ok(applyAction(profile, { type: 'shop-pay' }))
  assert.equal(run.player.gold, 100 - price)
  assert.equal(shopDebt(run), 0)
  assert.ok(applyAction(profile, { type: 'shop-sell', uid: stock.uid }))
  assert.ok(run.player.gold > 100 - price)
  assert.ok(!run.player.inventory.some(value => value.uid === stock.uid))
})

test('迷宮の店で先に売った未登録の道具も図鑑に残る', () => {
  const { profile, run } = market()
  const supply = run.player.inventory.find(value => value.id === 'salve')!
  assert.equal(profile.home.codex?.items.salve, undefined)
  assert.ok(applyAction(profile, { type: 'shop-sell', uid: supply.uid }))
  assert.ok(!run.player.inventory.includes(supply))
  assert.equal(profile.home.codex?.items.salve.count, 2)
})

test('未払いで店を出ると追跡され、帰還を遮断し、次の階で逃走できる', () => {
  const { profile, run, stock, keeper, shop } = market()
  assert.ok(applyAction(profile, { type: 'pick' }))
  const { room } = shop
  const border = Array.from({ length: room.w * room.h }, (_, i) => ({ x: room.x + i % room.w, y: room.y + Math.floor(i / room.w) }))
    .flatMap(from => directions.map(dir => ({ from, to: add(from, dir) })))
    .find(({ from, to }) => !shopInside(run, to) && !same(keeper, from) && canStep(run.floor, from, to))!
  assert.ok(border)
  Object.assign(run.player, border.from)
  assert.ok(applyAction(profile, { type: 'move', to: border.to }))
  assert.ok(shopWanted(run))
  assert.ok(!isNeutralKeeper(run, keeper))
  assert.ok(run.floor.enemies.some(enemy => enemy.id === 'pursuer'))
  assert.equal(unpaidPrice(run, stock.uid), undefined)
  const home = item(++run.serial, 'home')
  run.player.inventory.push(home)
  assert.ok(!applyAction(profile, { type: 'use', uid: home.uid }))
  assert.ok(shopWanted(decode(structuredClone(profile)).run!))
  Object.assign(run.player, run.floor.exit)
  assert.ok(applyAction(profile, { type: 'descend' }))
  assert.equal(run.depth, 4)
  assert.ok(!shopWanted(run))
})

test('指定した店主は攻撃でき、素振りでは中立の店主を巻き込まない', () => {
  const { profile, run, keeper } = market()
  const beside = directions.map(dir => add(keeper, dir)).find(to => canStep(run.floor, keeper, to))!
  Object.assign(run.player, beside)
  run.floor.visible[index(run.floor, keeper)] = 1
  assert.equal(meleeTarget(run), undefined)
  assert.equal(meleeTarget(run, keeper.uid), keeper)
  assert.ok(applyAction(profile, { type: 'attack' }))
  assert.ok(isNeutralKeeper(run, keeper))
  keeper.hp = 1
  assert.ok(applyAction(profile, { type: 'attack', target: keeper.uid }))
  assert.ok(shopWanted(run))
})

test('店の検証操作はデバッグ用データだけに適用する', () => {
  const { profile } = market()
  const copy = debugProfile(profile)
  const existing = structuredClone(profile)
  assert.ok(applyDebug(profile, { type: 'dungeon-shop-kit' }))
  assert.equal(applyDebug(copy, { type: 'dungeon-shop-kit' }), undefined)
  assert.ok(shopOpen(copy.run!))
  assert.deepEqual(profile, existing)
})
