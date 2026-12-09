import type Phaser from 'phaser'
import type { Point, Run } from '../core/model.ts'
import { shopInside, shopWanted } from '../core/dungeon-shop.ts'
import { index, inside } from '../world/grid.ts'
import { shallowWater } from '../world/flood.ts'
import type { DungeonTheme } from './dungeon-themes.ts'
import { enemies } from '../content/content.ts'
import type { Atlas } from './art.ts'

const enemyRows = ['slime', 'crab', 'bat']
const poses = ['idle', 'move', 'strike', 'hurt', 'defeat'] as const

export function enemyPose(id: string, corridor: boolean, pose: typeof poses[number] = 'idle'): [Atlas, number] | undefined {
  const def = enemies[id]
  const atlas = def.atlas
  const frame = poses.indexOf(pose)
  if (atlas?.startsWith('finalFoes') || atlas === 'foesTide' || atlas === 'foesWeft' || atlas === 'foesVeil' || atlas === 'bossTide' || atlas === 'bossStars') {
    return [atlas, def.art + frame]
  }
  const row = corridor ? enemyRows.indexOf(id) : -1
  if (row >= 0) return ['corridorFoes', row * poses.length + frame]
}

type Light = Point & { warm: boolean; phase: number }

export class DungeonTerrain {
  private texture: Phaser.Textures.CanvasTexture
  private tiles: CanvasImageSource
  private props: CanvasImageSource
  private beacons: CanvasImageSource
  private lights: Light[] = []
  private shallows: Point[] = []
  private theme?: DungeonTheme
  private lightTick = -1
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(private scene: Phaser.Scene, private cols: number, private rows: number, private size: number) {
    this.texture = scene.textures.createCanvas('dungeon-terrain-buffer', cols * size, rows * size)!
    this.tiles = scene.textures.get('corridorTerrain').getSourceImage() as CanvasImageSource
    this.props = scene.textures.get('corridorProps').getSourceImage() as CanvasImageSource
    this.beacons = scene.textures.get('terrainBeacons').getSourceImage() as CanvasImageSource
  }

  paint(run: Run, origin: Point, layer: Phaser.GameObjects.Container, theme?: DungeonTheme) {
    const ctx = this.texture.getContext()
    const { floor } = run
    const t = this.size
    ctx.clearRect(0, 0, this.cols * t, this.rows * t)
    ctx.imageSmoothingEnabled = false
    const known = (p: Point) => inside(floor, p) && floor.known[index(floor, p)] === 1
    const open = (p: Point) => known(p) && !!floor.tiles[index(floor, p)]
    const wall = (p: Point) => known(p) && !open(p)
    const lit = (p: Point) => known(p) && floor.visible[index(floor, p)] === 1
    const tile = (source: CanvasImageSource, cols: number, frame: number, x: number, y: number, extent = t, flip = false) => {
      if (flip) { ctx.save(); ctx.translate(2 * x + extent, 0); ctx.scale(-1, 1) }
      ctx.drawImage(source, frame % cols * t, Math.floor(frame / cols) * t, t, t, x, y, extent, extent)
      if (flip) ctx.restore()
    }
    const terrain = theme ? this.scene.textures.get(theme.atlas).getSourceImage() as CanvasImageSource : this.tiles
    const columns = theme ? 5 : 3
    const first = theme ? theme.row * columns : 0
    const flooded = run.dungeon.id === 'drowned-sanctum'
    this.lights = []
    this.shallows = []
    this.theme = theme
    const inView = ({ x, y }: Point) => x >= 0 && y >= 0 && x < this.cols * t && y < this.rows * t
    for (const room of floor.rooms) {
      const center = room.x + Math.floor(room.w / 2)
      const y = room.y - 1
      const x = [center, center - 1, center + 1].find(x => wall({ x, y }) && open({ x, y: y + 1 }))
      if (x === undefined || !lit({ x, y })) continue
      const phase = (x * 7 + y * 13) % 31
      this.lights.push({ x: (x - origin.x) * t + t / 2, y: (y - origin.y) * t + t / 2, phase, warm: phase % 2 === 0 })
    }
    const litTiles = new Path2D()
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const p = { x: origin.x + col, y: origin.y + row }
        if (!known(p)) continue
        const x = col * t
        const y = row * t
        const north = { x: p.x, y: p.y - 1 }
        const south = { x: p.x, y: p.y + 1 }
        const west = { x: p.x - 1, y: p.y }
        const east = { x: p.x + 1, y: p.y }
        const pattern = Math.abs((Math.imul(p.x + 73, 73856093) ^ Math.imul(p.y + 41, 19349663)) % 11)
        if (open(p)) {
          const passage = (wall(west) && wall(east)) || (wall(north) && wall(south))
          const water = flooded && floor.tiles[index(floor, p)] === shallowWater
          const appearance = theme ? (water || !flooded && (passage || pattern < 2) ? 1 : 0)
            : passage ? 2 : pattern > 3 ? 0 : pattern === 3 ? 2 : 1
          tile(terrain, columns, first + appearance, x, y)
          if (water && lit(p) && pattern < 4) this.shallows.push({ x, y })
          if (wall(north)) this.shadow(ctx, x, y, t, 10, false)
          if (wall(west)) this.shadow(ctx, x, y, t, 5, true)
          if (shopInside(run, p)) {
            ctx.fillStyle = shopWanted(run) ? '#b447582e' : '#ce9a4133'
            ctx.fillRect(x, y, t, t)
          }
        } else {
          const front = open(south)
          const end = open(east) || open(west)
          const wallFrame = theme ? (front ? end ? 3 : 2 : 4) : front ? end ? 4 : 3 : 5
          tile(terrain, columns, first + wallFrame, x, y, t, !!theme && front && open(west) && !open(east))
          if (theme && !front) {
            ctx.fillStyle = '#0b112937'
            ctx.fillRect(x, y, t, t)
          }
          if (!front && end) {
            ctx.fillStyle = '#86a1b34d'
            ctx.fillRect(x + (open(east) ? t - 2 : 0), y, 2, t)
          }
        }
        if (lit(p)) litTiles.rect(x, y, t, t)
        else {
          ctx.fillStyle = '#080d1c9e'
          ctx.fillRect(x, y, t, t)
        }
      }
    }
    ctx.save()
    ctx.clip(litTiles)
    for (const { x, y, warm } of this.lights) {
      const radius = 54
      const glow = ctx.createRadialGradient(x, y, 1, x, y + 11, radius)
      glow.addColorStop(0, theme ? theme.glow + '58' : warm ? '#ffc47870' : '#7ef7dc60')
      glow.addColorStop(0.45, theme ? theme.glow + '20' : warm ? '#e9a0562d' : '#2dd8bf26')
      glow.addColorStop(1, '#b1c4e400')
      ctx.fillStyle = glow
      ctx.fillRect(x - radius, y + 11 - radius, radius * 2, radius * 2)
      if (theme) tile(this.beacons, 3, theme.beacon, x - 13, y - 16, 26)
      else tile(this.props, 4, warm ? 4 : 3, x - 12, y - 16, 24)
    }
    ctx.restore()
    this.lights = this.lights.filter(inView)
    this.lightTick = -1
    const image = this.scene.add.image(0, 0, this.texture.key).setOrigin(0)
    layer.add(image)
  }

  glimmer(graphics: Phaser.GameObjects.Graphics, time: number) {
    const tick = Math.floor(time / 120)
    if (tick === this.lightTick) return
    this.lightTick = tick
    graphics.clear()
    if (this.reduced.matches) return
    for (const { x, y, warm, phase } of this.lights) {
      const cycle = (tick + phase) % 22
      if (cycle >= 11) continue
      const alpha = 0.45 * Math.sin(cycle / 11 * Math.PI)
      graphics.fillStyle(this.theme?.spark ?? (warm ? 0xffd294 : 0xa2ffe5), alpha).fillRect(x + 4, y + 1 - cycle, 1, 2)
    }
    for (const { x, y } of this.shallows) {
      const cycle = (tick + x + y) % 16
      if (cycle < 8) graphics.fillStyle(0xa5e4ff, 0.20 * Math.sin(Math.PI * cycle / 8)).fillRect(x + 6 + cycle, y + 19, 8, 1)
    }
  }

  private shadow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, length: number, horizontal: boolean) {
    const shade = ctx.createLinearGradient(x, y, x + (horizontal ? length : 0), y + (horizontal ? 0 : length))
    shade.addColorStop(0, '#081020aa')
    shade.addColorStop(1, '#08102000')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, horizontal ? length : size, horizontal ? size : length)
  }
}
