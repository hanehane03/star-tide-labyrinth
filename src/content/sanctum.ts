import type { Dungeon, Relic } from './content.ts'

export const drownedSanctum = {
  id: 'drowned-sanctum', name: '深星の聖域', floors: 50, carry: true, identified: false, identification: 'partial',
  boss: true, bossId: 'coral-sentry', unlockAfter: 'moon-maze', specialFloors: ['treasure', 'lair', 'spring', 'rest', 'phantom', 'tidepool', 'erosion'],
  music: 'drowned',
} as const satisfies Dungeon

export const undertowSigil: Relic = {
  id: 'undertow-sigil', name: '淵潮の水晶', kind: 'relic', min: 8, weight: 3, rarity: 3, art: 3,
  atlas: 'sanctumArt', onlyIn: drownedSanctum.id, attack: 1, defense: 2, passive: 'wade',
  lore: '水没した観測所で、なお潮の高さを記録し続けた水晶。浅瀬を星力を失わずに歩ける。',
  effect: { type: 'food', power: 24 }, sockets: 2,
}
