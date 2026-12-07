type Layout = {
  columns: number; rows: number; dx: number; dy: number; width: number; height: number
  extraEnemies: number; extraSupplies: number; tile?: number
}

const old: Layout = { columns: 3, rows: 3, dx: 9, dy: 7, width: 29, height: 23, extraEnemies: 0, extraSupplies: 0 }
const layouts: Record<string, Layout> = {
  'blue-ruins': { columns: 4, rows: 2, dx: 8, dy: 9, width: 35, height: 21, extraEnemies: 2, extraSupplies: 0, tile: 0 },
  'moon-maze': { columns: 2, rows: 4, dx: 12, dy: 6, width: 26, height: 27, extraEnemies: 0, extraSupplies: 2, tile: 1 },
}

export const dungeonLayout = (id: string): Layout => layouts[id] ?? old
