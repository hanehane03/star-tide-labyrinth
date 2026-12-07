import type { Point } from '../core/model.ts'

export const facilitySites = [
  { id: 'star-gate', name: '星門', x: 49, y: 30, art: 0 },
  { id: 'vault', name: '遺物倉庫', x: 76, y: 42, art: 1 },
  { id: 'forge', name: '星の工房', x: 24, y: 42, art: 2 },
  { id: 'shop', name: '道具屋', x: 76, y: 61.5, art: 3, planned: '道具の購入・売却' },
  { id: 'archive', name: '星の書庫', x: 24, y: 61.5, art: 4, planned: '図鑑閲覧' },
  { id: 'monument', name: '記憶の碑', x: 24, y: 81, art: 5, planned: '実績・称号・冒険記録' },
  { id: 'mio-room', name: 'ミオの部屋', x: 76, y: 81, art: 6, planned: '外見変更・BGM鑑賞' },
] as const

export const fieldWidth = 24
export const fieldHeight = 32
export const plazaStart = { x: 11, y: 26 }
export const roomStart = { x: 11, y: 27 }
export const roomExit = { x: 11, y: 29 }

// Inclusive row and column ranges matched to the floor in the 3:4 artwork.
type FloorBand = readonly [firstRow: number, lastRow: number, left: number, right: number]

function field(bands: readonly FloorBand[], obstacles: readonly FloorBand[] = []) {
  const tiles = Array<number>(fieldWidth * fieldHeight).fill(0)
  for (const [ranges, value] of [[bands, 1], [obstacles, 0]] as const) {
    for (const [first, last, left, right] of ranges) {
      for (let y = first; y <= last; y++) tiles.fill(value, y * fieldWidth + left, y * fieldWidth + right + 1)
    }
  }
  return { width: fieldWidth, height: fieldHeight, tiles }
}

export const plaza = field([
  [8, 8, 10, 13], [9, 24, 9, 14], [25, 26, 8, 15], [27, 29, 10, 13],
  [10, 10, 8, 15], [11, 12, 3, 20], [13, 14, 3, 20],
  [15, 16, 2, 3], [15, 16, 8, 15], [15, 16, 20, 20],
  [17, 20, 3, 20], [21, 22, 2, 3], [21, 22, 8, 15], [21, 22, 20, 20],
  [23, 24, 3, 20], [25, 25, 4, 19],
], [
  [10, 12, 4, 7], [10, 12, 16, 19],
  [16, 18, 4, 7], [16, 18, 16, 19],
  [22, 24, 4, 7], [22, 24, 16, 19],
])

const roomEntry: FloorBand[] = [[25, 27, 7, 16], [28, 30, 8, 15]]

function room(door: Point, station: Point, fixture: Point, label: string, bands: FloorBand[]) {
  return { door, station, fixture, label, field: field([...bands, ...roomEntry]) }
}

export const rooms = {
  'star-gate': room({ x: 11, y: 8 }, { x: 11, y: 15 }, { x: 12, y: 11 }, '星門を調べる', [
    [14, 15, 9, 14], [16, 16, 7, 16], [17, 17, 5, 18], [18, 24, 4, 19],
  ]),
  vault: room({ x: 17, y: 13 }, { x: 11, y: 19 }, { x: 12, y: 16 }, '保管箱', [
    [18, 19, 5, 18], [20, 23, 4, 19], [24, 25, 5, 18], [26, 27, 7, 17],
  ]),
  forge: room({ x: 6, y: 13 }, { x: 11, y: 18 }, { x: 12, y: 14 }, '作業台', [
    [16, 16, 8, 13], [17, 19, 7, 16], [20, 21, 6, 18], [22, 23, 4, 19], [24, 24, 6, 17],
  ]),
  shop: room({ x: 17, y: 20 }, { x: 11, y: 18 }, { x: 12, y: 14 }, 'カウンター', [
    [17, 18, 5, 18], [19, 21, 4, 19], [22, 22, 5, 18], [23, 24, 6, 17],
  ]),
  archive: room({ x: 6, y: 20 }, { x: 11, y: 17 }, { x: 12, y: 13 }, '閲覧台', [
    [15, 15, 7, 8], [15, 15, 15, 17], [16, 17, 7, 17], [18, 22, 7, 16], [23, 24, 5, 18],
  ]),
  monument: room({ x: 6, y: 25 }, { x: 11, y: 17 }, { x: 12, y: 13 }, '碑を調べる', [
    [16, 17, 5, 12], [18, 19, 4, 12], [20, 21, 4, 13], [22, 22, 5, 15],
    [23, 23, 6, 16], [24, 25, 7, 16],
  ]),
  'mio-room': room({ x: 17, y: 25 }, { x: 13, y: 18 }, { x: 14, y: 15 }, 'ミオの机', [
    [18, 19, 10, 18], [20, 22, 7, 20], [23, 24, 7, 19],
  ]),
}
