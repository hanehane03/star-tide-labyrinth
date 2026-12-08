import { bankAmount, bankLimit, bankQuote, type BankMode } from '../core/bank.ts'
import type { Home } from '../core/model.ts'

export const bankSteps = [100, 500, 1000] as const

export function bankView(home: Home, mode: BankMode) {
  return `<div class="stat-grid bank-balances" aria-label="現在の残高">
    <div>手持ち星貨 <strong>${home.gold.toLocaleString('ja-JP')}</strong></div>
    <div>保管中の星貨 <strong>${home.bank.toLocaleString('ja-JP')}</strong></div></div>
    <div class="button-row tab-row" aria-label="星貨の移動">
      <button type="button" data-cmd="bank:deposit" aria-pressed="${mode === 'deposit'}" class="${mode === 'deposit' ? 'primary' : ''}">預け入れ</button>
      <button type="button" data-cmd="bank:withdraw" aria-pressed="${mode === 'withdraw'}" class="${mode === 'withdraw' ? 'primary' : ''}">引き出し</button></div>
    <div data-bank-mode="${mode}">
      <label class="bank-amount">金額
        <input name="bank-amount" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-describedby="bank-status">
      </label>
      <div class="button-row bank-steps">
        ${bankSteps.map(step => `<button type="button" data-cmd="bank-step:${step}">＋${step}</button>`).join('')}
        <button type="button" data-cmd="bank-step:all">全額</button></div>
      <div class="stat-grid bank-balances" aria-label="操作後の残高">
        <div>操作後の手持ち <strong data-bank-gold>—</strong></div>
        <div>操作後の保管 <strong data-bank-saved>—</strong></div></div>
      <p id="bank-status" role="status"></p>
      <div class="button-row"><button type="button" data-cmd="warehouse">倉庫へ</button>
        <button type="button" data-cmd="bank-transfer" class="primary" disabled>${mode === 'deposit' ? '預ける' : '引き出す'}</button></div>
    </div>`
}

export function bankPanel(sheet: HTMLDialogElement) {
  const root = sheet.querySelector<HTMLElement>('[data-bank-mode]')
  if (!root) return
  const input = root.querySelector<HTMLInputElement>('input[name="bank-amount"]')!
  const mode: BankMode = root.dataset.bankMode === 'withdraw' ? 'withdraw' : 'deposit'
  return { root, input, mode }
}

export function updateBank(panel: NonNullable<ReturnType<typeof bankPanel>>, home: Home, message = '') {
  const { root, input, mode } = panel
  const current = bankAmount(input.value)
  const quote = bankQuote(home, mode, current)
  const error = 'error' in quote
  root.querySelector('[data-bank-gold]')!.textContent = error ? '—' : quote.gold.toLocaleString('ja-JP')
  root.querySelector('[data-bank-saved]')!.textContent = error ? '—' : quote.bank.toLocaleString('ja-JP')
  root.querySelector('#bank-status')!.textContent = message || (error && input.value ? quote.error : '')
  input.setAttribute('aria-invalid', String(error && !!input.value))
  root.querySelector<HTMLButtonElement>('[data-cmd="bank-transfer"]')!.disabled = error
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-cmd^="bank-step:"]')) {
    const step = button.dataset.cmd!.split(':')[1]
    const next = step === 'all' ? bankLimit(home, mode) : (current ?? 0) + Number(step)
    button.disabled = 'error' in bankQuote(home, mode, next)
  }
}
