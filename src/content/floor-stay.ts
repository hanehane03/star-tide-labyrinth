export const floorStay = { warning: 1200, severe: 1600, collapse: 2000, grace: 5 } as const

export function floorStayWarning(turn: number) {
  if (turn === floorStay.warning) return '星灯がかすかに揺れた。この階に長くいるようだ。'
  if (turn === floorStay.severe) return '迷宮の気配が濃くなってきた。階段か帰還手段を探そう。'
}
