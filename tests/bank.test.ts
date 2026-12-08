import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { bankAmount, bankQuote, moveGold } from '../src/core/bank.ts'
import { load, openStore, save } from '../src/save/store.ts'

test('金額は正の整数だけを受け付け、全角の数字も扱える', () => {
  assert.equal(bankAmount('125'), 125)
  assert.equal(bankAmount('１２５'), 125)
  for (const text of ['', '0', '-100', '+100', '12.5', '1e3', '1,000', ' 15 ', '星貨', '9007199254740992']) {
    assert.equal(bankAmount(text), undefined, text)
  }
})

test('入出金は両残高を同時に更新し、残高超過・不正額・桁あふれでは残高を維持する', () => {
  const balances = { gold: 1732, bank: 150 }
  assert.deepEqual(bankQuote(balances, 'deposit', 123), { gold: 1609, bank: 273 })
  assert.ok(moveGold(balances, 'deposit', 123))
  assert.ok(moveGold(balances, 'withdraw', 77))
  assert.deepEqual(balances, { gold: 1686, bank: 196 })
  assert.ok(!moveGold(balances, 'deposit', 1687))
  assert.ok(!moveGold(balances, 'withdraw', 197))
  for (const amount of [0, -3, 12.5, Infinity, NaN]) assert.ok(!moveGold(balances, 'withdraw', amount))
  assert.deepEqual(balances, { gold: 1686, bank: 196 })
  assert.ok(moveGold(balances, 'withdraw', 196))
  assert.ok(moveGold(balances, 'deposit', 1882))
  assert.deepEqual(balances, { gold: 0, bank: 1882 })
  const capped = { gold: 1, bank: Number.MAX_SAFE_INTEGER }
  assert.ok(!moveGold(capped, 'deposit', 1))
  assert.equal(capped.gold, 1)
})

test('任意額の取引結果を倉庫セーブに書き込み、開き直して両残高を復元する', async () => {
  const db = await openStore()
  const slot = await load(db, 1)
  slot.profile.home.gold = 800
  slot.profile.home.bank = 250
  assert.ok(moveGold(slot.profile.home, 'deposit', 73))
  await save(db, 1, slot.profile, slot.revision)
  db.close()
  const reopened = await openStore()
  try {
    const { profile } = await load(reopened, 1)
    assert.deepEqual([profile.home.gold, profile.home.bank], [727, 323])
  } finally {
    reopened.close()
  }
})
