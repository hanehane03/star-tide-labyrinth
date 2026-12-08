import type { Dungeon } from './content.ts'

export const primordialSpire = {
  id: 'primordial-spire', name: '原初の星塔', floors: 99, carry: true, identified: false, identification: 'partial',
  boss: false, unlockAfter: 'drowned-sanctum', music: 'spire',
  specialFloors: ['treasure', 'lair', 'forge', 'phantom', 'mimics'],
} as const satisfies Dungeon

export const voidAbyss = {
  id: 'void-abyss', name: '虚空の深淵', floors: 99, carry: false, identified: false, identification: 'none',
  boss: false, unlockAfter: 'drowned-sanctum', music: 'abyss',
  specialFloors: ['treasure', 'rest', 'spring', 'veil', 'erosion'],
} as const satisfies Dungeon
