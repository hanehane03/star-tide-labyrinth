export interface Random { rng: number }

export function roll(state: Random, max: number): number {
  let n = state.rng || 0x6d2b79f5
  n ^= n << 13
  n ^= n >>> 17
  n ^= n << 5
  state.rng = n >>> 0
  return Math.floor(state.rng / 4294967296 * max)
}

export function choose<T>(state: Random, values: readonly T[]): T {
  return values[roll(state, values.length)]
}

export function weighted<T extends { weight: number }>(state: Random, values: readonly T[]): T {
  let ticket = roll(state, values.reduce((sum, value) => sum + value.weight, 0))
  for (const value of values) {
    ticket -= value.weight
    if (ticket < 0) return value
  }
  throw new Error('出現テーブルが空です')
}
