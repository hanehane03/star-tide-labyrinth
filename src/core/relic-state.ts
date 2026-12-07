import { items, relicRules, relics, type Dungeon } from '../content/content.ts'
import type { Item, Player, Run } from './model.ts'
import { roll } from './random.ts'

export const identificationMode = (dungeon: Dungeon) => dungeon.identification ?? (dungeon.identified ? 'all' : 'none')

export function startingIdentification(dungeon: Dungeon, seed: number): Run['identification'] {
  if (identificationMode(dungeon) === 'all') return
  const aliases = relics.map(def => def.id)
  const rng = { rng: (seed ^ 0x9734ab21) >>> 0 }
  for (let i = aliases.length - 1; i > 0; i--) {
    const j = roll(rng, i + 1)
    const value = aliases[i]
    aliases[i] = aliases[j]
    aliases[j] = value
  }
  return { aliases, known: [] }
}

export function isUnknown(run: Pick<Run, 'identification'> | undefined, item: Item): boolean {
  return item.unidentified === true && run?.identification !== undefined && !run.identification.known.includes(item.id)
}

export function relicName(run: Pick<Run, 'identification'> | undefined, item: Item): string {
  if (!run?.identification || !isUnknown(run, item)) return items[item.id].name
  const index = run.identification.aliases.indexOf(item.id)
  return `未識別の遺物 ${String(index + 1).padStart(2, '0')}`
}

export function markFoundRelic(run: Pick<Run, 'depth' | 'rng' | 'dungeon' | 'identification'>, item: Item): Item {
  if (items[item.id].kind !== 'relic') return item
  const mode = identificationMode(run.dungeon)
  if (mode !== 'all' && run.identification) {
    const { aliases } = run.identification
    if (!aliases.includes(item.id)) aliases.push(item.id)
    if (mode === 'none' || aliases.indexOf(item.id) % relicRules.partialDivisor === 0) item.unidentified = true
  }
  const rng = { rng: (run.rng ^ Math.imul(item.uid, 0x9e3779b1)) >>> 0 }
  if (run.depth >= relicRules.erosionDepth && roll(rng, 100) < relicRules.erosionChance) item.eroded = true
  return item
}

export function knownErosion(item: Item): boolean { return item.eroded === true && item.erosionKnown === true }

export function bound(gear: Player['gear'], item: Item | undefined): boolean {
  return item?.eroded === true && Object.values(gear).includes(item.uid)
}

export function revealRelic(run: Run | undefined, item: Item): void {
  if (items[item.id].kind !== 'relic') return
  if (run?.identification && !run.identification.known.includes(item.id)) {
    const table = run.identification
    if (!table.aliases.includes(item.id)) table.aliases.push(item.id)
    table.known.push(item.id)
  }
  delete item.unidentified
  item.erosionKnown = true
}
