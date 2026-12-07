import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canStep, same, shortestPath, walkable } from '../src/world/grid.ts'
import { fieldHeight, fieldWidth, plaza, plazaStart, roomExit, rooms, roomStart } from '../src/world/harbor.ts'

test('広場の全入口に到達でき、建物・樹木・水面は通れない', () => {
  for (const { door } of Object.values(rooms)) {
    const path = shortestPath(plaza, plazaStart, door)
    assert.deepEqual(path.at(-1), door)
    assert.ok(path.every((point, i) => canStep(plaza, path[i - 1] ?? plazaStart, point)))
  }
  for (const obstacle of [{ x: 5, y: 11 }, { x: 18, y: 17 }, { x: 2, y: 9 }, { x: 19, y: 28 }]) {
    assert.equal(walkable(plaza, obstacle), false)
    assert.deepEqual(shortestPath(plaza, plazaStart, obstacle), [])
  }
  const across = shortestPath(plaza, { x: 3, y: 14 }, { x: 3, y: 19 })
  assert.deepEqual(across.at(-1), { x: 3, y: 19 })
  assert.equal(canStep(plaza, { x: 3, y: 16 }, { x: 4, y: 17 }), false)
})

test('全室内で設備と出口に到達でき、歩行可能な床が孤立しない', () => {
  for (const [name, { field, station, fixture }] of Object.entries(rooms)) {
    assert.deepEqual(shortestPath(field, roomStart, station).at(-1), station, name)
    assert.deepEqual(shortestPath(field, station, roomExit).at(-1), roomExit, name)
    assert.equal(walkable(field, fixture), false, name)
    for (let y = 0; y < fieldHeight; y++) {
      for (let x = 0; x < fieldWidth; x++) {
        const point = { x, y }
        if (walkable(field, point) && !same(roomStart, point)) {
          assert.deepEqual(shortestPath(field, roomStart, point).at(-1), point, name)
        }
      }
    }
  }
})
