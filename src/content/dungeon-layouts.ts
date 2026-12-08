type Layout = {
  columns: number; rows: number; dx: number; dy: number; width: number; height: number
  tile?: number; floodedTiles?: true; terrainAtlas?: 'spireArt' | 'abyssArt' | 'endlessArt' | 'silentArt'
}

const old: Layout = { columns: 3, rows: 3, dx: 9, dy: 7, width: 29, height: 23 }
const layouts: Record<string, Layout> = {
  'blue-ruins': { columns: 4, rows: 2, dx: 8, dy: 9, width: 35, height: 21, tile: 0 },
  'moon-maze': { columns: 2, rows: 4, dx: 12, dy: 6, width: 26, height: 27, tile: 1 },
  'drowned-sanctum': { columns: 4, rows: 3, dx: 8, dy: 8, width: 35, height: 26, floodedTiles: true },
  'primordial-spire': { columns: 3, rows: 4, dx: 9, dy: 7, width: 29, height: 29, terrainAtlas: 'spireArt' },
  'void-abyss': { columns: 4, rows: 3, dx: 9, dy: 8, width: 37, height: 26, terrainAtlas: 'abyssArt' },
  'endless-corridor': { columns: 4, rows: 3, dx: 9, dy: 8, width: 37, height: 27, terrainAtlas: 'endlessArt' },
  'silent-sanctum': { columns: 3, rows: 3, dx: 10, dy: 8, width: 30, height: 25, terrainAtlas: 'silentArt' },
  'lunar-altar': { columns: 3, rows: 3, dx: 9, dy: 7, width: 29, height: 23, terrainAtlas: 'silentArt' },
}

export const dungeonLayout = (id: string): Layout => layouts[id] ?? old
