import assert from 'node:assert/strict'
import { test } from 'node:test'
import { astralSanctum, corridor } from '../src/content/content.ts'
import { type CombatEvent } from '../src/core/combat.ts'
import type { Action, Profile, TrapEvent } from '../src/core/model.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { applyAction } from '../src/core/turn.ts'
import { explorationReactions } from '../src/ui/reactions.ts'
import { item } from '../src/world/generate.ts'
import { canStep, directions, walkable } from '../src/world/grid.ts'

function preview(profile: Profile, action: Action) {
  const candidate = structuredClone(profile)
  const combat: CombatEvent[] = []
  const traps: TrapEvent[] = []
  assert.equal(applyAction(candidate, action, combat, traps), true)
  return { candidate, reactions: explorationReactions(profile, candidate, action.type, traps) }
}

function scenario(dungeon = corridor) {
  const profile = newProfile()
  profile.home.clearedDungeons = [corridor.id]
  start(profile, 17, dungeon)
  const run = profile.run!
  run.floor.traps = []
  run.floor.chests = []
  run.floor.ground = []
  if (!run.floor.boss) run.floor.enemies = []
  return { profile, run, player: run.player }
}

test('未識別の希少遺物は拾得と仮名称だけを表示し、識別済みの遺物は希少通知を出す', () => {
  const { profile, run, player } = scenario({ ...corridor, identification: 'none' })
  const mirror = item(++run.serial, 'mirror')
  assert.ok(run.identification)
  const treasure = { x: player.x, y: player.y, item: { ...mirror, unidentified: true as const } }
  run.floor.ground.push(treasure)
  const { reactions, candidate } = preview(profile, { type: 'pick' })
  assert.deepEqual(reactions.map(entry => entry.kind), ['pickup'])
  assert.match(candidate.run!.log.at(-1)!, /未識別の遺物 \d+を拾った/)
  assert.doesNotMatch(JSON.stringify(reactions), /白波鏡|希少/)
  delete run.floor.ground[0].item!.unidentified
  assert.equal(preview(profile, { type: 'pick' }).reactions[0].label, '希少遺物 · 白波鏡')
})

test('遺物発動は階段の方角と距離を会話欄に残し、死亡後は港に戻ったことを伝える', () => {
  const { profile, run, player } = scenario()
  const guide = item(++run.serial, 'forked-dowser', 2)
  player.inventory.push(guide)
  const activated = preview(profile, { type: 'use', uid: guide.uid })
  assert.equal(activated.reactions[0].kind, 'relic')
  assert.match(activated.reactions[0].detail ?? '', /^階段は.+マス先。$/)
  assert.match(activated.candidate.run?.log.at(-1) ?? '', /雫追いの探り棒を発動した/)
  player.hp = 1
  player.stars = 0
  const fallen = preview(profile, { type: 'wait' })
  assert.equal(fallen.reactions[0].kind, 'death')
  assert.equal(fallen.candidate.home.last?.outcome, 'death')
  assert.equal(fallen.candidate.run, undefined)
})

test('罠は発動・不発・遺物による無効化を区別し、睡眠解除の通常ログも引き継ぐ', () => {
  const { profile, run, player } = scenario()
  const to = directions.map(dir => ({ x: player.x + dir.x, y: player.y + dir.y }))
    .find(point => canStep(run.floor, player, point))!
  const move = { type: 'move', to } as const
  run.floor.traps = [{ ...to, id: 'lull', shown: false, debugChance: 0 }]
  assert.equal(preview(profile, move).reactions[0].kind, 'missed')
  run.floor.traps[0].debugChance = 100
  const { candidate, reactions } = preview(profile, move)
  assert.deepEqual(reactions.map(entry => entry.kind), ['activated', 'status'])
  assert.equal(candidate.run!.trapHistory?.[0].outcome, 'activated')
  candidate.run!.player.statuses.sleep = 1
  const waking = preview(candidate, { type: 'wait' })
  assert.equal(waking.reactions[0].label, '睡眠 解除')
  assert.equal(waking.candidate.run!.log.at(-1), 'ミオは目を覚ました。')
  const lens = item(++run.serial, 'lens')
  player.inventory.push(lens)
  player.gear.ability = lens.uid
  const protectedMove = preview(profile, move)
  assert.equal(protectedMove.reactions[0].kind, 'blocked')
  assert.match(protectedMove.candidate.run!.trapHistory?.[0].text ?? '', /睡眠耐性/)
})

test('以前発見した共鳴の再発動、探索中の特殊合成を表示し、通常ログにも記録する', () => {
  const { profile, run, player } = scenario()
  const [shield, bell, lantern, lens, crucible] = ['shield', 'bell', 'lantern', 'lens', 'forge-crucible']
    .map(id => item(++run.serial, id))
  player.inventory = [shield, bell, lantern, lens, crucible]
  player.gear = { defense: shield.uid }
  profile.home.resonances = ['still-tide']
  const equipped = preview(profile, { type: 'equip', uid: bell.uid, slot: 'attack' })
  assert.equal(equipped.reactions[0].kind, 'resonance')
  assert.match(equipped.candidate.run!.log.at(-1)!, /共鳴「.+」が発動した。/)
  assert.deepEqual(equipped.candidate.home.resonances, ['still-tide'])
  const forged = preview(profile, { type: 'forge', request: { type: 'fuse', base: lantern.uid, material: lens.uid, tool: crucible.uid, inherit: [] } })
  assert.deepEqual(forged.reactions.map(entry => entry.kind), ['fusion'])
  assert.match(forged.candidate.run!.log.at(-1)!, /特殊合成で夢潮の珊瑚灯が生まれた/)
})

test('ボス撃破とレベルアップは個別に通知し、踏破には港の記録が残る', () => {
  const { profile, run, player } = scenario(astralSanctum)
  const boss = run.floor.enemies[0]
  const approach = directions.map(dir => ({ x: boss.x + dir.x, y: boss.y + dir.y }))
    .find(point => walkable(run.floor, point) && canStep(run.floor, point, boss))!
  Object.assign(player, approach, { xp: 8 })
  boss.hp = 1
  run.rng = 17
  run.floor.visible.fill(1)
  const won = preview(profile, { type: 'attack', target: boss.uid })
  assert.deepEqual(won.reactions.map(entry => entry.kind), ['boss', 'level'])
  const floor = won.candidate.run!.floor
  Object.assign(won.candidate.run!.player, floor.exit)
  const cleared = preview(won.candidate, { type: 'descend' })
  assert.equal(cleared.reactions[0].kind, 'clear')
  assert.equal(cleared.candidate.home.last?.outcome, 'clear')
})
