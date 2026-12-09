export interface DungeonTheme {
  atlas: 'terrainTide' | 'terrainDepth' | 'terrainFar'
  row: number
  beacon: number
  glow: string
  spark: number
}

export const dungeonThemes: Readonly<Record<string, DungeonTheme | undefined>> = {
  'blue-ruins': { atlas: 'terrainTide', row: 0, beacon: 0, glow: '#ffc588', spark: 0xffc588 },
  'moon-maze': { atlas: 'terrainTide', row: 1, beacon: 1, glow: '#d0b8ff', spark: 0xd0b8ff },
  'astral-sanctum': { atlas: 'terrainTide', row: 2, beacon: 2, glow: '#ffdb9a', spark: 0xffdb9a },
  'drowned-sanctum': { atlas: 'terrainDepth', row: 0, beacon: 3, glow: '#f3bdb7', spark: 0xf3bdb7 },
  'primordial-spire': { atlas: 'terrainDepth', row: 1, beacon: 4, glow: '#8fead7', spark: 0x8fead7 },
  'void-abyss': { atlas: 'terrainDepth', row: 2, beacon: 5, glow: '#d2a4ff', spark: 0xd2a4ff },
  'endless-corridor': { atlas: 'terrainFar', row: 0, beacon: 6, glow: '#8ee4ff', spark: 0x8ee4ff },
  'silent-sanctum': { atlas: 'terrainFar', row: 1, beacon: 7, glow: '#f3c2b0', spark: 0xf3c2b0 },
  'lunar-altar': { atlas: 'terrainFar', row: 2, beacon: 8, glow: '#bbc2ff', spark: 0xbbc2ff },
}
