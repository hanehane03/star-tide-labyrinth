import { balance, corridor, dungeonDepthLimit, enemies, finalFloor, forgeRules, items, relicRules, statusNames, tideEnemyRules, traps, type Ability, type Effect, type Status } from '../content/content.ts'
import { type Action, type Actor, type Enemy, type Home, type Item, type Outcome, type Point, type Profile, type Run, type Slot, type TrapEvent, slots } from './model.ts'
import { capacity, changeGear, enterFloor, hasDungeonClear, removeGear, wornBag } from './profile.ts'
import { choose, roll, weighted } from './random.ts'
import { enemyPool, item, spawnEnemy, vacant } from '../world/generate.ts'
import { add, canStep, closedChest, directions, distance, inRoom, index, occupied, offset, route, same, sight, walkable } from '../world/grid.ts'
import { fighter, type CombatEvent } from './combat.ts'
import { abilities, applyForge } from './forge.ts'
import { bound, isUnknown, knownErosion, markFoundRelic, relicName, revealRelic } from './relic-state.ts'
import { activeResonances, equippedResonances, recordResonances } from './resonance.ts'
import { isNeutralKeeper, raiseAlarm, sellInDungeon, settleDungeonShop, shopBlocksReturn, shopDebt, shopInside, shopWanted, unpaidPrice } from './dungeon-shop.ts'
import { exploration, openSecret, recordSpecialFloor } from '../world/special.ts'
import { defaultFloorBalance, enemyDropChance, enemyExperience, experienceRequired, resolveFloorBalance,
  trapActivationChance, type FloorBalance } from '../content/dungeon-balance.ts'
import { catalogueCondition, catalogueDefeat, catalogueFloor, catalogueItem, catalogueTerrain, catalogueTrap } from './codex.ts'
import { closeJourney, noteJourney } from './adventure.ts'
import { trainingBonus } from './training.ts'
import { bosses, bossMoves } from '../content/bosses.ts'
import { inBossDanger, sealClosed } from './boss.ts'
import { dryShallows, shallowAt, shallowWater } from '../world/flood.ts'
import { storageCapacity, usedSlots } from './storage.ts'
import { floorStay, floorStayWarning } from '../content/floor-stay.ts'
import { enemyVisible } from './perception.ts'
import { conditionRules } from '../content/conditions.ts'
import { canApproach, clearParalysis, inactiveTurns, weakened } from './conditions.ts'
import { returnSlots, tacticBonus } from './relic-tactics.ts'

interface TurnEffects {
  home: Home; tuning: FloorBalance; combat: CombatEvent[]; traps: TrapEvent[]; number: number
  refreshed: Map<Actor, Set<Status>>; invincible: boolean; pitfall?: true
}

export interface PlayerStats { attack: number; defense: number; passives: Set<Ability>; needXp: number }
export function stats(player: Run['player'], progression = defaultFloorBalance.progression): PlayerStats {
  const worn = (slot: Slot) => player.inventory.find(value => value.uid === player.gear[slot])
  const attack = worn('attack')
  const defense = worn('defense')
  const ability = worn('ability')
  const a = attack && items[attack.id]
  const d = defense && items[defense.id]
  const passives = new Set<Ability>(ability ? abilities(ability) : [])
  if (attack) for (const flag of abilities(attack)) if (flag === 'keen' || flag === 'sever') passives.add(flag)
  if (defense) for (const flag of abilities(defense)) if (flag === 'shell' || flag === 'reflect' || flag === 'deflect') passives.add(flag)
  const base = {
    attack: ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) ? player.debug?.attack : undefined) ??
      balance.baseAttack + (player.level - 1) * balance.attackGrowth + trainingBonus(player.training, 'attack'),
    defense: ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) ? player.debug?.defense : undefined) ??
      balance.baseDefense + (player.level - 1) * balance.defenseGrowth + trainingBonus(player.training, 'defense'),
  }
  return {
    attack: weakened(base.attack + (a?.kind === 'relic' ? a.attack + attack!.upgrade : 0)
      + (player.hp === player.maxHp && passives.has('first') ? 3 : 0), player),
    defense: weakened(base.defense + player.guard
      + (d?.kind === 'relic' ? d.defense + defense!.upgrade : 0), player),
    passives, needXp: experienceRequired(player.level, progression),
  }
}

function say(run: Run, message: string): void {
  run.log = [...run.log.slice(-11), message]
}

function heal(run: Run, amount: number) {
  const p = run.player
  p.hp = Math.min(p.maxHp, p.hp + amount)
}

function finish(profile: Profile, run: Run, outcome: Outcome, chosen?: number[]): void {
  const { player } = run
  const kept = outcome === 'death' ? [] : chosen ? player.inventory.filter(value => chosen.includes(value.uid)) : player.inventory
  const gold = outcome === 'death' ? 0 : player.gold
  const home = profile.home
  const cleared = hasDungeonClear(home, run.dungeon.id)
  const reward = resolveFloorBalance(run.dungeon, run.depth).shards
  const shards = outcome === 'clear' ? reward.clear + (cleared ? 0 : reward.first) : 0
  for (const value of kept) {
    revealRelic(undefined, value)
    catalogueItem(home, value, undefined, 'returned')
  }
  if (run.dungeon.carry) {
    home.carry.push(...kept)
    for (const slot of slots) {
      const uid = player.gear[slot]
      if (kept.some(entry => entry.uid === uid)) home.gear[slot] = uid
    }
  } else {
    const overflow: Item[] = []
    for (const value of kept) {
      if (usedSlots([...home.carry, value]) <= capacity(home.carry, home.gear)) home.carry.push(value)
      else if (usedSlots([...home.warehouse, value]) <= storageCapacity(home)) home.warehouse.push(value)
      else overflow.push(value)
    }
    home.carry.push(...overflow)
  }
  home.gold += gold
  home.shards += shards
  if (outcome === 'clear') {
    if (!cleared) (home.clearedDungeons ??= []).push(run.dungeon.id)
    if (run.dungeon.id === corridor.id) home.cleared = true
  }
  home.last = { outcome, depth: run.depth, turn: run.turn, items: kept.length, gold, shards }
  closeJourney(profile, run, home.last)
  delete profile.run
  recordResonances(profile)
}

function kill(run: Run, enemy: Enemy, turn: TurnEffects): void {
  if (!run.floor.enemies.includes(enemy)) return
  const def = enemies[enemy.id]
  run.floor.enemies = run.floor.enemies.filter(value => value !== enemy)
  catalogueDefeat(turn.home, run, enemy.id)
  say(run, def.name + 'を倒した。')
  const p = run.player
  const { progression, gold } = turn.tuning
  p.xp += enemyExperience(def, turn.tuning)
  let required = experienceRequired(p.level, progression)
  while (p.level < progression.levelCap && p.xp >= required) {
    p.xp -= required
    p.level++
    p.maxHp += progression.hpGrowth
    p.hp += progression.hpGrowth
    say(run, `ミオは Lv.${p.level} になった！`)
    required = experienceRequired(p.level, progression)
  }
  const passives = stats(p).passives
  if (passives.has('leech')) heal(run, 3)
  let undeadRecovery = 0
  for (const { effect } of equippedResonances(p.inventory, p.gear, run)) {
    if (effect.kind === 'on-kill') heal(run, effect.hp)
    if (effect.kind === 'kill-undead' && def.trait === 'undead') undeadRecovery = Math.max(undeadRecovery, effect.hp)
    if (effect.kind === 'kill-stars' && turn.number % effect.every === 0) p.stars = Math.min(p.maxStars, p.stars + effect.stars)
  }
  if (undeadRecovery) heal(run, undeadRecovery)
  if (enemy.stolen || roll(run, 100) < gold.enemyChance) {
    run.floor.ground.push({ x: enemy.x, y: enemy.y, gold: enemy.stolen + gold.enemyBase + roll(run, gold.enemyRandom) })
  }
  if (enemy.stolenItem) {
    run.floor.ground.push({ x: enemy.x, y: enemy.y, item: enemy.stolenItem })
    say(run, `${relicName(run, enemy.stolenItem)}を取り返せる。`)
  }
  const encounter = run.floor.boss
  if (encounter?.uid === enemy.uid) {
    encounter.defeated = true
    delete encounter.attack
    run.floor.ground.push({ x: enemy.x, y: enemy.y, item: item(++run.serial, bosses[encounter.id].reward) })
    say(run, '固有遺物が落ち、奥の星門が開いた。')
  } else if (!Object.hasOwn(bosses, def.id) && roll(run, 100) < enemyDropChance(def, turn.tuning, passives.has('loot'))) {
    run.floor.ground.push({ x: enemy.x, y: enemy.y, item: markFoundRelic(run, item(++run.serial, def.drop)) })
  }
  if (def.trait === 'split') {
    const { limit, floorLimit } = tideEnemyRules.split
    const floor = run.floor
    const spaces = directions.map(dir => add(enemy, dir)).filter(at =>
      !same(at, p) && canStep(floor, enemy, at) && vacant(floor, at) && !floor.traps.some(trap => same(trap, at)))
      .slice(0, Math.max(0, Math.min(limit, floorLimit - floor.enemies.length)))
    for (const at of spaces) floor.enemies.push(spawnEnemy(run, at, 'starlit-silt'))
    if (spaces.length) say(run, `壺のかけらから星砂の子が${spaces.length}体現れた。`)
  }
}

function hurtEnemy(run: Run, enemy: Enemy, power: number, turn: TurnEffects,
  strike: Pick<CombatEvent, 'attacker' | 'melee' | 'critical' | 'trap'> = {}) {
  if (strike.attacker?.kind === 'mio' && isNeutralKeeper(run, enemy) && raiseAlarm(run)) {
    say(run, '店主を攻撃した。追徴の衛兵が現れた。')
  }
  if (waterGuard(run, enemy)) {
    power = Math.max(1, Math.floor(power / tideEnemyRules.weft.protectionDivisor))
    say(run, '浅瀬の潮が攻撃を和らげた。')
  }
  enemy.hp -= power
  if (power > 0 && clearParalysis(enemy) && enemy.hp > 0) say(run, enemies[enemy.id].name + 'の麻痺が被弾で解けた。')
  enemy.awake = true
  turn.combat.push({ ...strike, target: fighter(enemy), damage: power, defeated: enemy.hp <= 0 })
  say(run, `${enemies[enemy.id].name}に ${power} ダメージ。`)
  if (enemy.hp <= 0) kill(run, enemy, turn)
}

const resistsStatus = (passives: ReadonlySet<Ability>, status: Status) =>
  (status === 'sleep' && passives.has('lucid')) || (status === 'poison' && passives.has('antidote'))

function grant(run: Run, actor: Actor, status: Status, turns: number, turn: TurnEffects, source?: Enemy): void {
  if (actor === run.player && (resistsStatus(stats(run.player).passives, status) ||
    run.player.inventory.some(value => {
      const def = items[value.id]
      return def.kind === 'relic' && def.resists?.includes(status) && Object.values(run.player.gear).includes(value.uid)
    }))) {
    say(run, statusNames[status] + 'を防いだ。')
    return
  }
  const encounter = run.floor.boss
  if (status === 'sleep' && encounter && actor !== run.player && (actor as Enemy).uid === encounter.uid) {
    turns = Math.min(turns, bosses[encounter.id].sleepLimit)
  }
  if (status === 'paralysis' && encounter?.uid === (actor as Enemy).uid) turns = Math.min(turns, conditionRules.bossLimit)
  if (turns >= (actor.statuses[status] ?? 0)) {
    actor.statuses[status] = turns
    if (status === 'fear' && actor === run.player) actor.fearOf = source?.uid
    const refreshed = turn.refreshed.get(actor) ?? new Set<Status>()
    refreshed.add(status)
    turn.refreshed.set(actor, refreshed)
  }
  if (actor === run.player || enemyVisible(run, actor as Enemy)) catalogueCondition(turn.home, status)
  say(run, `${actor === run.player ? 'ミオ' : enemies[(actor as Enemy).id].name}に${statusNames[status]}。`)
}

function warp(run: Run, actor: Actor) {
  const floor = run.floor
  const spots = floor.rooms.flatMap(({ x, y, w, h }) => Array.from({ length: w * h }, (_, n) =>
    ({ x: x + n % w, y: y + Math.floor(n / w) })))
    .filter(p => vacant(floor, p) && !same(p, run.player) && distance(p, actor) > 3 &&
      !floor.traps.some(trap => same(trap, p)))
  if (spots.length) {
    Object.assign(actor, choose(run, spots))
    if (actor === run.player) for (const { effect } of equippedResonances(run.player.inventory, run.player.gear, run)) {
      if (effect.kind === 'on-warp') heal(run, effect.hp)
    }
  }
}

function slideActor(run: Run, actor: Actor, direction: Point, steps: number, touchTrap: boolean) {
  const { floor, player } = run
  let moved = 0
  while (moved < steps) {
    const to = add(actor, direction)
    if (!canStep(floor, actor, to) || occupied(floor, to) || same(player, to) || closedChest(floor, to)) break
    const trapped = floor.traps.some(trap => same(trap, to))
    if (trapped && !touchTrap) break
    Object.assign(actor, to)
    moved++
    if (trapped) break
  }
  return moved
}

function hurtByTrap(run: Run, actor: Actor, turn: TurnEffects, power: number) {
  if (actor !== run.player) {
    hurtEnemy(run, actor as Enemy, power, turn, { trap: true })
    return power
  }
  const padding = wornBag(run.player.inventory, run.player.gear)?.trapReduction ?? 0
  const damage = Math.min(Math.max(0, power - padding), Math.max(0, actor.hp - 1))
  actor.hp -= damage
  if (damage) {
    clearParalysis(actor)
    turn.combat.push({ target: fighter(run.player), damage, trap: true })
  }
  return damage
}

function trigger(run: Run, actor: Actor, turn: TurnEffects, cause = '') {
  const trap = run.floor.traps.find(value => same(value, actor))
  if (!trap) return
  const p = run.player
  const player = actor === p
  const at = { x: trap.x, y: trap.y }
  const cell = index(run.floor, at)
  const notify = player || run.floor.visible[cell] === 1
  if (notify) {
    trap.shown = true
    run.floor.known[cell] = 1
    catalogueTrap(turn.home, trap.id)
  }
  const def = traps[trap.id]
  const effect = def.effect
  const passives = player ? stats(p).passives : undefined
  const activation = trapActivationChance(def, turn.tuning)
  const chance = (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) ? trap.debugChance ?? activation : activation
  const result = (outcome: TrapEvent['outcome'], message: string) => {
    if (!notify) return
    const name = player ? 'ミオ' : enemies[(actor as Enemy).id].name
    const event: TrapEvent = { at, id: trap.id, outcome, player, turn: turn.number,
      text: `${cause}${name}が${def.name}を踏んだ。${message}` }
    turn.traps.push(event)
    run.trapHistory = [...(run.trapHistory ?? []).slice(-23), event]
    if (player) run.trapFeedback = event
    say(run, event.text)
  }
  const rolled = roll(run, 100)
  if (rolled >= chance) return result('missed', '不発だった。')
  if (passives?.has('trapward') && rolled >= Math.floor(chance / 2)) {
    return result('blocked', '遺物の罠よけで作動を防いだ。')
  }
  if (passives && (effect === 'sleep' || effect === 'poison') && resistsStatus(passives, effect)) {
    return result('blocked', `遺物の${statusNames[effect]}耐性で効果を防いだ。`)
  }
  switch (def.effect) {
    case 'damage':
    case 'scald': {
      if ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && player && turn.invincible) {
        return result('blocked', '無敵モードでダメージを防いだ。')
      }
      const dry = def.effect === 'scald' && dryShallows(run.floor, at, 1)
      const damage = hurtByTrap(run, actor, turn, def.power)
      return result('activated', (damage ? `発動し、${damage}ダメージを受けた。`
        : p.hp === 1 ? '発動したが、HP1で踏みとどまった。' : '発動したが、ダメージは受けなかった。') +
        (dry ? '近くの浅瀬も乾いた。' : ''))
    }
    case 'sleep':
    case 'poison':
    case 'confuse':
    case 'slow':
      grant(run, actor, def.effect, def.power, turn)
      return result('activated', `発動し、${statusNames[def.effect]}になった（残り${actor.statuses[def.effect]}ターン）。`)
    case 'bounce': {
      if (player && wornBag(p.inventory, p.gear)?.anchor) return result('blocked', '錨殻が吹き飛ばしを防いだ。')
      const direction = player ? directions[p.facing] : offset(p, actor)
      const moved = slideActor(run, actor, direction, def.power, false)
      return result('activated', moved > 0 ? `弾かれて${moved}マス移動した。` : '発動したが、向こう側に空きがなかった。')
    }
    case 'quicken': {
      const nearby = run.floor.enemies.filter(enemy => enemy.hp > 0 && distance(at, enemy) <= 2 && !isNeutralKeeper(run, enemy))
      for (const enemy of nearby) grant(run, enemy, 'haste', def.power, turn)
      return result('activated', nearby.length ? `近くの敵${nearby.length}体が倍速になった。` : '倍速になる敵がいなかった。')
    }
    case 'starlace': {
      const loss = player ? Math.min(def.power, p.stars) : 0
      if (player) p.stars -= loss
      grant(run, actor, 'slow', 2, turn)
      return result('activated', player ? `星力が${loss}減り、鈍足になった。` : '鈍足になった。')
    }
    case 'erode': {
      if (!player) return result('activated', '侵蝕する手荷物がなかった。')
      const eligible = p.inventory.filter(value => items[value.id].kind === 'relic' && !value.eroded && !value.locked && !value.favorite &&
        !Object.values(p.gear).includes(value.uid) && unpaidPrice(run, value.uid) === undefined)
      if (!eligible.length) return result('activated', '侵蝕する遺物がなかった。')
      const value = choose(run, eligible)
      value.eroded = true
      if (!isUnknown(run, value)) value.erosionKnown = true
      return result('activated', `${relicName(run, value)}に侵蝕の気配がした。`)
    }
    case 'coin-spill': {
      const carrier = player ? p : actor as Enemy
      const amount = Math.min(def.power, 'gold' in carrier ? carrier.gold : carrier.stolen)
      if (!amount) return result('activated', '転がる星貨がなかった。')
      if ('gold' in carrier) carrier.gold -= amount
      else carrier.stolen -= amount
      const to = directions.map(dir => add(at, dir)).find(point => canStep(run.floor, at, point) &&
        vacant(run.floor, point) && !run.floor.traps.some(trap => same(trap, point))) ?? at
      run.floor.ground.push({ ...to, gold: amount })
      return result('activated', `星貨${amount}が床に落ちた。拾い直せる。`)
    }
    case 'cloud': {
      const victims = [p, ...run.floor.enemies].filter(value => value.hp > 0 && (same(at, value) || canStep(run.floor, at, value)))
      for (const victim of victims) grant(run, victim, 'poison', def.power, turn)
      return result('activated', '足元と隣のマスに毒の霧が広がった。')
    }
    case 'exchange': {
      if (wornBag(p.inventory, p.gear)?.anchor) return result('blocked', '錨殻が位置の入れ替えを防いだ。')
      const other = player ? run.floor.enemies.find(enemy => enemy.awake && canStep(run.floor, at, enemy) && !isNeutralKeeper(run, enemy)) :
        canStep(run.floor, at, p) ? p : undefined
      if (!other) return result('activated', '入れ替わる相手が近くにいなかった。')
      Object.assign(actor, { x: other.x, y: other.y })
      Object.assign(other, at)
      return result('activated', 'ミオと隣の敵の位置を入れ替えた。')
    }
    case 'wellspring': {
      const { floor } = run
      const adjacent = directions.filter(dir => dir.x === 0 || dir.y === 0).map(dir => add(at, dir))
      const protectedPoints = [floor.start, floor.exit, ...(floor.gate ? [floor.gate] : []), ...floor.chests]
      for (const point of adjacent) if (walkable(floor, point) && !protectedPoints.some(value => same(value, point))) {
        floor.tiles[index(floor, point)] = shallowWater
      }
      return result('activated', '水が湧き、周囲の歩ける床に浅瀬ができた。')
    }
    case 'pit':
      if (!player) {
        const damage = hurtByTrap(run, actor, turn, def.power)
        return result('activated', `落星の穴で${damage}ダメージを受けた。`)
      }
      if (finalFloor(run.dungeon, run.depth) || run.depth >= dungeonDepthLimit(run.dungeon) ||
        !Number.isSafeInteger(run.depth + 1) || shopBlocksReturn(run) || shopDebt(run)) {
        return result('blocked', '底の星格子が落下を防いだ。')
      }
      turn.pitfall = true
      return result('activated', '足場が崩れ、ひとつ下の階へ落ちた。')
    case 'warp':
      warp(run, actor)
      return result('activated', same(at, actor) ? '発動したが、転移先がなかった。' : '発動し、別の場所へ転移した。')
    case 'drain': {
      if (!player) {
        grant(run, actor, 'slow', 4, turn)
        return result('activated', `発動し、鈍足になった（残り${actor.statuses.slow}ターン）。`)
      }
      const loss = Math.min(p.stars, def.power)
      p.stars -= loss
      return result('activated', `発動し、星力が${loss}減った。`)
    }
    case 'rust': {
      if (!player) {
        grant(run, actor, 'slow', 3, turn)
        return result('activated', '錆がまとわりつき、鈍足になった。')
      }
      const worn = p.inventory.filter(value => Object.values(p.gear).includes(value.uid) &&
        items[value.id].kind === 'relic' && value.upgrade > forgeRules.minUpgrade)
      if (!worn.length) return result('activated', '劣化する装備がなかった。')
      const target = choose(run, worn)
      target.upgrade = Math.max(forgeRules.minUpgrade, target.upgrade - def.power)
      return result('activated', `発動し、${relicName(run, target)}が劣化した。`)
    }
    case 'summon': {
      const pool = enemyPool(run, turn.tuning.enemies.weights)
      const places = run.floor.rooms.flatMap(room => Array.from({ length: room.w * room.h }, (_, n) =>
        ({ x: room.x + n % room.w, y: room.y + Math.floor(n / room.w) })))
        .filter(at => distance(at, p) >= 3 && distance(at, actor) <= 5 && vacant(run.floor, at) &&
          (!run.floor.shop || !inRoom(run.floor.shop.room, at)))
      if (!pool.length || !places.length) return result('activated', '呼び寄せられる魔物がいなかった。')
      for (let i = 0; i < def.power && places.length; i++) {
        const at = places.splice(roll(run, places.length), 1)[0]
        run.floor.enemies.push(spawnEnemy(run, at, weighted(run, pool).id))
      }
      return result('activated', '鐘に引き寄せられた魔物が現れた。')
    }
    case 'scatter': {
      if (!player) {
        grant(run, actor, 'slow', 2, turn)
        return result('activated', '足元を取られ、鈍足になった。')
      }
      const packed = p.inventory.filter(value => !value.locked && !Object.values(p.gear).includes(value.uid) &&
        unpaidPrice(run, value.uid) === undefined)
      const places = directions.map(dir => add(p, dir)).filter(at => canStep(run.floor, p, at) &&
        vacant(run.floor, at) && !run.floor.ground.some(pile => same(pile, at)))
      if (!packed.length || !places.length) return result('activated', '周囲に散らばる道具はなかった。')
      for (let i = 0; i < def.power && packed.length && places.length; i++) {
        const [value] = packed.splice(roll(run, packed.length), 1)
        const [at] = places.splice(roll(run, places.length), 1)
        takeAway(run, value.uid)
        run.floor.ground.push({ ...at, item: value })
      }
      return result('activated', '手荷物が周囲に散らばった。')
    }
  }
}

function reveal(run: Run, all: boolean, radius = 1): void {
  if (all) run.floor.known.fill(1)
  if (openSecret(run.floor, run.player, all ? 100 : radius === 1 ? 1 : Math.min(radius, 2))) {
    say(run, '星の刻印が輝き、隠し部屋が開いた。')
    sight(run.floor, run.player)
  }
  for (const trap of run.floor.traps) {
    if (!trap.shown && (all || distance(trap, run.player) <= radius)) {
      trap.shown = true
      say(run, traps[trap.id].name + 'を見つけた。')
    }
  }
}

function face(run: Run, direction: Point) {
  const n = directions.findIndex(dir => same(dir, direction))
  if (n >= 0) run.player.facing = n
}

const seen = (run: Run, p: Point) => run.floor.visible[index(run.floor, p)] === 1
function targetEnemy(run: Run, uid: number | undefined) {
  return run.floor.enemies.find(enemy => enemy.uid === uid && enemyVisible(run, enemy))
}

export function meleeTarget(run: Run, focus?: number): Enemy | undefined {
  const { floor, player } = run
  const adjacent = floor.enemies.filter(enemy => enemy.hp > 0 && canStep(floor, player, enemy))
  const front = add(player, directions[player.facing])
  return adjacent.find(enemy => enemy.uid === focus)
    ?? adjacent.find(enemy => same(enemy, front) && !isNeutralKeeper(run, enemy))
    ?? directions.map(direction => add(player, direction))
      .map(point => adjacent.find(enemy => same(enemy, point) && !isNeutralKeeper(run, enemy))).find(Boolean)
}

function ray(run: Run, dir: Point, reach: number) {
  let point: Point = run.player
  for (let step = 0; step < reach; step++) {
    const to = add(point, dir)
    if (!canStep(run.floor, point, to) || closedChest(run.floor, to)) break
    point = to
    const enemy = run.floor.enemies.find(value => same(value, to))
    if (enemy) return { point, enemy }
  }
  return { point, enemy: undefined }
}

export function canShoveTarget(run: Run, enemy: Enemy, pull = false) {
  return enemy.hp > 0 && !isNeutralKeeper(run, enemy) && enemyVisible(run, enemy) && (pull
    ? ray(run, offset(run.player, enemy), 4).enemy === enemy
    : canStep(run.floor, run.player, enemy))
}

function stairDirection(run: Run) {
  const { x, y } = offset(run.player, run.floor.exit)
  const direction = (y < 0 ? '北' : y > 0 ? '南' : '') + (x < 0 ? '西' : x > 0 ? '東' : '')
  const target = finalFloor(run.dungeon, run.depth) ? '踏破門' : '階段'
  return direction ? `${target}は${direction}、${distance(run.player, run.floor.exit)}マス先。` : `${target}は足元にある。`
}

function revealStairsOnArrival(run: Run) {
  if (equippedResonances(run.player.inventory, run.player.gear, run).some(({ effect }) => effect.kind === 'entry-trace')) {
    say(run, stairDirection(run))
  }
}

function waterCover(run: Run) {
  const p = run.player
  if (!shallowAt(run.floor, p)) return 0
  return equippedResonances(p.inventory, p.gear, run).reduce((best, { effect }) =>
    effect.kind === 'water-cover' ? Math.max(best, effect.defense) : best, 0)
}

function special(run: Run, effect: Effect, turn: TurnEffects, uid?: number, upgradeSlot?: Slot, supply = false): boolean {
  const p = run.player
  const bag = supply ? wornBag(p.inventory, p.gear) : undefined
  switch (effect.type) {
    case 'mix': {
      let applied = false
      for (const part of effect.effects) applied = special(run, part, turn, uid, upgradeSlot, supply) || applied
      return applied
    }
    case 'heal':
    case 'dawn-heal': {
      const dawn = effect.type === 'dawn-heal'
      heal(run, effect.power * (dawn && (p.statuses.poison || p.statuses.confuse || p.statuses.slow) ? 2 : 1) + (bag?.salveBonus ?? 0))
      if (dawn) delete p.statuses.poison
      if (supply && equippedResonances(p.inventory, p.gear, run).some(({ effect }) => effect.kind === 'salve-cure')) {
        delete p.statuses.poison
        delete p.statuses.confuse
        delete p.statuses.slow
      }
      return true
    }
    case 'food':
    case 'feast':
      if (effect.type === 'feast') p.maxStars += 10
      p.stars = Math.min(p.maxStars, p.stars + effect.power + (bag?.mealBonus ?? 0))
      if (equippedResonances(p.inventory, p.gear, run).some(recipe => recipe.effect.kind === 'food-cure')) {
        delete p.statuses.poison
        delete p.statuses.slow
      }
      return true
    case 'cure': p.statuses = {}; delete p.fearOf; return true
    case 'blood-haste':
      if (p.hp <= 4) return false
      p.hp -= 4
      grant(run, p, 'haste', effect.power, turn)
      say(run, '独楽がHPを4消費した。')
      return true
    case 'appraise-pack': {
      const unknown = p.inventory.filter(value => isUnknown(run, value) && unpaidPrice(run, value.uid) === undefined).slice(0, effect.power)
      for (const value of unknown) {
        revealRelic(run, value)
        say(run, `${items[value.id].name}と判明した。`)
      }
      return unknown.length > 0
    }
    case 'purge-worn':
    case 'restore-worn': {
      const purging = effect.type === 'purge-worn'
      const gear = slots.map(slot => p.inventory.find(value => value.uid === p.gear[slot])).filter(value => value !== undefined)
      const target = gear.find(value => items[value.id].kind === 'relic' && unpaidPrice(run, value.uid) === undefined &&
        (purging ? knownErosion(value) : value.upgrade < 0))
      if (!target) return false
      if (purging) delete target.eroded
      else target.upgrade = 0
      say(run, `${relicName(run, target)}${purging ? 'の侵蝕が解けた。' : 'の強化値が＋0に戻った。'}`)
      return true
    }
    case 'snuff': {
      const affected = run.floor.enemies.filter(enemy => distance(p, enemy) <= 3 && seen(run, enemy) &&
        (enemy.statuses.haste || enemy.statuses.regen))
      for (const enemy of affected) {
        delete enemy.statuses.haste
        delete enemy.statuses.regen
      }
      if (affected.length) say(run, `敵${affected.length}体の倍速と再生を解いた。`)
      return affected.length > 0
    }
    case 'warp': warp(run, p); return true
    case 'guard': p.guard = effect.power; return true
    case 'reveal': reveal(run, true); return true
    case 'reveal-local': reveal(run, false, effect.power); return true
    case 'disarm': {
      const disarmed = new Set(run.floor.traps.filter(trap => trap.shown && distance(p, trap) <= 2 &&
        run.floor.visible[index(run.floor, trap)] === 1).slice(0, effect.power))
      if (!disarmed.size) return false
      run.floor.traps = run.floor.traps.filter(trap => !disarmed.has(trap))
      say(run, `消し波の青墨で罠を${disarmed.size}つ消した。`)
      return true
    }
    case 'shove': {
      const enemy = targetEnemy(run, uid)
      if (!enemy || !canShoveTarget(run, enemy, effect.pull)) return false
      const direction = effect.pull ? offset(enemy, p) : offset(p, enemy)
      if (!slideActor(run, enemy, direction, effect.power, true)) return false
      say(run, `${enemies[enemy.id].name}を${effect.pull ? '引き寄せた。' : '吹き飛ばした。'}`)
      trigger(run, enemy, turn, '押し流されて')
      return true
    }
    case 'trace': say(run, stairDirection(run)); return true
    case 'dry':
      if (!dryShallows(run.floor, p, effect.power)) return false
      say(run, '灯塩で周囲の浅瀬が乾いた。')
      return true
    case 'upgrade': {
      const wielded = upgradeSlot ? p.inventory.find(value => value.uid === p.gear[upgradeSlot]) : undefined
      if (!wielded || items[wielded.id].kind !== 'relic' || wielded.upgrade >= forgeRules.maxUpgrade) return false
      wielded.upgrade++
      return true
    }
    case 'status': {
      if (effect.target === 'self') grant(run, p, effect.status, effect.power, turn)
      else if (effect.target === 'area') {
        for (const enemy of run.floor.enemies) if (seen(run, enemy) && distance(p, enemy) <= 3) grant(run, enemy, effect.status, effect.power, turn)
      } else {
        const enemy = targetEnemy(run, uid) ?? (uid === undefined ? meleeTarget(run) : undefined)
        if (!enemy || !canStep(run.floor, p, enemy)) return false
        face(run, offset(p, enemy))
        grant(run, enemy, effect.status, effect.power, turn)
      }
      return true
    }
    case 'sweep':
      for (const enemy of [...run.floor.enemies]) if (canStep(run.floor, p, enemy)) hurtEnemy(run, enemy, effect.power, turn, { attacker: fighter(p) })
      return true
    case 'strike':
    case 'drain': {
      const enemy = targetEnemy(run, uid)
      if (!enemy || !canStep(run.floor, p, enemy)) return false
      face(run, offset(p, enemy))
      hurtEnemy(run, enemy, effect.power, turn, { attacker: fighter(p) })
      if (effect.type === 'drain') heal(run, Math.ceil(effect.power / 2))
      return true
    }
    default: return false
  }
}

function canRemove(run: Run, uid: number, replacement?: Item) {
  if (bound(run.player.gear, run.player.inventory.find(value => value.uid === uid))) return false
  const inventory = run.player.inventory.filter(value => value.uid !== uid)
  if (replacement) inventory.push(replacement)
  const gear = { ...run.player.gear }
  removeGear({ gear }, uid)
  return usedSlots(inventory) <= capacity(inventory, gear)
}

function takeAway(run: Run, uid: number) {
  run.player.inventory = run.player.inventory.filter(value => value.uid !== uid)
  removeGear(run.player, uid)
}

function playerAct(profile: Profile, run: Run, action: Action, turn: TurnEffects): boolean {
  const { player: p, floor } = run
  const { combat } = turn
  if (action.type === 'attune') {
    const special = floor.special
    if (!special || special.spent || !same(p, floor.start)) return false
    if (special.id === 'spring' && p.stars < p.maxStars) {
      p.stars = Math.min(p.maxStars, p.stars + turn.tuning.special.starRecovery)
      say(run, '星力の泉で星力を補った。')
    } else if (special.id === 'rest' && p.hp < p.maxHp) {
      heal(run, turn.tuning.special.restRecovery)
      say(run, '凪の光で傷が癒えた。')
    } else return false
    special.spent = true
    return true
  }
  if (action.type === 'shop-pay' || action.type === 'shop-sell') {
    const before = p.gold
    if (!(action.type === 'shop-pay' ? settleDungeonShop(run) : sellInDungeon(profile.home, run, action.uid))) return false
    say(run, action.type === 'shop-pay' ? `星貨 ${before - p.gold} で精算した。` : `品を売って星貨 ${p.gold - before} を得た。`)
    return true
  }
  if (action.type === 'forge') {
    const request = action.request
    if ([request.base, 'material' in request ? request.material : undefined, 'tool' in request ? request.tool : undefined]
      .some(uid => uid !== undefined && unpaidPrice(run, uid) !== undefined)) return false
    const base = p.inventory.find(value => value.uid === request.base)
    if (!applyForge(profile, request)) return false
    const result = p.inventory.find(value => value.uid === request.base)
    if (base && result && base.id !== result.id) say(run, `特殊合成で${items[result.id].name}が生まれた。`)
    else say(run, request.type === 'expand' ? '遺物の継承枠を広げた。' : '遺物を合成した。')
    return true
  }
  if (action.type === 'move') {
    if (!canStep(floor, p, action.to) || occupied(floor, action.to) || closedChest(floor, action.to) || !canApproach(run, p, action.to)) return false
    let to = action.to
    if (p.statuses.confuse) {
      const options = directions.map(dir => add(p, dir)).filter(point => canStep(floor, p, point) &&
        !occupied(floor, point) && !closedChest(floor, point) && canApproach(run, p, point))
      if (!options.length) return false
      to = choose(run, options)
    }
    face(run, offset(p, to))
    Object.assign(p, to)
    if (shallowAt(floor, to)) {
      catalogueTerrain(profile.home, 'shallows')
      const equipped = p.inventory.find(value => value.uid === p.gear.bag)
      const bag = equipped && items[equipped.id]
      const floating = bag?.kind === 'bag' && bag.floatLimit !== undefined && p.inventory.length <= bag.floatLimit
      const waterCost = floor.special?.id === 'tidepool' ? turn.tuning.special.tideCost : turn.tuning.terrain.waterCost
      if (p.stars > 0 && waterCost && !floating && !stats(p).passives.has('wade')) {
        const loss = Math.min(p.stars, waterCost)
        p.stars -= loss
        say(run, `浅瀬で星力が ${loss} 減った。`)
      }
    }
    trigger(run, p, turn, p.statuses.confuse ? '混乱して' : '')
    return true
  }
  if (action.type === 'attack') {
    const enemy = meleeTarget(run, action.target)
    reveal(run, false)
    if (!enemy) {
      say(run, 'ミオは素振りした。')
      return true
    }
    face(run, offset(p, enemy))
    if (isNeutralKeeper(run, enemy) && raiseAlarm(run)) say(run, '店主を攻撃した。追徴の衛兵が現れた。')
    const { attack, passives } = stats(p)
    const def = enemies[enemy.id]
    if (roll(run, 100) < balance.accuracy) {
      const critical = roll(run, 100) < balance.critical + (passives.has('keen') ? 15 : 0)
      if (critical) say(run, '会心の一撃！')
      const weakness = (def.trait === 'support' || def.trait === 'reef') && passives.has('sever') ? tideEnemyRules.support.weakness : 0
      const power = Math.max(1, attack - weakened(def.defense, enemy) + roll(run, 3) - 1 + weakness + tacticBonus(run, enemy, 'melee')) * (critical ? 2 : 1)
      hurtEnemy(run, enemy, power, turn, { attacker: fighter(p), melee: true, critical })
      const weapon = p.inventory.find(value => value.uid === p.gear.attack)
      const heldDef = weapon && items[weapon.id]
      if (heldDef?.kind === 'relic' && heldDef.strikeStars) {
        p.stars = Math.max(0, p.stars - heldDef.strikeStars)
        say(run, `${heldDef.name}が星力を使った。`)
      }
      if (def.trait === 'riposte' && enemy.hp > 0 && !inactiveTurns(enemy) && !enemy.statuses.confuse && !enemy.statuses.slow && !enemy.statuses.seal &&
        (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible)) {
        const damage = Math.min(2, p.hp - 1)
        if (damage > 0) {
          p.hp -= damage
          clearParalysis(p)
          combat.push({ attacker: fighter(enemy), target: fighter(p), damage, melee: true })
          say(run, `${def.name}が打撃を返した。${damage}ダメージ。`)
        }
      }
      for (const { effect, name } of equippedResonances(p.inventory, p.gear, run)) {
        if (enemy.hp <= 0) break
        if ((effect.kind !== 'echo' && effect.kind !== 'slow') || (run.turn + 1) % effect.every !== 0) continue
        say(run, `${name}が響いた。`)
        if (effect.kind === 'echo') {
          hurtEnemy(run, enemy, Math.max(1, Math.floor(power * effect.percent / 100)), turn, { attacker: fighter(p), melee: true })
        } else grant(run, enemy, 'slow', effect.turns, turn)
      }
    } else {
      combat.push({ attacker: fighter(p), target: fighter(enemy), damage: 0, melee: true })
      say(run, '攻撃は外れた。')
    }
    return true
  }
  if (action.type === 'wait') return true
  if (action.type === 'descend') {
    if (!same(p, floor.exit) || shopDebt(run) || sealClosed(run)) return false
    catalogueTerrain(profile.home, 'stairs')
    if (finalFloor(run.dungeon, run.depth)) {
      run.turn++
      finish(profile, run, 'clear')
    } else {
      if (run.depth >= dungeonDepthLimit(run.dungeon)) return false
      const escaped = shopWanted(run)
      run.depth++
      run.turn++
      enterFloor(run)
      recordSpecialFloor(profile)
      revealStairsOnArrival(run)
      if (escaped) say(run, '下の階へ逃げ切った。')
    }
    return true
  }
  if (action.type === 'gate') {
    const limit = returnSlots(run)
    if (shopBlocksReturn(run) || !floor.gate || !same(p, floor.gate) || limit === undefined ||
      action.chosen.length > limit || new Set(action.chosen).size !== action.chosen.length ||
      p.inventory.some(value => bound(p.gear, value) && !action.chosen.includes(value.uid)) ||
      action.chosen.some(uid => !p.inventory.some(value => value.uid === uid))) return false
    catalogueTerrain(profile.home, 'gate')
    run.turn++
    finish(profile, run, 'return', action.chosen)
    return true
  }
  if (action.type === 'open') {
    const chest = floor.chests.find(value => same(value, action.at))
    if (!chest || !canStep(floor, p, chest)) return false
    catalogueTerrain(profile.home, 'chest')
    floor.chests = floor.chests.filter(value => value !== chest)
    floor.ground.push({ x: chest.x, y: chest.y, item: chest.item })
    say(run, `宝箱に ${relicName(run, chest.item)} が入っていた。`)
    return true
  }
  const onGround = floor.ground.find(value => same(value, p) && value.item)
  const gold = floor.ground.filter(value => same(value, p) && value.gold)
  if (action.type === 'pick') {
    if (!onGround && !gold.length) return false
    const fits = onGround && usedSlots([...p.inventory, onGround.item!]) <= capacity(p.inventory, p.gear)
    if (!fits && !gold.length) return false
    if (onGround && fits) {
      p.inventory.push(onGround.item!)
      floor.ground = floor.ground.filter(value => value !== onGround)
      say(run, relicName(run, onGround.item!) + 'を拾った。')
    }
    if (gold.length) {
      const total = gold.reduce((sum, value) => sum + value.gold!, 0)
      p.gold += total
      floor.ground = floor.ground.filter(value => !gold.includes(value))
      say(run, `星貨を ${total} 拾った。`)
    }
    return true
  }
  if (action.type === 'unequip' || action.type === 'equip') {
    if (action.type === 'equip' && unpaidPrice(run, action.uid) !== undefined) return false
    const gear = changeGear(p.inventory, p.gear, action.type === 'equip' ? action.uid : undefined, action.slot)
    if (!gear || gear[action.slot] === p.gear[action.slot]) return false
    p.gear = gear
    const worn = action.type === 'equip' ? p.inventory.find(value => value.uid === action.uid) : undefined
    if (worn) {
      const unknown = isUnknown(run, worn)
      revealRelic(run, worn)
      catalogueItem(profile.home, worn, run, 'used')
      say(run, unknown ? `${items[worn.id].name}だと分かった。` : '装備を替えた。')
      if (worn.eroded) say(run, '侵蝕されていて装備が外れない。')
    } else say(run, '装備を外した。')
    return true
  }
  if (!('uid' in action)) return false
  const held = p.inventory.find(value => value.uid === action.uid)
  if (!held) return false
  if (unpaidPrice(run, held.uid) !== undefined && action.type !== 'drop' && action.type !== 'swap') return false
  const def = items[held.id]
  if (action.type === 'appraise' || action.type === 'cleanse') {
    const target = p.inventory.find(value => value.uid === action.itemTarget)
    if (!target || items[target.id].kind !== 'relic' || unpaidPrice(run, target.uid) !== undefined) return false
    if (action.type === 'appraise') {
      if (held.id !== relicRules.appraisal || (!isUnknown(run, target) && target.erosionKnown)) return false
      revealRelic(run, target)
      say(run, `${items[target.id].name}と判明。侵蝕${target.eroded ? 'あり' : 'なし'}。`)
    } else {
      if (held.id !== relicRules.purification || !knownErosion(target) || isUnknown(run, target)) return false
      delete target.eroded
      say(run, `${items[target.id].name}の侵蝕が解けた。`)
    }
    takeAway(run, held.uid)
    catalogueItem(profile.home, held, run, 'used')
    return true
  }
  if (action.type === 'drop' || action.type === 'swap') {
    if (held.locked || (action.type === 'swap' && !onGround) || !canRemove(run, held.uid, action.type === 'swap' ? onGround?.item : undefined)) return false
    takeAway(run, held.uid)
    if (action.type === 'swap') {
      p.inventory.push(onGround!.item!)
      onGround!.item = held
    } else {
      floor.ground.push({ x: p.x, y: p.y, item: held })
    }
    say(run, action.type === 'swap' ? `足元の${relicName(run, p.inventory.at(-1)!)}と交換した。` : relicName(run, held) + 'を置いた。')
    return true
  }
  if (action.type === 'use') {
    if (def.kind === 'bag' || def.effect.type === 'shot') return false
    if (def.kind === 'relic' && p.statuses.seal) return false
    if (def.effect.type === 'return' && shopBlocksReturn(run)) return false
    const blind = isUnknown(run, held)
    if (blind) {
      revealRelic(run, held)
      say(run, `${def.name}と判明。侵蝕${held.eroded ? 'あり' : 'なし'}。`)
    }
    const cannotActivate = def.kind === 'relic' && (held.upgrade < 0 ||
      (held.upgrade === 0 && (held.locked || bound(p.gear, held))))
    const target = blind ? meleeTarget(run, action.target)?.uid : action.target
    if (cannotActivate || (def.effect.type !== 'return' && !special(run, def.effect, turn, target, action.upgradeSlot, def.kind === 'supply'))) return blind
    catalogueItem(profile.home, held, run, 'used')
    if (def.effect.type === 'return') {
      takeAway(run, held.uid)
      run.turn++
      finish(profile, run, 'return')
      return true
    }
    say(run, def.name + (def.kind === 'relic' ? 'を発動した。' : 'を使った。'))
    if (def.kind === 'relic' && held.upgrade > 0) held.upgrade--
    else {
      takeAway(run, held.uid)
      if (def.kind === 'relic') say(run, def.name + 'は星屑になった。')
    }
    return true
  }
  if (action.type === 'throw' || action.type === 'shot') {
    if (!directions.some(value => same(value, action.direction))) return false
    if (action.type === 'throw' && (held.locked || !canRemove(run, held.uid))) return false
    if (action.type === 'shot' && (def.kind !== 'supply' || def.effect.type !== 'shot' || held.charges < 1)) return false
    catalogueItem(profile.home, held, run, 'used')
    face(run, action.direction)
    const { point, enemy } = ray(run, action.direction, 8)
    if (action.type === 'shot' && def.kind === 'supply' && def.effect.type === 'shot') {
      held.charges--
      if (!held.charges) takeAway(run, held.uid)
      if (enemy) {
        const modifiers = equippedResonances(p.inventory, p.gear, run)
        const bonus = modifiers.reduce((total, { effect }) =>
          total + (effect.kind === 'long-shot' && distance(p, enemy) >= effect.distance ? effect.damage : 0), 0)
        const power = def.effect.power + (stats(p).passives.has('focus') ? 4 : 0) + bonus + tacticBonus(run, enemy, 'shot')
        const shielded = enemies[enemy.id].trait === 'mirror-shell' && !inactiveTurns(enemy) && !enemy.statuses.confuse && !enemy.statuses.seal
        if (shielded) say(run, '月鏡の盾が星弾を逸らした。')
        hurtEnemy(run, enemy, shielded ? Math.max(1, Math.floor(power / 2)) : power, turn, { attacker: fighter(p) })
        if (def.effect.status && enemy.hp > 0) grant(run, enemy, def.effect.status, 5, turn)
        if (def.effect.push && enemy.hp > 0 && slideActor(run, enemy, offset(p, enemy), def.effect.push, true)) {
          trigger(run, enemy, turn, '星弾に押されて')
        }
        if (enemy.hp > 0) for (const { effect } of modifiers) {
          if (effect.kind === 'shot-slow' && turn.number % effect.every === 0) grant(run, enemy, 'slow', effect.turns, turn)
        }
      } else say(run, '星弾は闇に消えた。')
    } else {
      takeAway(run, held.uid)
      const medicine = def.kind === 'supply' && (def.effect.type === 'mix' ? def.effect.effects : [def.effect])
      const heal = medicine && medicine.find(effect => effect.type === 'heal' || effect.type === 'dawn-heal')
      if (!enemy || roll(run, 100) >= 92) {
        floor.ground.push({ ...point, item: held })
        say(run, relicName(run, held) + 'が床に落ちた。')
      } else if (def.kind === 'supply' && def.onThrow) {
        const { damage, status, turns } = def.onThrow
        hurtEnemy(run, enemy, damage + tacticBonus(run, enemy, 'throw'), turn, { attacker: fighter(p) })
        if (enemy.hp > 0) grant(run, enemy, status, turns, turn)
      } else if (heal && (heal.type === 'heal' || heal.type === 'dawn-heal')) {
        if (enemies[enemy.id].trait === 'undead') hurtEnemy(run, enemy, heal.power, turn, { attacker: fighter(p) })
        else {
          enemy.hp = Math.min(enemies[enemy.id].hp, enemy.hp + heal.power)
          say(run, enemies[enemy.id].name + 'のHPが回復した。')
        }
      } else if (def.kind === 'supply' && (def.effect.type === 'appraise' || def.effect.type === 'cleanse' ||
        (!def.atlas && [7, 8, 9, 10, 11].includes(def.art)))) {
        say(run, '星符は光になって消えた。')
      } else {
        hurtEnemy(run, enemy, (def.kind === 'relic' ? def.attack + 4 : 3) + (stats(p).passives.has('hurl') ? 6 : 0) + tacticBonus(run, enemy, 'throw'),
          turn, { attacker: fighter(p) })
      }
    }
    return true
  }
  return false
}

function bossTurn(run: Run, enemy: Enemy, close: boolean, turn: TurnEffects): boolean {
  const encounter = run.floor.boss
  if (!encounter || encounter.uid !== enemy.uid) return false
  if (encounter.lastAction === run.floorTurn) return true
  encounter.lastAction = run.floorTurn
  const def = enemies[enemy.id]
  const rule = bosses[encounter.id]
  const attack = encounter.attack
  const p = run.player
  if (enemy.statuses.seal || enemy.statuses.darkness) {
    delete encounter.attack
    return false
  }
  if (attack) {
    if (run.floorTurn < attack.due) return true
    delete encounter.attack
    encounter.ready = run.floorTurn + rule.recoveryTurns
    const spec = bossMoves[attack.move]
    const hit = inBossDanger(p, attack)
    if (hit && (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible)) {
      const damage = Math.max(1, weakened(spec.power, enemy) - stats(p).defense)
      p.hp -= damage
      clearParalysis(p)
      turn.combat.push({ attacker: fighter(enemy), target: fighter(p), damage })
      say(run, `${spec.name}で ${damage} ダメージ。`)
      if (p.hp <= 0) run.fall = `enemy:${enemy.id}`
      else {
        if ('status' in spec) grant(run, p, spec.status, 3, turn)
        if ('drain' in spec) { p.stars = Math.max(0, p.stars - spec.drain); say(run, '光の裂け目に星力を吸われた。') }
      }
    } else {
      turn.combat.push({ attacker: fighter(enemy), target: fighter(p), damage: 0 })
      say(run, hit ? '無敵モードで攻撃を防いだ。' : `${spec.name}を回避した。`)
    }
    return true
  }
  if (run.floorTurn >= encounter.ready) {
    const move = rule.pattern[enemy.hp > def.hp * rule.hpThreshold ? 0 : 1]
    const spec = bossMoves[move]
    const center = 'fromBoss' in spec && spec.fromBoss ? enemy : p
    encounter.attack = { move, center: { x: center.x, y: center.y }, due: run.floorTurn + spec.warningTurns }
    say(run, `${def.name}が${spec.name}を溜めている。光る床から離れよう。`)
    return true
  }
  if (distance(enemy, p) <= rule.retreatRange && !enemy.statuses.slow) {
    const away = directions.map(dir => add(enemy, dir)).filter(at => !same(at, p) &&
      canStep(run.floor, enemy, at) && vacant(run.floor, at) && distance(at, p) > distance(enemy, p))
    if (away.length) {
      Object.assign(enemy, away[0])
      trigger(run, enemy, turn)
      return true
    }
  }
  if (!close && 'advance' in rule && rule.advance && !enemy.statuses.slow) {
    const floor = run.floor
    const next = route(floor, enemy, p, to => same(to, p) || vacant(floor, to))[0]
    if (next && !same(next, p)) {
      Object.assign(enemy, next)
      trigger(run, enemy, turn)
    }
  }
  return !close
}

const waterGuard = (run: Run, enemy: Enemy) =>
  enemies[enemy.id].trait === 'weft' && !enemy.statuses.slow && !enemy.statuses.seal && !inactiveTurns(enemy) && shallowAt(run.floor, enemy)

function enemyTurn(run: Run, enemy: Enemy, still: boolean, turn: TurnEffects) {
  if (isNeutralKeeper(run, enemy)) return
  const { combat } = turn
  const { floor, player: p } = run
  const def = enemies[enemy.id]
  const trait = enemy.statuses.seal ? undefined : def.trait
  if (inactiveTurns(enemy) || (enemy.statuses.slow && run.floorTurn % 2)) return
  const close = canStep(floor, enemy, p)
  if (!enemy.awake) {
    if (!close) return
    enemy.awake = true
    say(run, '宝箱が動いた！')
    return
  }
  if (enemy.statuses.fear && distance(enemy, p) <= 5) {
    if (floor.boss?.uid === enemy.uid) delete floor.boss.attack
    const retreat = directions.map(dir => add(enemy, dir)).find(to => canStep(floor, enemy, to) && vacant(floor, to) &&
      distance(to, p) > distance(enemy, p))
    if (retreat) { Object.assign(enemy, retreat); trigger(run, enemy, turn) }
    return
  }
  if (enemy.statuses.confuse || enemy.statuses.delirium) {
    if (run.floor.boss?.uid === enemy.uid) delete run.floor.boss.attack
    const to = add(enemy, choose(run, directions))
    if (!canStep(floor, enemy, to) || same(to, p) || closedChest(floor, to)) return
    const other = floor.enemies.find(value => same(value, to))
    if (other) hurtEnemy(run, other, Math.max(1, weakened(def.attack, enemy) - weakened(enemies[other.id].defense, other)), turn, { attacker: fighter(enemy), melee: true })
    else {
      Object.assign(enemy, to)
      trigger(run, enemy, turn)
    }
    return
  }
  if (bossTurn(run, enemy, close, turn)) return
  if (enemy.statuses.darkness && !close) return
  if ((trait === 'weft' || trait === 'swim') && !shallowAt(floor, enemy) && !enemy.statuses.slow && seen(run, enemy)) {
    const water = directions.map(dir => add(enemy, dir)).find(to => !same(p, to) &&
      canStep(floor, enemy, to) && vacant(floor, to) && shallowAt(floor, to))
    if (water) {
      Object.assign(enemy, water)
      return
    }
  }
  if (trait === 'weaver' && seen(run, enemy) && run.floorTurn % tideEnemyRules.weaver.every === 0) {
    const ally = floor.enemies.find(ally => ally !== enemy && ally.awake && !ally.statuses.haste && !ally.statuses.sleep &&
      distance(ally, enemy) <= tideEnemyRules.weaver.reach && !isNeutralKeeper(run, ally) && !Object.hasOwn(bosses, ally.id))
    if (ally) {
      grant(run, ally, 'haste', tideEnemyRules.weaver.haste, turn)
      say(run, `${def.name}が${enemies[ally.id].name}に速さの糸を渡した。`)
      return
    }
  }
  const healing = trait === 'support' ? tideEnemyRules.support : trait === 'reef' ? tideEnemyRules.reef : undefined
  if (healing && seen(run, enemy) && run.floorTurn % healing.every === 0) {
    const room = floor.rooms.find(value => inRoom(value, enemy))
    const ally = room && floor.enemies.find(value => value !== enemy && value.hp > 0 && inRoom(room, value) &&
      distance(enemy, value) <= tideEnemyRules.support.reach && !isNeutralKeeper(run, value) &&
      value.uid !== floor.boss?.uid && value.hp < enemies[value.id].hp && (trait !== 'reef' || shallowAt(floor, value)))
    if (ally) {
      const recovered = Math.min(healing.heal, enemies[ally.id].hp - ally.hp)
      ally.hp += recovered
      say(run, `${def.name}が${enemies[ally.id].name}のHPを ${recovered} 回復した。`)
      return
    }
  }
  if (!close && (trait === 'ranged' || trait === 'ranged-slow') && run.floorTurn % tideEnemyRules.ranged.every === 0 && seen(run, enemy) &&
    ray(run, offset(p, enemy), tideEnemyRules.ranged.reach).enemy === enemy) {
    const { defense, passives } = stats(p)
    const power = Math.max(1, weakened(def.attack, enemy) - defense - (passives.has('deflect') ? tideEnemyRules.ranged.ward : 0) - tacticBonus(run, enemy, 'guard') - waterCover(run))
    if (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible) {
      p.hp -= power
      clearParalysis(p)
      combat.push({ attacker: fighter(enemy), target: fighter(p), damage: power })
      say(run, `${def.name}の${trait === 'ranged-slow' ? '冷気' : '飛び針'}で ${power} ダメージ。`)
      if (p.hp <= 0) run.fall = `enemy:${enemy.id}`
      else if (trait === 'ranged-slow') grant(run, p, 'slow', 3, turn)
    }
    return
  }
  if (enemy.stolen > 0 || enemy.stolenItem) {
    const retreat = directions.map(dir => add(enemy, dir)).filter(to => canStep(floor, enemy, to) &&
      vacant(floor, to) && !same(to, p)).sort((a, b) => distance(b, p) - distance(a, p))[0]
    if (retreat) {
      Object.assign(enemy, retreat)
      trigger(run, enemy, turn)
    }
    return
  }
  if (close) {
    const { defense, passives } = stats(p)
    const power = Math.max(1, weakened(def.attack, enemy) - defense - (still && passives.has('shell') ? 2 : 0) + roll(run, 3) - 1 - tacticBonus(run, enemy, 'guard') - waterCover(run))
    if (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible) {
      p.hp -= power
      clearParalysis(p)
      combat.push({ attacker: fighter(enemy), target: fighter(p), damage: power, melee: true })
      say(run, `${def.name}から ${power} ダメージ。`)
    }
    if (p.hp <= 0) { run.fall = `enemy:${enemy.id}`; return }
    if (passives.has('reflect')) hurtEnemy(run, enemy, Math.max(1, Math.floor(power / 2)), turn, { attacker: fighter(p) })
    if (enemy.hp <= 0 || enemy.statuses.seal || roll(run, 100) >= (def.contact?.chance ?? (trait === 'steal-item' ? tideEnemyRules.thief.itemChance : 25))) return
    if (def.contact) grant(run, p, def.contact.status, def.contact.turns, turn, enemy)
    switch (trait) {
      case 'sleep': grant(run, p, 'sleep', 3, turn); break
      case 'drain': p.stars = Math.max(0, p.stars - turn.tuning.hunger.enemyDrain); say(run, '星力を吸われた。'); break
      case 'degrade': {
        const relics = p.inventory.filter(held => Object.values(p.gear).includes(held.uid) && items[held.id].kind === 'relic')
        if (relics.length) {
          const relic = choose(run, relics)
          relic.upgrade = Math.max(forgeRules.minUpgrade, relic.upgrade - 1)
          say(run, relicName(run, relic) + 'が劣化した。')
        }
        break
      }
      case 'steal':
        enemy.stolen = Math.min(p.gold, turn.tuning.gold.theftLimit)
        p.gold -= enemy.stolen
        if (enemy.stolen) say(run, '影拾いが星貨を盗んだ。')
        break
      case 'steal-item': {
        const valuables = p.inventory.filter(value => !value.locked && !value.favorite &&
          !Object.values(p.gear).includes(value.uid) && unpaidPrice(run, value.uid) === undefined)
        if (!valuables.length) break
        const stolen = choose(run, valuables)
        enemy.stolenItem = stolen
        takeAway(run, stolen.uid)
        say(run, `${def.name}に${relicName(run, stolen)}を奪われた。倒すと取り返せる。`)
        break
      }
      case 'knock': {
        if (wornBag(p.inventory, p.gear)?.anchor) {
          say(run, '錨殻が吹き飛ばしを防いだ。')
          break
        }
        const to = add(p, offset(enemy, p))
        if (canStep(floor, p, to) && !occupied(floor, to) && !closedChest(floor, to)) {
          Object.assign(p, to)
          trigger(run, p, turn, '吹き飛ばされて')
        }
        break
      }
    }
    return
  }
  if (enemy.id === 'pursuer' || (distance(enemy, p) <= 6 && (seen(run, enemy) || distance(enemy, p) <= 3))) {
    const next = route(floor, enemy, p, to => same(to, p) || (!occupied(floor, to) && !closedChest(floor, to)))[0]
    if (next && !canApproach(run, enemy, next)) return
    if (next && !same(next, p)) {
      Object.assign(enemy, next)
      trigger(run, enemy, turn)
    }
  }
}

function tickStatus(run: Run, actor: Actor, previous: Partial<Record<Status, number>>, turn: TurnEffects) {
  if (previous.poison && actor.statuses.poison && (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible || actor !== run.player)) {
    actor.hp -= 1
    turn.combat.push({ target: fighter(actor), damage: 1, defeated: actor !== run.player && actor.hp <= 0 })
  }
  if (actor === run.player && previous.regen && actor.statuses.regen) heal(run, 2)
  if (actor === run.player && actor.hp <= 0 && previous.poison) run.fall = 'poison'
  for (const [key, duration] of Object.entries(previous) as [Status, number][]) {
    if (actor.statuses[key] !== duration || turn.refreshed.get(actor)?.has(key)) continue
    if (duration <= 1) delete actor.statuses[key]
    else actor.statuses[key] = duration - 1
  }
  if (!actor.statuses.fear) delete actor.fearOf
}

export function applyAction(profile: Profile, action: Action, combat: CombatEvent[] = [], traps: TrapEvent[] = []): boolean {
  const run = profile.run
  if (!run) return false
  const p = run.player
  const before = { ...p.statuses }
  const depth = run.depth
  const sleeping = (before.sleep ?? 0) > 0
  const inactive = inactiveTurns(p) > 0
  const changesGear = action.type === 'equip' || action.type === 'forge'
  const previouslyActive = changesGear ? new Set(activeResonances(profile).map(entry => entry.id)) : undefined
  const previouslyKnown = profile.home.resonances
  const secretWasOpen = run.floor.secret?.opened
  const tuning = resolveFloorBalance(run.dungeon, depth)
  const turn: TurnEffects = { home: profile.home, tuning, combat, traps, number: run.turn + 1, refreshed: new Map(),
    invincible: (typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && profile.debug?.invincible === true }
  if (inactive && action.type !== 'wait') return false
  if (!playerAct(profile, run, action, turn)) return false
  if (profile.run) noteJourney(profile, profile.run)
  const checkTheft = () => {
    if (!shopInside(run) && shopDebt(run) && raiseAlarm(run)) say(run, '未払いで店を出た。追徴の衛兵が現れた。')
  }
  checkTheft()
  const discovered = recordResonances(profile)
  const activated = previouslyActive ? activeResonances(profile).filter(entry => !previouslyActive.has(entry.id)) : discovered
  for (const recipe of activated) {
    say(run, `共鳴「${recipe.name}」${previouslyKnown?.includes(recipe.id) ? 'が発動した。' : 'を発見した。'}`)
  }
  for (const value of p.inventory) {
    if (unpaidPrice(run, value.uid) === undefined) catalogueItem(profile.home, value, run)
  }
  if (!profile.run || run.depth !== depth) {
    if (profile.run) catalogueFloor(profile, profile.run)
    return true
  }
  run.turn++
  run.floorTurn++
  const fallToNextFloor = () => {
    run.depth++
    enterFloor(run)
    noteJourney(profile, run)
    recordSpecialFloor(profile)
    catalogueFloor(profile, run)
    revealStairsOnArrival(run)
    say(run, '落星の穴から下の階へ着いた。')
    return true
  }
  if (turn.pitfall) return fallToNextFloor()
  sight(run.floor, p)
  const flags = stats(p).passives
  if (flags.has('scout')) reveal(run, false, 2)
  const active = equippedResonances(p.inventory, p.gear, run)
  for (const { effect } of active) if (effect.kind === 'scout') reveal(run, false, effect.radius)
  if (!secretWasOpen && run.floor.secret?.opened) exploration(profile).secretRooms++
  const extra = !inactive && ((before.haste && run.turn % 2 === 0) || (flags.has('haste') && run.turn % 5 === 0))
    && !before.slow
  for (const enemy of [...run.floor.enemies]) {
    if (turn.pitfall) break
    if (!run.floor.enemies.includes(enemy) || p.hp <= 0) continue
    const previous = { ...enemy.statuses }
    // Effects bestowed before this enemy's phase already affect its current turn.
    turn.refreshed.delete(enemy)
    if (!extra) {
      enemyTurn(run, enemy, action.type !== 'move', turn)
      if (enemy.hp > 0 && p.hp > 0 && !enemy.statuses.slow &&
        (enemy.statuses.haste || (!enemy.statuses.seal && enemies[enemy.id].trait === 'fast' && run.turn % 3 === 0) ||
          ((waterGuard(run, enemy) || !enemy.statuses.seal && enemies[enemy.id].trait === 'swim' && shallowAt(run.floor, enemy)) &&
            run.floorTurn % tideEnemyRules.weft.quickEvery === 0))) {
        enemyTurn(run, enemy, action.type !== 'move', turn)
      }
      if (!inactive && before.slow && run.turn % 2 === 0 && enemy.hp > 0 && p.hp > 0) enemyTurn(run, enemy, action.type !== 'move', turn)
    }
    if (enemy.hp > 0) tickStatus(run, enemy, previous, turn)
    if (enemy.hp <= 0) kill(run, enemy, turn)
  }
  if (turn.pitfall && p.hp > 0) return fallToNextFloor()
  if (p.hp > 0) tickStatus(run, p, before, turn)
  if (!inactive && run.trapFeedback?.turn !== turn.number) delete run.trapFeedback
  if (p.hp > 0) checkTheft()
  sight(run.floor, p)
  catalogueFloor(profile, run)
  if (p.hp > 0) {
    for (const key of Object.keys(before) as Status[]) {
      if (before[key] && !p.statuses[key] && key !== 'sleep') say(run, `ミオの${statusNames[key]}が解けた。`)
    }
    if (sleeping && !p.statuses.sleep) say(run, 'ミオは目を覚ました。')
  }
  const { hunger, recovery, enemies: spawn } = tuning
  const hungerInterval = hunger.every * (flags.has('ration') ? hunger.rationIntervalMultiplier : 1)
  if (hungerInterval > 0 && run.turn % hungerInterval === 0) p.stars = Math.max(0, p.stars - hunger.cost)
  if (p.hp > 0) {
    if (!p.stars) {
      if (!(typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) || !turn.invincible) {
        p.hp -= hunger.emptyDamage
        if (p.hp <= 0) run.fall = 'hunger'
      }
    }
    else {
      if (action.type === 'wait' && !inactive) for (const { effect } of active) {
        if (effect.kind === 'rest') heal(run, effect.hp)
      }
      if (!run.dungeon.noNaturalRecovery && recovery.hpEvery > 0 && run.turn % recovery.hpEvery === 0) {
        const levelBonus = recovery.hpLevelStep > 0 ? Math.floor(p.level / recovery.hpLevelStep) : 0
        heal(run, recovery.hpBase + levelBonus + (flags.has('mender') ? recovery.menderBonus : 0))
      }
    }
  }
  if (p.hp <= 0) {
    finish(profile, run, 'death')
    return true
  }
  const stayWarning = floorStayWarning(run.floorTurn)
  if (stayWarning) say(run, stayWarning)
  if ((typeof __DEBUG_TOOLS__ === 'undefined' || __DEBUG_TOOLS__) && profile.debug && run.collapseAt !== undefined && run.floorTurn >= run.collapseAt) {
    if (inactive || inactiveTurns(p) || p.statuses.fear || shopBlocksReturn(run)) {
      run.collapseAt = run.floorTurn + floorStay.grace
      say(run, '退避が難しいため、検証用の強制退出を延期した。')
    } else {
      run.fall = 'collapse'
      finish(profile, run, 'death')
      return true
    }
  }
  if (p.guard > 0) p.guard--
  if (!run.floor.boss && spawn.respawnEvery > 0 && run.floorTurn % spawn.respawnEvery === 0) {
    const foes = enemyPool(run, spawn.weights)
    const points = run.floor.rooms.flatMap(({ x, y, w, h }) => Array.from({ length: w * h }, (_, n) =>
      ({ x: x + n % w, y: y + Math.floor(n / w) })))
      .filter(point => distance(p, point) > spawn.respawnDistance && vacant(run.floor, point) && !seen(run, point))
    if (points.length && foes.length) run.floor.enemies.push(spawnEnemy(run, choose(run, points), weighted(run, foes).id))
  }
  return true
}

export function pressure(run: Run): string[] {
  const { floor, player } = run
  return [
    ...(floor.boss?.attack ? [`boss-warning-${floor.boss.attack.due}`] : []),
    ...floor.enemies.filter(e => enemyVisible(run, e) && !isNeutralKeeper(run, e)).map(e => `enemy-${e.uid}`),
    ...floor.ground.filter(p => seen(run, p)).map(p => `ground-${p.x}-${p.y}`),
    ...floor.traps.filter(p => p.shown && seen(run, p)).map(p => `trap-${p.x}-${p.y}`),
    ...floor.chests.filter(p => walkable(floor, p) && seen(run, p)).map(p => `chest-${p.x}-${p.y}`),
    ...(seen(run, floor.exit) ? ['exit'] : []),
    ...(floor.gate && seen(run, floor.gate) ? ['gate'] : []),
    ...(player.hp * 3 <= player.maxHp ? ['low-hp'] : []),
    ...(player.stars <= 15 ? ['low-stars'] : []),
  ]
}
