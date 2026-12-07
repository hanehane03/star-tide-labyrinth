import type { Point } from '../core/model.ts'
import { directions, offset, same, shortestPath } from '../world/grid.ts'
import { fieldHeight, fieldWidth, plaza, plazaStart } from '../world/harbor.ts'

export function position(point: Point) {
  return `--left:${(point.x + 0.5) / fieldWidth * 100}%;--top:${(point.y + 0.5) / fieldHeight * 100}%`
}

export class HarborWalk {
  point = plazaStart
  private facing = 0
  private grid = plaza
  private sprite?: HTMLElement
  private target?: HTMLElement
  private root?: HTMLElement
  private update?: () => void
  private path: Point[] = []
  private onArrival?: () => void
  private frame?: number
  private step?: { to: Point; started: number; duration: number }
  private walkStarted = 0

  get moving() { return this.step !== undefined }

  mount(root: HTMLElement, grid: typeof plaza, update: () => void) {
    this.cancel()
    this.root = root
    this.sprite = root.querySelector<HTMLElement>('.field-mio')!
    this.target = root.querySelector<HTMLElement>('.field-target')!
    this.grid = grid
    this.update = update
    this.refresh()
  }

  unmount() {
    this.cancel()
    this.root = this.sprite = this.target = undefined
    this.update = undefined
  }

  place(point: Point, facing = 0) {
    this.cancel()
    this.point = point
    this.facing = facing
    this.refresh()
  }

  cancel() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = this.step = this.onArrival = undefined
    this.path = []
    this.refresh()
  }

  aim(clientX: number, clientY: number) {
    if (!this.root) return
    const { left, top, width, height } = this.root.getBoundingClientRect()
    this.go({ x: Math.floor((clientX - left) * fieldWidth / width), y: Math.floor((clientY - top) * fieldHeight / height) })
  }

  go(to: Point, onArrival?: () => void) {
    const from = this.step?.to ?? this.point
    const path = shortestPath(this.grid, from, to)
    if (!path.length && !same(from, to)) return
    this.path = path
    this.onArrival = onArrival
    if (this.target) {
      this.target.setAttribute('style', position(to))
      this.target.hidden = !path.length && !this.moving
    }
    if (!this.step) {
      const now = performance.now()
      this.walkStarted = now
      this.advance(now)
    }
  }

  private advance(now: number) {
    const to = this.path.shift()
    if (!to) {
      const arrived = this.onArrival
      this.cancel()
      arrived?.()
      return
    }
    this.facing = directions.findIndex(dir => same(dir, offset(this.point, to)))
    this.step = { to, started: now, duration: 67 * (to.x !== this.point.x && to.y !== this.point.y ? Math.SQRT2 : 1) }
    this.refresh()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    const step = this.step!
    const progress = Math.min(1, Math.max(0, (now - step.started) / step.duration))
    if (progress === 1) {
      this.point = step.to
      this.advance(step.started + step.duration)
      return
    }
    this.paint({
      x: this.point.x + (step.to.x - this.point.x) * progress,
      y: this.point.y + (step.to.y - this.point.y) * progress,
    }, 1 - Math.floor((now - this.walkStarted) / 90) % 2)
    this.frame = requestAnimationFrame(this.tick)
  }

  private refresh() {
    if (!this.root || !this.target) return
    this.root.dataset.cell = `${this.point.x},${this.point.y}`
    this.root.toggleAttribute('data-moving', this.moving)
    if (!this.moving) {
      this.target.hidden = true
      this.paint(this.point, 0)
    }
    this.update?.()
  }

  private paint(at: Point, gait: number) {
    const frame = this.facing * 2 + gait
    if (!this.sprite) return
    this.sprite.style.cssText = `${position(at)};--sprite-x:${(frame % 4) / 3 * 100}%;--sprite-y:${Math.floor(frame / 4) / 3 * 100}%;z-index:${Math.floor(at.y) + 2}`
  }
}
