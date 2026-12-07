import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Floor, Point } from '../src/core/model.ts'
import { add, canStep, directions, index, offset, safePath } from '../src/world/grid.ts'

function floor(): Floor {
  const width = 11
  const height = 11
  const room: Floor = {
    width, height, tiles: Array(width * height).fill(0), known: Array(width * height).fill(1),
    visible: Array(width * height).fill(1), rooms: [], enemies: [], ground: [], traps: [], chests: [],
    start: { x: 0, y: 0 }, exit: { x: 0, y: 0 },
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) room.tiles[index(room, { x, y })] = 1
  }
  return room
}

function legalPath(room: Floor, start: Point, end: Point, steps: number): Point[] {
  const path = safePath(room, start, end)
  assert.equal(path.length, steps)
  assert.deepEqual(path.at(-1), end)
  let previous = start
  for (const point of path) {
    assert.ok(canStep(room, previous, point), `${JSON.stringify(previous)} → ${JSON.stringify(point)}`)
    previous = point
  }
  return path
}

test('遮るものがなければ上下左右と斜め4方向に各マス1ターンで直進する', () => {
  const room = floor()
  const start = { x: 5, y: 5 }
  for (const direction of directions) {
    const straight = [1, 2, 3, 4].map(steps => add(start, { x: direction.x * steps, y: direction.y * steps }))
    assert.deepEqual(safePath(room, start, straight[3]), straight, `direction: ${JSON.stringify(direction)}`)
  }
})

test('直線からのずれが同じ最短経路では方向転換を減らす', () => {
  const room = floor()
  const start = { x: 2, y: 2 }
  const path = legalPath(room, start, { x: 6, y: 4 }, 4)
  let previous = start
  let direction: Point | undefined
  let changes = 0
  for (const point of path) {
    assert.ok(Math.abs(2 * (point.y - start.y) - (point.x - start.x)) <= 1)
    const next = offset(previous, point)
    if (direction && (next.x !== direction.x || next.y !== direction.y)) changes++
    direction = next
    previous = point
  }
  assert.equal(changes, 2)
})

test('障害物があっても必要な迂回を最短ターン数で行う', () => {
  const room = floor()
  const start = { x: 2, y: 4 }
  const end = { x: 8, y: 4 }
  for (let y = 2; y <= 6; y++) room.tiles[index(room, { x: 5, y })] = 0
  const path = legalPath(room, start, end, 8)
  assert.ok(path.some(point => point.x === 5 && (point.y === 1 || point.y === 7)))
})

test('曲がり角越しの斜めは使わず、両方の出口がふさがれば経路なし', () => {
  const room = floor()
  const start = { x: 2, y: 2 }
  const end = { x: 4, y: 4 }
  room.tiles[index(room, { x: 3, y: 2 })] = 0
  assert.notDeepEqual(legalPath(room, start, end, 3)[0], { x: 3, y: 3 })
  for (let y = 1; y < room.height - 1; y++) room.tiles[index(room, { x: 3, y })] = 0
  assert.deepEqual(safePath(room, start, end), [])
})

test('直線上に発見済みの罠や未探索のマスがあれば、そのマスを迂回する', () => {
  const room = floor()
  const start = { x: 2, y: 4 }
  const end = { x: 8, y: 4 }
  room.traps.push({ x: 4, y: 4, id: 'spike', shown: true })
  room.known[index(room, { x: 6, y: 4 })] = 0
  const path = legalPath(room, start, end, 6)
  assert.ok(path.every(point => point.y !== 4 || (point.x !== 4 && point.x !== 6)))
})
