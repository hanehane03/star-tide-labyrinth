import { items, rarities, type Ability } from '../content/content.ts'
import type { Item } from '../core/model.ts'

export const families = ['星', '潮', '月', '虚', '機', '霊', '原初'] as const
const familyByAbility: Record<Ability, typeof families[number]> = {
  keen: '星', first: '星', mender: '星', shell: '潮', reflect: '潮', wade: '潮',
  lucid: '月', haste: '月', leech: '虚', ration: '虚', hurl: '機', trapward: '機',
  focus: '機', scout: '霊', antidote: '霊', loot: '霊', sever: '原初', deflect: '原初',
}

export function storageFamily(value: Item) {
  const def = items[value.id]
  return def.kind === 'relic' ? familyByAbility[def.passive] : ''
}

export type VaultQuery = { name: string; kind: string; family: string; rarity: string; order: string; upgrade: string; favorites: boolean }
const collator = new Intl.Collator('ja')
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ja')

export function filterVault(values: readonly Item[], query: VaultQuery) {
  const name = normalize(query.name.trim())
  return values.filter(value => {
    const def = items[value.id]
    return (!name || normalize(def.name).includes(name)) && (!query.kind || def.kind === query.kind) &&
      (!query.family || storageFamily(value) === query.family) && (!query.rarity || def.kind === 'relic' && String(def.rarity) === query.rarity) &&
      (!query.upgrade || def.kind === 'relic' && (query.upgrade === 'positive' ? value.upgrade > 0 : query.upgrade === 'negative' ? value.upgrade < 0 : value.upgrade === 0)) &&
      (!query.favorites || value.favorite)
  }).sort((a, b) => {
    const left = items[a.id], right = items[b.id]
    if (query.order === 'new') return b.uid - a.uid
    if (query.order === 'kind' && left.kind !== right.kind) return left.kind.localeCompare(right.kind)
    if (query.order === 'family') {
      const compare = collator.compare(storageFamily(a), storageFamily(b))
      if (compare) return compare
    }
    if (query.order === 'upgrade' && a.upgrade !== b.upgrade) return b.upgrade - a.upgrade
    if (query.order === 'rarity') {
      const compare = (right.kind === 'relic' ? right.rarity : -1) - (left.kind === 'relic' ? left.rarity : -1)
      if (compare) return compare
    }
    return collator.compare(left.name, right.name) || a.uid - b.uid
  })
}

export function vaultOptions(query: VaultQuery) {
  const select = (label: string, key: keyof VaultQuery, entries: readonly (readonly [string, string])[]) =>
    `<label>${label}<select aria-label="${label}" data-vault="${key}">${entries.map(([value, title]) =>
      `<option value="${value}"${query[key] === value ? ' selected' : ''}>${title}</option>`).join('')}</select></label>`
  return `<details class="vault-filters"><summary>絞り込み・並べ替え</summary><div class="vault-grid">
    ${select('種類', 'kind', [['', 'すべて'], ['relic', '遺物'], ['supply', '消耗品'], ['bag', '収納']])}
    ${select('系統', 'family', [['', 'すべて'], ...families.map(name => [name, name] as const)])}
    ${select('希少性', 'rarity', [['', 'すべて'], ...rarities.map((name, i) => [String(i), name] as const)])}
    ${select('強化値', 'upgrade', [['', 'すべて'], ['positive', '＋'], ['zero', '0'], ['negative', '－']])}
    ${select('並べ替え', 'order', [['name', '名前'], ['new', '入手順'], ['kind', '種類'], ['family', '系統'], ['rarity', '希少性'], ['upgrade', '強化値']])}
    <label class="vault-favorites"><input type="checkbox" data-vault="favorites" ${query.favorites ? 'checked' : ''}>お気に入り</label>
    </div></details>`
}
