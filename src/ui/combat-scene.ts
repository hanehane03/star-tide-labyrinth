import Phaser from 'phaser'
import { enemies } from '../content/content.ts'
import type { Fighter } from '../core/combat.ts'
import type { Point } from '../core/model.ts'
import { offset } from '../world/grid.ts'
import { captionTime, impactTime, type CombatPlayback } from './combat-playback.ts'

type Sprite = Phaser.GameObjects.Image
type FighterKey = number | 'mio'
type Locate = (point: Point) => Point
const key = (fighter: Fighter): FighterKey => fighter.kind === 'mio' ? 'mio' : fighter.uid
const clamp = (value: number, ceiling: number) => Math.max(0, Math.min(ceiling, value))

export class CombatScene {
  private actors = new Map<FighterKey, { sprite: Sprite; origin: Point; opacity: number; frame: string | number; texture: string }>()
  private effects: Phaser.GameObjects.Graphics
  private labels: Phaser.GameObjects.Text[]
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private playback: CombatPlayback, layer: Phaser.GameObjects.Container,
    fighters: Map<FighterKey, Sprite>, private locate: Locate, private width: number, private height: number,
    private mioActions: string, private visible: (point: Point) => boolean) {
    const scene = layer.scene
    const remember = (identity: FighterKey, sprite: Sprite) => {
      this.actors.set(identity, {
        sprite, origin: { x: sprite.x, y: sprite.y }, opacity: sprite.alpha, frame: sprite.frame.name, texture: sprite.texture.key,
      })
    }
    for (const [identity, sprite] of fighters) remember(identity, sprite)
    for (const { event } of playback.beats) {
      const target = event.target
      if (!event.defeated || target.kind !== 'enemy' || this.actors.has(target.uid) || !visible(target.at)) continue
      const { x, y } = locate(target.at)
      const def = enemies[target.id]
      const ghost = scene.add.image(x, y, def.atlas ?? 'foes', def.art)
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
    const elapsed = now - this.playback.start
    this.effects.clear()
    for (const { sprite, origin, opacity, frame, texture } of this.actors.values()) {
      sprite.setPosition(origin.x, origin.y).setAlpha(opacity)
      if (sprite.texture.key !== texture || sprite.frame.name !== frame) sprite.setTexture(texture, frame)
    }
    this.playback.beats.forEach(({ event, delay }, index) => {
      const age = elapsed - delay
      const hitAge = age - impactTime
      const caption = this.labels[index]
      const targetVisible = this.visible(event.target.at)
      caption.setVisible(targetVisible && hitAge >= 0 && hitAge < captionTime)
      if (!targetVisible) return
      const targetPoint = this.locate(event.target.at)
      const attacker = event.attacker
      const direction = attacker ? offset(attacker.at, event.target.at) : { x: 0, y: 0 }
      const source = attacker && this.actors.get(key(attacker))
      if (event.melee && source && attacker && this.visible(attacker.at) && age >= 0 && age < 120 && !this.reduced) {
        const from = this.locate(attacker.at)
        const distance = 11 * Math.sin(Math.PI * age / 120)
        source.sprite.setPosition(from.x + direction.x * distance, from.y + direction.y * distance)
        if (attacker.kind === 'mio' && direction.y > 0 && direction.x === 0) source.sprite.setTexture(this.mioActions, 0)
      }
      if (age >= 35 && age < 100 && event.melee && !this.reduced) {
        const color = attacker?.kind === 'mio' ? 0x9aefda : 0xf090b4
        const x = targetPoint.x - direction.x * 11
        const y = targetPoint.y - direction.y * 11
        this.effects.lineStyle(event.critical ? 3 : 2, color, 1 - (age - 35) / 65)
          .lineBetween(x - direction.y * 6, y + direction.x * 6, x + direction.y * 7, y - direction.x * 7)
      }
      const target = this.actors.get(key(event.target))
      if (hitAge < 0) return
      if (target && event.defeated) {
        target.sprite.setAlpha(this.reduced ? 0 : 1 - clamp(hitAge / 135, 1))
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
}
