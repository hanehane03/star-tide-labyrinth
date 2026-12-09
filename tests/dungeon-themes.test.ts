import assert from 'node:assert/strict'
import { test } from 'node:test'
import { corridor, dungeons } from '../src/content/content.ts'
import { dungeonThemes } from '../src/ui/dungeon-themes.ts'

test('星灯の回廊を除く全ダンジョンに固有の地形行と灯りを割り当てる', () => {
  assert.deepEqual(Object.keys(dungeonThemes).sort(), dungeons.filter(dungeon => dungeon.id !== corridor.id).map(dungeon => dungeon.id).sort())
  const regions = Object.values(dungeonThemes).filter(theme => theme !== undefined)
  assert.equal(new Set(regions.map(theme => `${theme.atlas}:${theme.row}`)).size, regions.length)
  assert.equal(new Set(regions.map(theme => theme.beacon)).size, regions.length)
  for (const theme of regions) {
    assert.ok(theme.row >= 0 && theme.row < 3)
    assert.ok(theme.beacon >= 0 && theme.beacon < 9)
    assert.equal(Number.parseInt(theme.glow.slice(1), 16), theme.spark)
  }
})
