import type { Home } from './model.ts'

export type BankMode = 'deposit' | 'withdraw'
type Balance = Pick<Home, 'gold' | 'bank'>

export function bankAmount(value: string): number | undefined {
  if (!/^[0-9０-９]+$/.test(value)) return
  const parsed = Number(value.replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10)))
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

export function bankLimit(balance: Balance, mode: BankMode) {
  return mode === 'deposit' ? balance.gold : balance.bank
}

export function bankQuote(balance: Balance, mode: BankMode, amount?: number): Balance | { error: string } {
  if (amount === undefined || !Number.isSafeInteger(amount) || amount <= 0) return { error: '1以上の整数を入力してください。' }
  if (amount > bankLimit(balance, mode)) {
    return { error: mode === 'deposit' ? '手持ちの星貨を超えています。' : '保管中の星貨を超えています。' }
  }
  const delta = mode === 'deposit' ? -amount : amount
  const after = { gold: balance.gold + delta, bank: balance.bank - delta }
  if (!Number.isSafeInteger(after.gold) || !Number.isSafeInteger(after.bank)) return { error: '移動後の残高が上限を超えます。' }
  return after
}

export function moveGold(home: Balance, mode: BankMode, amount: number): boolean {
  const quote = bankQuote(home, mode, amount)
  if ('error' in quote) return false
  Object.assign(home, quote)
  return true
}
