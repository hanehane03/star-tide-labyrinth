import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { applyAction } from '../src/core/turn.ts'
import { start } from '../src/core/profile.ts'
import { Conflict, decode, load, openStore, save } from '../src/save/store.ts'

test('3枠の独立、再起動でターン・位置・乱数・個体が完全に復元される', async () => {
  const db = await openStore()
  const slot = await load(db, 1)
  start(slot.profile, 123456)
  applyAction(slot.profile, { type: 'wait' })
  const revision = await save(db, 1, slot.profile, slot.revision)
  assert.equal(revision, 1)
  db.close()
  const restarted = await openStore()
  const snapshot = await load(restarted, 1)
  assert.deepEqual(snapshot.profile, slot.profile)
  assert.equal(snapshot.revision, revision)
  const a = structuredClone(snapshot.profile)
  applyAction(a, { type: 'wait' })
  applyAction(slot.profile, { type: 'wait' })
  assert.deepEqual(a, slot.profile)
  assert.equal((await load(restarted, 2)).profile.run, undefined)
  assert.equal((await load(restarted, 3)).profile.run, undefined)
  restarted.close()
})

test('同時書込みとトランザクション中断後も帰還・在庫の旧または新状態を保つ', async () => {
  const a = await openStore()
  const b = await openStore()
  const original = await load(a, 2)
  start(original.profile, 11)
  const rev = await save(a, 2, original.profile, original.revision)
  const after = structuredClone(original.profile)
  const token = after.run!.player.inventory.find(entry => entry.id === 'home')!
  applyAction(after, { type: 'use', uid: token.uid })
  const poisoned = { ...after, unserializable: () => {} }
  await assert.rejects(save(b, 2, poisoned, rev))
  assert.deepEqual((await load(a, 2)).profile, original.profile)
  await save(a, 2, after, rev)
  await assert.rejects(save(b, 2, original.profile, rev), Conflict)
  assert.deepEqual((await load(b, 2)).profile, after)
  a.close()
  b.close()
})

test('現行行が破損した場合に直前の確定状態を復旧し、不明スキーマを拒否する', async () => {
  const db = await openStore()
  const original = await load(db, 3)
  const saved = structuredClone(original.profile)
  saved.home.gold = 10
  await save(db, 3, saved, original.revision)
  const broken = { ...saved, version: 5 }
  const tx = db.transaction('slots', 'readwrite')
  tx.objectStore('slots').put({ revision: 2, current: broken, backup: saved }, 3)
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error) })
  const recovered = await load(db, 3)
  assert.equal(recovered.recovered, true)
  assert.deepEqual(recovered.profile, saved)
  assert.throws(() => decode(broken))
  db.close()
})
