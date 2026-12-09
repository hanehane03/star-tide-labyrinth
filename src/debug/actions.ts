import { abilityNames, dungeonDepthLimit, dungeons, enemies, forgeRecipes, forgeRules, items, statusNames, traps, type Ability, type Dungeon, type Status } from '../content/content.ts'
import type { Item, Point, Profile, Run } from '../core/model.ts'
import { capacity, enterFloor, start } from '../core/profile.ts'
import { item, spawnEnemy, vacant } from '../world/generate.ts'
import { add, canStep, directions, same, sight } from '../world/grid.ts'
import { facilitySites } from '../world/harbor.ts'
import { bound, revealRelic, startingIdentification } from '../core/relic-state.ts'
import { resonances } from '../content/resonances.ts'
import { placeDungeonShop, unpaidPrice } from '../core/dungeon-shop.ts'
import { specialFloors } from '../content/special-floors.ts'
import { resolveFloorBalance } from '../content/dungeon-balance.ts'
import { exploration, recordSpecialFloor, type FloorPreview } from '../world/special.ts'
import { catalogueCondition, catalogueFusion, catalogueItem, codex } from '../core/codex.ts'
import { achievements, journal, journalRules, noteJourney, recordAchievements } from '../core/adventure.ts'
import { trainingRules, type TrainingStat } from '../core/training.ts'
import { shallowAt, shallowWater } from '../world/flood.ts'
import { storageCapacity, storageQuote, usedSlots } from '../core/storage.ts'
import { floorStay } from '../content/floor-stay.ts'

export const debugDungeons: readonly Dungeon[] = [
  ...dungeons,
  { id: 'trial-partial', name: '識別検証・一部未識別', floors: 3, carry: true, identified: false, identification: 'partial', boss: false },
  { id: 'trial-unidentified', name: '識別検証・未識別', floors: 3, carry: true, identified: false, identification: 'none', boss: false },
]

type MiaStats = { level: number; hp: number; maxHp: number; stars: number; maxStars: number; attack?: number; defense?: number }

export type DebugAction =
  | { type: 'currency'; currency: 'shards' | 'gold'; operation: 'add' | 'set'; amount: number }
  | { type: 'give'; id: string; amount: number; where: 'carry' | 'warehouse' }
  | { type: 'resonance-kit'; id: string }
  | { type: 'forge-kit'; id: string }
  | { type: 'harbor-shop-kit' }
  | { type: 'dungeon-shop-kit' }
  | { type: 'codex-sample' }
  | { type: 'achievement-sample' }
  | { type: 'achievement-unlock'; id: string }
  | { type: 'wardrobe-kit' }
  | { type: 'training-kit' }
  | { type: 'storage-kit' }
  | { type: 'stay-warning' }
  | { type: 'test-collapse'; enabled: boolean }
  | { type: 'training-rank'; stat: TrainingStat; rank: number }
  | { type: 'relic'; uid: number; upgrade: number; socketBonus: number; inherited: Ability[];
      erosion?: 'clean' | 'hidden' | 'shown'; identity?: 'known' | 'unknown' }
  | { type: 'mio'; stats: MiaStats }
  | { type: 'invincible'; enabled: boolean }
  | { type: 'heal' }
  | { type: 'status'; id: Status; turns: number; target?: number }
  | { type: 'clear-status'; statusTarget?: number }
  | ({ type: 'floor'; id: string; depth: number; seed: number; shallows?: boolean } & FloorPreview)
  | { type: 'boss-fight'; id: string; seed: number }
  | { type: 'spawn'; id: string; point?: Point }
  | { type: 'trap'; id: string; point?: Point; chance?: number; hidden?: boolean }
  | { type: 'unlock'; kind: 'dungeon' | 'facility'; id: string }

export const debugLimit = { wallet: 9_999_999, amount: 20, level: 99, health: 9999, base: 999, status: 999 } as const
const within = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max
const needsRun = '先に「場所」でダンジョンへ移動してください。'

export function debugItems(profile: Profile): Item[] {
  return [...(profile.run?.player.inventory ?? profile.home.carry), ...profile.home.warehouse]
}

function freePoint(run: Run, requested?: Point) {
  const { floor, player } = run
  const free = (point: Point) => !same(point, player) && vacant(floor, point) && !floor.traps.some(trap => same(point, trap))
  if (requested) return free(requested) ? requested : undefined
  return directions.map(direction => add(player, direction)).find(point => canStep(floor, player, point) && free(point))
}

/** Returns a validation message when nothing was changed. */
export function applyDebug(profile: Profile, action: DebugAction): string | undefined {
  const debug = profile.debug
  if (!debug) return 'デバッグ専用データを開いてください。'
  const run = profile.run
  const player = run?.player
  const held = player?.inventory ?? profile.home.carry
  switch (action.type) {
    case 'currency': {
      const wallet = action.currency === 'shards' ? profile.home : player ?? profile.home
      const before = action.currency === 'shards' ? profile.home.shards : wallet.gold
      const after = action.operation === 'set' ? action.amount : before + action.amount
      if (!within(action.amount, 0, debugLimit.wallet) || !within(after, 0, debugLimit.wallet)) return '通貨は0〜9,999,999の範囲で指定してください。'
      if (action.currency === 'shards') profile.home.shards = after
      else wallet.gold = after
      return
    }
    case 'give': {
      if (!Object.hasOwn(items, action.id) || !within(action.amount, 1, debugLimit.amount)) return '道具と個数を確認してください。'
      const target = action.where === 'warehouse' ? profile.home.warehouse : held
      const limit = action.where === 'warehouse' ? storageCapacity(profile.home) : capacity(held, player?.gear ?? profile.home.gear)
      let serial = run?.serial ?? Math.max(0, ...debugItems(profile).map(value => value.uid))
      if (!within(serial + action.amount, 1, Number.MAX_SAFE_INTEGER)) return '個体番号の上限に達しています。'
      const incoming = Array.from({ length: action.amount }, () => item(++serial, action.id))
      if (usedSlots([...target, ...incoming]) > limit) return '空き枠が足りません。入手先か個数を変えてください。'
      target.push(...incoming)
      if (run) run.serial = serial
      return
    }
    case 'resonance-kit':
    case 'forge-kit': {
      const gear = player?.gear ?? profile.home.gear
      const crafting = action.type === 'forge-kit'
      const recipe = crafting ? forgeRecipes.find(entry => entry.result === action.id)?.pair
        : resonances.find(entry => entry.id === action.id)?.relics
      if (!recipe) return '組み合わせを確認してください。'
      const needs = crafting && run ? [...recipe, forgeRules.crucible] : recipe
      const wanted = needs.filter(id => !held.some(entry => entry.id === id && !entry.unidentified &&
        (!crafting || (!entry.locked && !bound(gear, entry)))))
      if (usedSlots([...held, ...wanted.map(id => item(0, id))]) > capacity(held, gear)) return '手荷物の空きを作ってください。'
      const serial = run?.serial ?? Math.max(0, ...debugItems(profile).map(value => value.uid))
      if (!within(serial + wanted.length, 0, Number.MAX_SAFE_INTEGER)) return '個体番号の上限に達しています。'
      for (const id of wanted) applyDebug(profile, { type: 'give', id, amount: 1, where: 'carry' })
      if (crafting && !run) profile.home.shards = Math.max(profile.home.shards, forgeRules.specialCost)
      return
    }
    case 'storage-kit': {
      if (run) return '港で倉庫の試遊を準備してください。'
      profile.home.shards = Math.max(profile.home.shards, storageQuote(profile.home)?.cost ?? 0)
      return
    }
    case 'stay-warning':
      if (!run) return needsRun
      run.floorTurn = floorStay.warning - 1
      return
    case 'test-collapse':
      if (!run) return needsRun
      if (!action.enabled) { delete run.collapseAt; return }
      if (run.floor.boss && !run.floor.boss.defeated) return 'ボス戦以外の階で検証してください。'
      run.collapseAt = Math.max(floorStay.collapse, run.floorTurn + floorStay.grace)
      run.floorTurn = run.collapseAt - floorStay.grace
      run.log = [...run.log.slice(-11), '検証用の強制退出を準備しました。階段か帰還で回避できます。']
      return
    case 'harbor-shop-kit': {
      if (run) return '港に戻ってから道具屋の試遊を準備してください。'
      const error = applyDebug(profile, { type: 'give', id: 'salve', amount: 1, where: 'carry' })
      if (error) return error
      profile.home.gold = Math.max(profile.home.gold, 100)
      return
    }
    case 'dungeon-shop-kit': {
      if (!run || !player) return needsRun
      if (!run.floor.shop && !placeDungeonShop(run, run.floor, true)) return 'この階に店を配置できません。別の階に移動してください。'
      const display = run.floor.ground.find(entry => entry.item && unpaidPrice(run, entry.item.uid) !== undefined && vacant(run.floor, entry))
      if (!display) return '売り場が空か追跡中です。「指定階層へ移動」で作り直してください。'
      player.gold = Math.max(player.gold, 100)
      Object.assign(player, { x: display.x, y: display.y })
      sight(run.floor, player)
      return
    }
    case 'codex-sample': {
      const book = codex(profile.home)
      catalogueFusion(profile.home, 'dream-beacon')
      for (const [i, id] of ['flint', 'salve', 'lantern'].entries()) {
        if (!book.items[id]) catalogueItem(profile.home, item(i + 1, id, i === 0 ? 3 : 0), undefined, i === 0 ? 'returned' : 'used')
      }
      book.enemies.wisp = Math.max(1, book.enemies.wisp ?? 0)
      if (!book.traps.includes('spike')) book.traps.push('spike')
      if (!book.terrain.includes('chest')) book.terrain.push('chest')
      profile.home.resonances = [...new Set([...(profile.home.resonances ?? []), resonances[0].id])]
      return
    }
    case 'achievement-unlock': {
      if (!achievements.some(entry => entry.id === action.id)) return '記録する実績を選んでください。'
      const earned = journal(profile.home).earned ??= []
      if (!earned.includes(action.id)) earned.push(action.id)
      return
    }
    case 'achievement-sample': {
      const book = journal(profile.home)
      book.outcomes.return = Math.max(book.outcomes.return, 1)
      book.outcomes.death = Math.max(book.outcomes.death, 1)
      if (!book.history.length) {
        book.history = [
          { dungeon: dungeons[0].id, outcome: 'return', depth: 6, turn: 130, items: 4, gold: 22, shards: 0, milliseconds: 260_000 },
          { dungeon: dungeons[0].id, outcome: 'death', depth: 4, turn: 93, items: 0, gold: 0, shards: 0, milliseconds: 120_000, cause: 'hunger' },
        ]
        book.milliseconds = Math.max(book.milliseconds, 380_000)
        book.dungeons[dungeons[0].id] = { ...book.dungeons[dungeons[0].id], attempts: Math.max(2, book.dungeons[dungeons[0].id]?.attempts ?? 0),
          depth: Math.max(6, book.dungeons[dungeons[0].id]?.depth ?? 0) }
      }
      const bookOfEnemies = codex(profile.home).enemies
      bookOfEnemies.wisp = Math.max(journalRules.kills, bookOfEnemies.wisp ?? 0)
      exploration(profile).secretRooms = Math.max(1, exploration(profile).secretRooms)
      recordAchievements(profile.home)
      return
    }
    case 'wardrobe-kit':
      if (run) return '拠点で着替えを試してください。'
      if (!debug.unlocked.includes('wardrobe:moon')) debug.unlocked.push('wardrobe:moon')
      return
    case 'training-kit':
      profile.home.shards = Math.max(profile.home.shards, 100)
      return
    case 'training-rank': {
      if (run) return '拠点で永続強化の段階を変更してください。'
      if (!Object.hasOwn(trainingRules, action.stat) || !within(action.rank, 0, trainingRules[action.stat].cap)) {
        return '能力と上限内の段階を指定してください。'
      }
      const ranks = profile.home.training ??= {}
      if (action.rank) ranks[action.stat] = action.rank
      else delete ranks[action.stat]
      if (!Object.keys(ranks).length) delete profile.home.training
      return
    }
    case 'relic': {
      const value = debugItems(profile).find(entry => entry.uid === action.uid)
      const def = value && items[value.id]
      if (!value || def?.kind !== 'relic' || !within(action.upgrade, forgeRules.minUpgrade, forgeRules.maxUpgrade) ||
        !within(action.socketBonus, 0, forgeRules.maxExpansion)) return '遺物・強化値・追加枠を確認してください。'
      const inherited = new Set(action.inherited)
      if (inherited.size > def.sockets + action.socketBonus || [...inherited].some(flag => flag === def.passive || !Object.hasOwn(abilityNames, flag))) {
        return '固有能力と重複せず、継承枠に収まるように選んでください。'
      }
      const table = run?.identification
      const equipped = Object.values(player?.gear ?? profile.home.gear).includes(value.uid)
      if (action.identity === 'unknown' && (!table || !player?.inventory.includes(value) || equipped ||
        player.inventory.some(other => other.id === value.id && Object.values(player.gear).includes(other.uid)))) {
        return '識別検証ダンジョンの手荷物から、同種を装備していない遺物を選んでください。'
      }
      value.upgrade = action.upgrade
      if (action.socketBonus) value.socketBonus = action.socketBonus
      else delete value.socketBonus
      if (inherited.size) value.inherited = [...inherited]
      else delete value.inherited
      if (action.identity === 'known') revealRelic(run, value)
      if (action.identity === 'unknown' && table) {
        if (!table.aliases.includes(value.id)) table.aliases.push(value.id)
        table.known = table.known.filter(id => id !== value.id)
        value.unidentified = true
      }
      if (action.erosion === 'clean') {
        delete value.eroded
        value.erosionKnown = true
      } else if (action.erosion === 'shown' || action.erosion === 'hidden') {
        value.eroded = true
        if (action.erosion === 'shown' || equipped) value.erosionKnown = true
        else delete value.erosionKnown
      }
      return
    }
    case 'mio': {
      if (!player) return needsRun
      const { level, hp, maxHp, stars, maxStars, attack, defense } = action.stats
      if (!within(level, 1, debugLimit.level) || !within(maxHp, 1, debugLimit.health) || !within(hp, 1, maxHp) ||
        !within(maxStars, 1, debugLimit.health) || !within(stars, 0, maxStars) ||
        [attack, defense].some(value => value !== undefined && !within(value, 0, debugLimit.base))) return 'レベル、現在値、最大値を確認してください。'
      Object.assign(player, { level, hp, maxHp, stars, maxStars })
      player.debug = {}
      if (attack !== undefined) player.debug.attack = attack
      if (defense !== undefined) player.debug.defense = defense
      if (!Object.keys(player.debug).length) delete player.debug
      return
    }
    case 'invincible':
      debug.invincible = action.enabled
      return
    case 'heal':
      if (!player) return needsRun
      player.hp = player.maxHp
      player.stars = player.maxStars
      return
    case 'status': {
      if (!run || !player) return needsRun
      const target = action.target === undefined ? player : run.floor.enemies.find(enemy => enemy.uid === action.target)
      if (!target) return '対象の敵がいません。'
      if (!Object.hasOwn(statusNames, action.id) || !within(action.turns, 0, debugLimit.status)) return '状態と残りターンを確認してください。'
      if (action.turns) {
        target.statuses[action.id] = action.turns
        catalogueCondition(profile.home, action.id)
      }
      else delete target.statuses[action.id]
      if (action.id === 'fear') delete target.fearOf
      sight(run.floor, player)
      return
    }
    case 'clear-status': {
      if (!run || !player) return needsRun
      const target = action.statusTarget === undefined ? player : run.floor.enemies.find(enemy => enemy.uid === action.statusTarget)
      if (!target) return '対象の敵がいません。'
      target.statuses = {}
      delete target.fearOf
      sight(run.floor, player)
      return
    }
    case 'boss-fight': {
      const dungeon = dungeons.find(entry => entry.bossId === action.id)
      if (!dungeon) return 'ボスを選んでください。'
      return applyDebug(profile, { type: 'floor', id: dungeon.id, depth: dungeon.floors, seed: action.seed })
    }
    case 'floor': {
      const dungeon = debugDungeons.find(entry => entry.id === action.id)
      if (!dungeon || !within(action.depth, 1, dungeonDepthLimit(dungeon)) || !within(action.seed, 0, 0xffffffff) ||
        (action.special && !Object.hasOwn(specialFloors, action.special))) return 'ダンジョン・階層・特殊フロアを確認してください。'
      const preview = { special: action.special, secret: action.secret }
      if (run && run.dungeon.carry === dungeon.carry) {
        if (run.dungeon.id !== dungeon.id) {
          for (const held of run.player.inventory) delete held.unidentified
          const state = startingIdentification(dungeon, action.seed)
          if (state) run.identification = state
          else delete run.identification
        }
        Object.assign(run, { dungeon, depth: action.depth, rng: action.seed })
        enterFloor(run, preview)
        noteJourney(profile, run)
        recordSpecialFloor(profile)
      } else {
        if (run?.dungeon.carry) {
          for (const value of run.player.inventory) revealRelic(undefined, value)
          profile.home.carry.push(...run.player.inventory)
          profile.home.gear = { ...run.player.gear }
          profile.home.gold += run.player.gold
        }
        delete profile.run
        if (!start(profile, action.seed, dungeon, action.depth, preview)) return '探索を開始できませんでした。'
      }
      const moved = profile.run!
      const entrance = moved.floor.secret?.entrance
      if (action.secret && entrance) {
        const beside = directions.filter(dir => !dir.x || !dir.y).map(dir => add(entrance, dir)).find(at => vacant(moved.floor, at))
        if (beside) {
          Object.assign(moved.player, beside)
          sight(moved.floor, moved.player)
        }
      }
      if (action.shallows) {
        const { floor } = moved
        const beside = floor.tiles.flatMap((tile, i) => {
          if (tile !== shallowWater) return []
          const water = { x: i % floor.width, y: Math.floor(i / floor.width) }
          if (!vacant(floor, water)) return []
          return directions.map(dir => add(water, dir)).filter(at => canStep(floor, at, water) &&
            vacant(floor, at) && !shallowAt(floor, at) && !floor.traps.some(trap => same(at, trap)))
        })[0]
        if (beside) {
          Object.assign(moved.player, beside)
          sight(floor, moved.player)
        }
      }
      const { special } = resolveFloorBalance(moved.dungeon, moved.depth)
      if (action.special === 'rest') moved.player.hp = Math.max(1, moved.player.maxHp - special.restRecovery)
      if (action.special === 'spring') moved.player.stars = Math.max(0, moved.player.maxStars - special.starRecovery)
      return
    }
    case 'spawn':
    case 'trap': {
      if (!run) return needsRun
      const point = freePoint(run, action.point)
      const table = action.type === 'spawn' ? enemies : traps
      if (!point || !Object.hasOwn(table, action.id)) return '床の空きマスと種類を確認してください。'
      if (action.type === 'spawn') run.floor.enemies.push(spawnEnemy(run, point, action.id))
      else {
        if (action.chance !== undefined && !within(action.chance, 0, 100)) return '発動率は0〜100%で指定してください。'
        run.floor.traps.push({ ...point, id: action.id, shown: !action.hidden,
          ...(action.chance === undefined ? {} : { debugChance: action.chance }) })
      }
      return
    }
    case 'unlock': {
      const entries = action.kind === 'dungeon' ? dungeons : facilitySites
      if (action.id !== '*' && !entries.some(entry => entry.id === action.id)) return '解放する項目を確認してください。'
      const selected = action.id === '*' ? entries : entries.filter(entry => entry.id === action.id)
      debug.unlocked = [...new Set([...debug.unlocked, ...selected.map(entry => `${action.kind}:${entry.id}`)])]
      return
    }
  }
}
