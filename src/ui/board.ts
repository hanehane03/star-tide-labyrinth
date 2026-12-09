import Phaser from 'phaser'
import { corridor, enemies, finalFloor, statusNames, traps, type Status } from '../content/content.ts'
import type { Action, Point, Run } from '../core/model.ts'
import { directions, distance, index, inside, same, walkable } from '../world/grid.ts'
import { actionsAtlas, art, attackAtlas, itemFrame, walkAtlas, type Atlas } from './art.ts'
import type { CombatPlayback } from './combat-playback.ts'
import { CombatScene, hasEnemyProfileSprite } from './combat-scene.ts'
import { attackFrame, mioAttackDuration, strikeDirection } from './attack-motion.ts'
import { drawSlash } from './slash.ts'
import { shopInside, shopWanted } from '../core/dungeon-shop.ts'
import { specialFloors } from '../content/special-floors.ts'
import { dungeonLayout } from '../content/dungeon-layouts.ts'
import type { Costume } from '../core/wardrobe.ts'
import { inBossDanger, sealClosed } from '../core/boss.ts'
import { shallowWater } from '../world/flood.ts'
import { CorridorTerrain, corridorEnemyFrame } from './corridor-art.ts'

const TILE = 32
const COLS = 9
const ROWS = 11
const WIDTH = COLS * TILE
const HEIGHT = ROWS * TILE

type BoardState = { run: Run; selected?: number; route: Point[]; costume?: Costume; action?: Action['type']; combat?: CombatPlayback; speed?: number }
type Input = (point: Point) => void

class DungeonScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container
  private cursor?: BoardState
  private origin: Point = { x: 0, y: 0 }
  private pan: Point = { x: 0, y: 0 }
  private ready = false
  private down?: Point
  private motion?: Phaser.Time.TimerEvent
  private playerSprite?: Phaser.GameObjects.Image
  private combatScene?: CombatScene
  private rightFacingEnemies = new Set<number>()
  private enemyDepartures = new Map<number, Point>()
  private corridorTerrain?: CorridorTerrain
  private corridorLights?: Phaser.GameObjects.Graphics
  private emptySwing?: { graphics: Phaser.GameObjects.Graphics; start: number; origin: Point; direction: Point
    reduced: boolean; facing: number; atlas: Atlas; walk: Atlas }

  constructor(private readonly select: Input, private readonly stops: () => void, private readonly locked: () => boolean) { super('dungeon') }

  preload() {
    for (const key of ['walk', 'actions', 'moonWalk', 'moonActions', 'foes', 'shopFoes', 'bossArt', 'tideFoes', 'tideLoot',
      'sanctumArt', 'depthsArt', 'craftArt', 'trapArt', 'spireArt', 'abyssArt', 'endlessArt', 'silentArt', 'trialLoot', 'lunarArt',
      'special', 'dungeonTiles', 'loot', 'supplies', 'forge', 'ritual', 'tiles',
      'corridorTerrain', 'corridorProps', 'corridorFoes', 'corridorItems'] as const) {
      this.load.spritesheet(key, art[key], { frameWidth: TILE, frameHeight: TILE })
    }
    for (const key of ['mioAttack', 'moonAttack'] as const) {
      this.load.spritesheet(key, art[key], { frameWidth: 40, frameHeight: 40 })
    }
  }

  create() {
    this.layer = this.add.container()
    this.ready = true
    this.game.canvas.dataset.ready = 'true'
    this.game.canvas.setAttribute('aria-label', 'ダンジョン探索マップ')
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.down = this.locked() ? undefined : { x: pointer.x, y: pointer.y }
    })
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const down = this.down
      this.down = undefined
      if (!down || !this.cursor || this.locked()) return
      const dx = pointer.x - down.x
      const dy = pointer.y - down.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 15) {
        this.stops()
        this.pan.x = Phaser.Math.Clamp(this.pan.x - Math.round(dx / TILE), -12, 12)
        this.pan.y = Phaser.Math.Clamp(this.pan.y - Math.round(dy / TILE), -11, 11)
        this.draw()
      } else if (pointer.x >= 0 && pointer.y >= 0 && pointer.x < WIDTH && pointer.y < HEIGHT) {
        this.select({ x: Math.floor(pointer.x / TILE) + this.origin.x, y: Math.floor(pointer.y / TILE) + this.origin.y })
      }
    })
    this.input.on('pointerupoutside', () => { this.down = undefined })
    this.draw()
  }

  updateBoard(state: BoardState) {
    if (state.combat && this.cursor?.combat === state.combat && this.cursor.run === state.run) return
    const previous = this.cursor?.run
    if (previous?.depth !== state.run.depth || state.action) this.pan = { x: 0, y: 0 }
    this.enemyDepartures.clear()
    if (previous !== state.run) this.faceEnemies(previous, state)
    this.cursor = state
    if (this.ready) this.draw()
  }

  private faceEnemies(previous: Run | undefined, { run, combat }: BoardState) {
    const right = new Set<number>()
    if (previous?.dungeon.id === run.dungeon.id && previous.depth === run.depth &&
      (previous.turn === run.turn || previous.turn + 1 === run.turn)) {
      const before = new Map(previous.floor.enemies.map(enemy => [enemy.uid, enemy]))
      const sample = run.dungeon.id === corridor.id
      for (const enemy of run.floor.enemies) {
        const from = before.get(enemy.uid)
        if (from?.id !== enemy.id) continue
        const samplePose = sample && corridorEnemyFrame(enemy.id) !== undefined
        if (samplePose && previous.floor.visible[index(previous.floor, from)] && distance(from, enemy) === 1) {
          this.enemyDepartures.set(enemy.uid, from)
        }
        if (!samplePose && !hasEnemyProfileSprite(enemy.id)) continue
        if (enemy.x > from.x || (enemy.x === from.x && this.rightFacingEnemies.has(enemy.uid))) right.add(enemy.uid)
      }
      for (const { event } of combat?.beats ?? []) {
        const { attacker, target } = event
        if (!event.melee || attacker?.kind !== 'enemy' || attacker.at.x === target.at.x) continue
        if (!hasEnemyProfileSprite(attacker.id) && !(sample && corridorEnemyFrame(attacker.id) !== undefined)) continue
        if (target.at.x > attacker.at.x) right.add(attacker.uid)
        else right.delete(attacker.uid)
      }
    }
    this.rightFacingEnemies = right
  }

  update() {
    if (this.corridorLights) this.corridorTerrain?.glimmer(this.corridorLights, performance.now())
    const swing = this.emptySwing
    if (swing) {
      const age = (performance.now() - swing.start) * (this.cursor?.speed ?? 1)
      if (age >= mioAttackDuration) {
        this.playerSprite?.setPosition(swing.origin.x, swing.origin.y).setTexture(swing.walk, swing.facing * 2)
        swing.graphics.destroy()
        this.emptySwing = undefined
      } else {
        const distance = swing.reduced ? 0 : 8 * Math.sin(Math.PI * age / mioAttackDuration)
        this.playerSprite?.setPosition(swing.origin.x + swing.direction.x * distance, swing.origin.y + swing.direction.y * distance)
          .setTexture(swing.atlas, attackFrame(swing.facing, age, swing.reduced))
        drawSlash(swing.graphics.clear(), swing.origin, swing.direction, age, 0x9aefda, swing.reduced)
      }
    }
    if (!this.combatScene || !this.cursor?.combat) return
    const now = performance.now()
    this.combatScene.draw(now)
    if (now >= this.cursor.combat.end) this.combatScene = undefined
  }

  private draw() {
    if (!this.cursor) return
    const { run, route, selected, action, combat, costume, speed = 1 } = this.cursor
    const { floor, player } = run
    this.motion?.remove()
    this.layer.removeAll(true)
    this.combatScene = undefined
    this.emptySwing = undefined
    this.playerSprite = undefined
    this.corridorLights = undefined
    const distantTrap = combat?.traps.find(event => event.player && traps[event.id].effect === 'warp' && distance(event.at, player) > 4)
    const focus = distantTrap?.at ?? player
    this.origin = { x: focus.x - 4 + this.pan.x, y: focus.y - 5 + this.pan.y }
    const xAt = (p: Point) => (p.x - this.origin.x) * TILE + TILE / 2
    const yAt = (p: Point) => (p.y - this.origin.y) * TILE + TILE / 2
    const paint = (p: Point, atlas: Atlas, frame: number, tint?: number) => {
      const sprite = this.add.image(xAt(p), yAt(p), atlas, frame)
      if (tint !== undefined) sprite.setTint(tint)
      this.layer.add(sprite)
      return sprite
    }
    const overlay = this.add.graphics()
    const specialTint = floor.boss ? 0xa0a5dc : floor.special && specialFloors[floor.special.id].tint
    const { tile: dungeonTile, floodedTiles, terrainAtlas } = dungeonLayout(run.dungeon.id)
    const sample = run.dungeon.id === corridor.id
    if (sample) {
      this.corridorTerrain ??= new CorridorTerrain(this, COLS, ROWS, TILE)
      this.corridorTerrain.paint(run, this.origin, this.layer)
      this.corridorLights = this.add.graphics()
      this.layer.add(this.corridorLights)
    }
    for (let y = 0; (!sample || floor.boss?.attack) && y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const p = { x: x + this.origin.x, y: y + this.origin.y }
        const k = index(floor, p)
        const known = inside(floor, p) && floor.known[k]
        if (!known) continue
        const bright = floor.visible[k]
        const pattern = Math.abs((p.x * 17 + p.y * 11) % 7)
        const frame = !floor.tiles[k] ? 1 : run.depth >= 6 ? (pattern === 0 ? 2 : 3) : pattern < 2 ? 2 : 0
        const tint = shopInside(run, p) ? (shopWanted(run) ? 0xc87d80 : 0xe5c79e) : specialTint
        if (!sample) {
          if (floodedTiles || floor.tiles[k] === shallowWater) {
            const frame = floor.tiles[k] === shallowWater ? 2 : floor.tiles[k] ? 0 : 1
            paint(p, 'sanctumArt', frame, bright ? tint : 0x4b5569)
          } else if (terrainAtlas) {
            paint(p, terrainAtlas, floor.tiles[k] ? 0 : 1, bright ? tint : 0x4b5569)
          } else if (floor.tiles[k] && dungeonTile !== undefined) paint(p, 'dungeonTiles', dungeonTile, bright ? tint : 0x4b5569)
          else paint(p, 'tiles', frame, bright ? tint : 0x4b5569)
        }
        const warning = floor.boss?.attack
        if (bright && floor.tiles[k] && warning && inBossDanger(p, warning)) {
          const color = warning.move === 'beam' ? 0xffb15a : 0xff7b9d
          overlay.fillStyle(color, 0.28).fillRect(x * TILE, y * TILE, TILE, TILE)
          overlay.lineStyle(1.4, color, 0.95).strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2)
        }
      }
    }
    const visible = (p: Point) => floor.visible[index(floor, p)] === 1
    const known = (p: Point) => floor.known[index(floor, p)] === 1
    const final = finalFloor(run.dungeon, run.depth)
    const prop = (p: Point, frame: number, bright = visible(p)) => paint(p, 'corridorProps', frame).setAlpha(bright ? 1 : 0.58)
    if (known(floor.exit)) {
      if (sample) prop(floor.exit, final ? 1 : 0, visible(floor.exit) && !sealClosed(run))
      else paint(floor.exit, 'tiles', final ? 5 : 4, visible(floor.exit) && !sealClosed(run) ? undefined : 0x686287)
    }
    if (floor.gate && known(floor.gate)) paint(floor.gate, 'tiles', 7, visible(floor.gate) ? undefined : 0x686287)
    if (floor.secret && !floor.secret.opened && visible(floor.secret.entrance)) paint(floor.secret.entrance, 'special', 0)
    if (floor.special && !floor.special.spent && (floor.special.id === 'spring' || floor.special.id === 'rest') && known(floor.start)) {
      paint(floor.start, 'tiles', 7, specialTint).setAlpha(visible(floor.start) ? 0.65 : 0.3)
    } else if (sample && known(floor.start) && !same(floor.start, floor.exit)) prop(floor.start, 2)
    for (const trap of floor.traps) if (trap.shown && known(trap)) {
      const def = traps[trap.id]
      if (sample && (trap.id === 'spike' || trap.id === 'lull')) prop(trap, trap.id === 'spike' ? 6 : 7)
      else paint(trap, def.atlas ?? 'tiles', def.art, visible(trap) ? undefined : 0x686287)
    }
    const chestAt = (p: Point) => sample ? prop(p, 5) : paint(p, 'tiles', 6)
    for (const chest of floor.chests) if (walkable(floor, chest) && visible(chest)) chestAt(chest)
    const drawn = new Set<number>()
    const priorities = [...floor.ground].sort((a, b) => Number(!!b.item) - Number(!!a.item))
    for (const pile of priorities) {
      const k = index(floor, pile)
      if (!visible(pile) || drawn.has(k)) continue
      drawn.add(k)
      if (sample) this.layer.add(this.add.ellipse(xAt(pile), yAt(pile) + 9, 22, 7, 0x0e1c2e, 0.76))
      const image = pile.item ? paint(pile, ...itemFrame(run, pile.item)) : paint(pile, 'supplies', 15)
      image.setScale(sample ? 0.9 : 0.78)
    }
    for (const point of route) overlay.fillStyle(0xaadfd6, 0.62).fillCircle(xAt(point), yAt(point), 1.7)
    const fighters = new Map<number | 'mio', Phaser.GameObjects.Image>()
    for (const enemy of floor.enemies) {
      if (!visible(enemy)) continue
      const def = enemies[enemy.id]
      const idle = sample ? corridorEnemyFrame(enemy.id) : undefined
      if (!enemy.awake) chestAt(enemy)
      else {
        const sprite = idle === undefined ? paint(enemy, def.atlas ?? 'foes', def.art) : paint(enemy, 'corridorFoes', idle)
        fighters.set(enemy.uid, sprite.setFlipX(this.rightFacingEnemies.has(enemy.uid)).setAlpha(enemy.statuses.sleep ? 0.8 : 1))
      }
      if (enemy.uid === selected) {
        overlay.lineStyle(1, 0xf5d290, 1).strokeRoundedRect(xAt(enemy) - 15, yAt(enemy) - 15, 30, 30, 4)
      }
      if (enemy.awake && enemy.hp < def.hp) {
        overlay.fillStyle(0x182132).fillRect(xAt(enemy) - 10, yAt(enemy) + 13, 20, 2)
        overlay.fillStyle(0xc76982).fillRect(xAt(enemy) - 10, yAt(enemy) + 13, Math.max(1, enemy.hp / def.hp * 20), 2)
      }
    }
    const lamp = this.add.graphics()
    lamp.fillStyle(0x5ce7d4, 0.22).fillEllipse(xAt(player), yAt(player) + 12, 25, 8)
    lamp.lineStyle(1, 0x71dbc9, 0.65).strokeEllipse(xAt(player), yAt(player) + 12, 25, 8)
    this.layer.add(lamp)
    const frame = player.facing * 2
    const ritual = action === 'appraise' || action === 'cleanse'
    const strike = !combat && !player.statuses.sleep && action === 'attack'
    const reduced = strike && matchMedia('(prefers-reduced-motion: reduce)').matches
    const pose = player.statuses.sleep ? 4
      : action === 'use' || ritual ? 2 : action === 'pick' || action === 'open' ? 3 : undefined
    const step = pose === undefined && (action === 'move' || action === 'shot' || action === 'throw')
    const walk = walkAtlas(costume)
    const poses = actionsAtlas(costume)
    const attacks = attackAtlas(costume)
    this.playerSprite = strike ? paint(player, attacks, attackFrame(player.facing, 0, reduced))
      : pose !== undefined ? paint(player, poses, pose) : paint(player, walk, step ? frame + 1 : frame)
    this.layer.add(overlay)
    const conditions = (['sleep', 'poison', 'confuse', 'slow', 'haste', 'regen'] as const satisfies readonly Status[])
      .filter(id => (player.statuses[id] ?? 0) > 0)
    if (conditions.length && !combat) {
      const label = conditions.slice(0, 2).map(id => statusNames[id]).join('・')
      const mark = this.add.text(xAt(player), yAt(player) - 16, label, {
        fontFamily: 'sans-serif', fontSize: '11px', fontStyle: 'bold', color: '#fff0fb',
        backgroundColor: '#2e2349', stroke: '#231b35', strokeThickness: 2, padding: { x: 3, y: 1 },
      }).setOrigin(0.5, 1)
      this.layer.add(mark)
    }
    if (ritual && !combat && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const ring = this.add.circle(xAt(player), yAt(player), 14).setStrokeStyle(1.5, action === 'cleanse' ? 0x9cead9 : 0xe4cbff)
      this.layer.add(ring)
      this.tweens.add({ targets: ring, alpha: 0, scale: 1.6, duration: 220 / speed, onComplete: () => ring.destroy() })
    }
    const heading = directions[player.facing] ?? directions[0]
    const emptyAttack = action === 'attack' && !combat?.beats.some(({ event }) => event.melee && event.attacker?.kind === 'mio')
    const direction = emptyAttack ? strikeDirection({ x: 0, y: 0 }, heading) : undefined
    if (combat) {
      fighters.set('mio', this.playerSprite)
      this.combatScene = new CombatScene(combat, this.layer, fighters, p => ({ x: xAt(p), y: yAt(p) }), WIDTH, HEIGHT, attacks,
        p => xAt(p) > 0 && xAt(p) < WIDTH && yAt(p) > 0 && yAt(p) < HEIGHT &&
          inside(floor, p) && (visible(p) || distance(player, p) <= 1),
        direction ? { at: player, direction, facing: player.facing } : undefined,
        sample, this.enemyDepartures)
      this.combatScene.draw(performance.now())
    } else if (!player.statuses.sleep && (step || pose !== undefined || strike)) {
      if (strike && direction) {
        const graphics = this.add.graphics()
        this.layer.add(graphics)
        this.emptySwing = { graphics, start: performance.now(), origin: { x: xAt(player), y: yAt(player) },
          direction, reduced, facing: player.facing, atlas: attacks, walk }
      } else this.motion = this.time.delayedCall(155 / speed, () => this.playerSprite?.setTexture(walk, frame))
    }
    if (sample && !combat) {
      for (const [uid, from] of this.enemyDepartures) {
        const sprite = fighters.get(uid)
        if (!sprite) continue
        const idle = Number(sprite.frame.name)
        const end = { x: sprite.x, y: sprite.y }
        sprite.setFrame(idle + 1)
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) sprite.setPosition(xAt(from), yAt(from))
        this.tweens.add({ targets: sprite, ...end, duration: 105 / speed,
          onComplete: () => { if (sprite.active) sprite.setFrame(idle) } })
      }
    }
    this.enemyDepartures.clear()
    if (sample && action === 'pick' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const ring = this.add.ellipse(xAt(player), yAt(player) + 10, 20, 7).setStrokeStyle(1, 0xebd297, 0.78)
      this.layer.add(ring)
      this.tweens.add({ targets: ring, alpha: 0, scale: 1.35, duration: 180 / speed, onComplete: () => ring.destroy() })
    }
  }
}

export function createBoard(parent: HTMLElement, select: Input, stops: () => void, locked: () => boolean) {
  const scene = new DungeonScene(select, stops, locked)
  new Phaser.Game({
    type: Phaser.CANVAS, parent, width: WIDTH, height: HEIGHT, scene, backgroundColor: '#080c19',
    pixelArt: true, antialias: false, roundPixels: true, banner: false, audio: { noAudio: true },
    input: { keyboard: false, touch: { capture: true } },
    fps: { target: 30 },
  })
  return (state: BoardState) => scene.updateBoard(state)
}

export function miniMap(canvas: HTMLCanvasElement, run: Run) {
  const factor = canvas.width > 100 ? 8 : 3
  const { floor, player } = run
  canvas.width = floor.width * factor
  canvas.height = floor.height * factor
  const ctx = canvas.getContext('2d')!
  const dot = (p: Point, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(p.x * factor, p.y * factor, factor, factor)
  }
  floor.tiles.forEach((cell, k) => {
    if (floor.known[k]) dot({ x: k % floor.width, y: Math.floor(k / floor.width) },
      cell === shallowWater ? '#398d9f' : cell ? '#537285' : '#25324a')
  })
  const isVisible = (p: Point) => floor.visible[index(floor, p)] === 1
  for (const p of floor.ground) if (isVisible(p)) dot(p, '#e4bd70')
  for (const p of floor.traps) if (p.shown && floor.known[index(floor, p)]) dot(p, '#b98acd')
  for (const p of floor.enemies) if (isVisible(p)) dot(p, p.awake ? '#ec7a91' : '#e4bd70')
  if (floor.known[index(floor, floor.exit)]) dot(floor.exit, '#aff39f')
  if (floor.gate && floor.known[index(floor, floor.gate)]) dot(floor.gate, '#6cacff')
  dot(player, '#e8fcf7')
}

export function inspectable(run: Run, point: Point) {
  return inside(run.floor, point) && (run.floor.known[index(run.floor, point)] === 1 || distance(run.player, point) === 1)
}

export function standingOnLoot(run: Run) {
  return run.floor.ground.some(pile => same(pile, run.player))
}
