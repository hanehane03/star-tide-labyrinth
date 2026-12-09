import type { Dungeon } from './content.ts'

export const primordialSpire = {
  id: 'primordial-spire', name: '原初の星塔', floors: 99, carry: true, identified: false, identification: 'partial',
  boss: true, bossId: 'orrery-serpent', unlockAfter: 'drowned-sanctum', music: 'spire',
  specialFloors: ['treasure', 'lair', 'forge', 'phantom', 'mimics'],
} as const satisfies Dungeon

export const voidAbyss = {
  id: 'void-abyss', name: '虚空の深淵', floors: 99, carry: false, identified: false, identification: 'none',
  boss: true, bossId: 'nightglass-keeper', unlockAfter: 'drowned-sanctum', music: 'abyss',
  specialFloors: ['treasure', 'rest', 'spring', 'veil', 'erosion'],
} as const satisfies Dungeon

export const endlessCorridor = {
  id: 'endless-corridor', name: '無限回廊', floors: 1, endless: true, carry: true, identified: false, identification: 'partial',
  boss: false, unlockAfter: 'primordial-spire', music: 'endless',
  specialFloors: ['treasure', 'lair', 'spring', 'forge', 'mimics', 'phantom'],
} as const satisfies Dungeon

export const silentSanctum = {
  id: 'silent-sanctum', name: '静星の禁域', floors: 15, carry: true, identified: false, identification: 'none',
  noNaturalRecovery: true, boss: true, bossId: 'silent-vesper', unlockAfter: 'drowned-sanctum', music: 'silent',
  specialFloors: ['treasure', 'spring', 'veil', 'erosion'],
} as const satisfies Dungeon

export const endlessRules = { returnEvery: 10, milestone: 20, reward: 'endless-glass' } as const

export const lunarAltar = {
  id: 'lunar-altar', name: '月映の祭壇', floors: 6, carry: true, identified: true, identification: 'all',
  boss: true, bossId: 'lunar-oracle', unlockAfter: 'silent-sanctum', music: 'silent',
  specialFloors: ['treasure', 'spring', 'armory'],
} as const satisfies Dungeon
