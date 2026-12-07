import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyDebug } from '../src/debug/actions.ts'
import { canWear, wear } from '../src/core/wardrobe.ts'
import { newProfile, start } from '../src/core/profile.ts'
import { stats } from '../src/core/turn.ts'
import { debugProfile, decode } from '../src/save/store.ts'

test('既定の装い、踏破解放、切り替えと保存、戦闘能力の据え置き', () => {
  const profile = newProfile()
  assert.ok(canWear(profile, 'voyage'))
  assert.ok(!wear(profile, 'moon'))
  profile.home.cleared = true
  assert.ok(wear(profile, 'moon'))
  assert.equal(decode(structuredClone(profile)).home.costume, 'moon')
  assert.ok(wear(profile, 'voyage'))
  assert.equal(profile.home.costume, undefined)
  const alternate = structuredClone(profile)
  assert.ok(wear(alternate, 'moon'))
  assert.ok(start(profile, 71) && start(alternate, 71))
  assert.deepEqual(stats(profile.run!.player), stats(alternate.run!.player))
  assert.ok(!wear(alternate, 'voyage'))
})

test('衣装の試着用解放は通常セーブに適用しない', () => {
  const normal = newProfile()
  const debug = debugProfile(normal)
  assert.ok(applyDebug(normal, { type: 'wardrobe-kit' }))
  assert.equal(applyDebug(debug, { type: 'wardrobe-kit' }), undefined)
  assert.ok(wear(debug, 'moon'))
  assert.equal(decode(structuredClone(debug), true).home.costume, 'moon')
  assert.equal(normal.home.costume, undefined)
  assert.ok(!canWear(normal, 'moon'))
})
