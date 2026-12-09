import Phaser from 'phaser'
import { enemies, traps } from '../content/content.ts'
import type { Fighter } from '../core/combat.ts'
import type { Point } from '../core/model.ts'
import { captionTime, impactTime, type CombatPlayback } from './combat-playback.ts'
import { attackFrame, mioAttackDuration, strikeDirection, strikeFacing } from './attack-motion.ts'
import { drawSlash, swingDuration } from './slash.ts'
import { enemyPose } from './dungeon-art.ts'

type Sprite = Phaser.GameObjects.Image
type FighterKey = number | 'mio'
type Locate = (point: Point) => Point
const key = (fighter: Fighter): FighterKey => fighter.kind === 'mio' ? 'mio' : fighter.uid
const clamp = (value: number, ceiling: number) => Math.max(0, Math.min(ceiling, value))
// Both side-on sprites face left in the original atlas.
export const hasEnemyProfileSprite = (id: string) => id === 'thief' || id === 'tick'

export class CombatScene {
  private actors = new Map<FighterKey, { sprite: Sprite; origin: Point; opacity: number; frame: string | number; texture: string; flipX: boolean; from?: Point }>()
  private effects: Phaser.GameObjects.Graphics
  private labels: Phaser.GameObjects.Text[]
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private playback: CombatPlayback, layer: Phaser.GameObjects.Container,
    fighters: Map<FighterKey, Sprite>, private locate: Locate, private width: number, private height: number,
    private mioAttack: string, private visible: (point: Point) => boolean,
    private swing?: { at: Point; facing: number; direction: Point }, private sample = false,
    departures: ReadonlyMap<number, Point> = new Map(), private delirium = false) {
    const scene = layer.scene
    const remember = (identity: FighterKey, sprite: Sprite) => {
      const from = identity === 'mio' ? undefined : departures.get(identity)
      this.actors.set(identity, {
        sprite, origin: { x: sprite.x, y: sprite.y }, opacity: sprite.alpha, frame: sprite.frame.name,
        texture: sprite.texture.key, flipX: sprite.flipX, from: from && locate(from),
      })
    }
    for (const [identity, sprite] of fighters) remember(identity, sprite)
    for (const { event } of playback.beats) {
      const target = event.target
      if (!event.defeated || target.kind !== 'enemy' || this.actors.has(target.uid) || !visible(target.at)) continue
      const { x, y } = locate(target.at)
      const def = enemies[target.id]
      const pose = enemyPose(target.id, this.sample)
      const ghost = this.delirium ? scene.add.image(x, y, 'foes', 1).setTint(0xd8adf1) :
        pose ? scene.add.image(x, y, ...pose) : scene.add.image(x, y, def.atlas ?? 'foes', def.art)
      layer.add(ghost)
      remember(target.uid, ghost)
    }
    this.effects = scene.add.graphics()
    layer.add(this.effects)
    this.labels = playback.beats.map(({ event }) => {
      const color = event.critical ? '#ffdc78' : event.damage === 0 ? '#bbf5ef' : event.target.kind === 'mio' ? '#ff9fb3' : '#fff0df'
      const value = event.damage === 0 ? '回避' : event.critical ? '会心 ' + event.damage : String(event.damage)
      const label = scene.add.text(0, 0, value, {
        fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: event.critical ? '16px' : '14px',
        color, stroke: '#101329', strokeThickness: 3,
      }).setOrigin(0.5).setVisible(false)
      layer.add(label)
      return label
    })
  }

  draw(now: number) {
    const elapsed = (now - this.playback.start) * this.playback.speed
    this.effects.clear()
    this.drawTraps(elapsed)
    for (const { sprite, origin, opacity, frame, texture, flipX, from } of this.actors.values()) {
      const fraction = from && !this.reduced ? clamp(elapsed / 105, 1) : 1
      sprite.setPosition(from ? Phaser.Math.Linear(from.x, origin.x, fraction) : origin.x,
        from ? Phaser.Math.Linear(from.y, origin.y, fraction) : origin.y).setAlpha(opacity).setFlipX(flipX)
      const pose = from && elapsed < 105 ? Number(frame) + 1 : frame
      if (sprite.texture.key !== texture || sprite.frame.name !== pose) sprite.setTexture(texture, pose)
    }
    const mio = this.actors.get('mio')
    if (this.swing && mio) {
      const { at, facing, direction } = this.swing
      this.drawSwing(mio.sprite, this.locate(at), direction, elapsed, facing)
    }
    this.playback.beats.forEach(({ event, delay }, index) => {
      const age = elapsed - delay * this.playback.speed
      const hitAge = age - impactTime
      const caption = this.labels[index]
      const targetVisible = this.visible(event.target.at)
      caption.setVisible(targetVisible && hitAge >= 0 && hitAge < captionTime)
      if (!targetVisible) return
      const targetPoint = this.locate(event.target.at)
      const attacker = event.attacker
      const direction = attacker ? strikeDirection(attacker.at, event.target.at) : { x: 0, y: 0 }
      const source = attacker && this.actors.get(key(attacker))
      if (attacker && this.visible(attacker.at)) {
        const facing = attacker.kind === 'mio' ? strikeFacing(attacker.at, event.target.at) : -1
        if (attacker.kind === 'enemy' && source && age >= 0 && age < swingDuration) {
          const pose = !this.delirium && enemyPose(attacker.id, this.sample, 'strike')
          if (pose) source.sprite.setFrame(pose[1])
          if (direction.x && (pose || (event.melee && hasEnemyProfileSprite(attacker.id)))) {
            source.sprite.setFlipX(direction.x > 0)
          }
        }
        if (event.melee) this.drawSwing(source?.sprite, this.locate(attacker.at), direction, age, facing, event.critical)
      }
      const target = this.actors.get(key(event.target))
      if (hitAge < 0) return
      if (target) {
        if (event.defeated) target.sprite.setAlpha(this.reduced ? 0 : 1 - clamp(hitAge / 135, 1))
        if (event.target.kind === 'enemy' && event.damage > 0 && (event.defeated || hitAge < 82)) {
          const pose = !this.delirium && enemyPose(event.target.id, this.sample, event.defeated ? 'defeat' : 'hurt')
          if (pose) target.sprite.setFrame(pose[1])
        }
      }
      if (target && hitAge < 82 && !this.reduced) {
        const recoil = Math.sin(Math.PI * hitAge / 82) * (event.damage ? 5 : 8)
        target.sprite.setPosition(targetPoint.x + direction.x * recoil, targetPoint.y + direction.y * recoil)
        if (!event.defeated && event.damage > 0 && hitAge < 42) target.sprite.setAlpha(0.52)
      }
      if (hitAge < 115 && event.defeated && !this.reduced) {
        this.effects.lineStyle(1, 0xe2c9ff, 0.8 * (1 - hitAge / 115))
          .strokeCircle(targetPoint.x, targetPoint.y, 5 + hitAge / 12)
      }
      if (caption.visible) {
        const spread = event.target.kind === 'mio' ? 19 : 9
        const stack = (index % 3) * 6
        const rise = this.reduced ? 3 : hitAge / 15
        const x = targetPoint.x - spread * direction.x
        const y = targetPoint.y - 17 - rise - stack - (event.target.kind === 'mio' ? 8 * direction.y : 0)
        caption.setPosition(4 + caption.width / 2 + clamp(x - 4 - caption.width / 2, Math.max(0, this.width - caption.width - 8)),
          Math.max(11, Math.min(y, this.height - 11))).setAlpha(Math.min(1, (captionTime - hitAge) / 38))
      }
    })
  }

  private drawSwing(sprite: Sprite | undefined, from: Point, direction: Point, age: number, facing: number, critical = false) {
    const duration = facing >= 0 ? mioAttackDuration : swingDuration
    if (age < 0 || age >= duration) return
    if (sprite && facing >= 0) {
      sprite.setTexture(this.mioAttack, attackFrame(facing, age, this.reduced))
    }
    if (sprite && !this.reduced) {
      const distance = (facing >= 0 ? 8 : 11) * Math.sin(Math.PI * age / duration)
      sprite.setPosition(from.x + direction.x * distance, from.y + direction.y * distance)
    }
    drawSlash(this.effects, from, direction, age, facing >= 0 ? 0x9aefda : 0xf090b4, this.reduced, critical)
  }

  private drawTraps(age: number) {
    const duration = 240
    if (age < 0 || age >= duration) return
    const progress = this.reduced ? 0 : age / duration
    const palette = { damage: 0xffad75, sleep: 0xbfa9ff, poison: 0xa8ec96, warp: 0x99ebff, drain: 0xe599d9,
      rust: 0xe49a65, confuse: 0xeeb0ff, summon: 0xffd971, scatter: 0x92e8d4, slow: 0x83dd9b,
      bounce: 0xffba80, quicken: 0xd2bdff, starlace: 0xaad9fa, erode: 0xe79ccd, 'coin-spill': 0xf5d687,
      cloud: 0xb3e7a2, scald: 0xffaf72, exchange: 0xd2def9, wellspring: 0x88d9ec, pit: 0xe2c5af }
    for (const event of this.playback.traps) {
      const { x, y } = this.locate(event.at)
      if (x <= 0 || x >= this.width || y <= 0 || y >= this.height) continue
      const effect = traps[event.id].effect
      const fade = 1 - progress
      const color = event.outcome === 'blocked' ? 0xa3efdc : event.outcome === 'missed' ? 0xd2c8de : palette[effect]
      this.effects.fillStyle(color, 0.23 * fade).fillRoundedRect(x - 14, y - 14, 28, 28, 4)
        .lineStyle(2, color, 0.95 * fade).strokeRoundedRect(x - 14, y - 14, 28, 28, 4)
      if (event.outcome === 'blocked') this.effects.strokeCircle(x, y, 10)
      if (event.outcome !== 'activated' || this.reduced) continue
      const rise = progress * 11
      if (effect === 'warp') this.effects.strokeCircle(x, y, 6 + progress * 14).strokeCircle(x, y, 3 + progress * 8)
      else if (effect === 'damage') {
        this.effects.lineBetween(x - 9, y + 7, x - 3, y - 7 - rise).lineBetween(x + 2, y + 7, x + 8, y - 7 - rise)
      } else if (effect === 'drain') {
        this.effects.lineBetween(x - 14 + rise, y, x - 4 + rise, y).lineBetween(x + 14 - rise, y, x + 4 - rise, y)
      } else {
        for (const dx of [-7, 0, 7]) this.effects.strokeCircle(x + dx, y - rise + Math.abs(dx) / 3, effect === 'sleep' ? 2 : 3)
      }
    }
  }
}
