import { bags, dungeons, enemies, forgeRecipes, relics, supplies, trapList } from '../src/content/content.ts'
import { bosses } from '../src/content/bosses.ts'
import { resonances } from '../src/content/resonances.ts'
import { specialFloors } from '../src/content/special-floors.ts'
import { achievements } from '../src/core/adventure.ts'
import { tracks } from '../src/audio/music.ts'

const totals = [
  ['ダンジョン', dungeons.length, 10], ['遺物', relics.length, 150],
  ['敵', Object.keys(enemies).filter(id => !Object.hasOwn(bosses, id)).length, 80],
  ['消耗品・道具', supplies.length, 60], ['収納装備', bags.length, 10], ['罠', trapList.length, 20],
  ['ボス', Object.keys(bosses).length, 6], ['共鳴', resonances.length, 30], ['特殊合成', forgeRecipes.length, 20],
  ['特殊フロア', Object.keys(specialFloors).length, 10], ['実績・称号', achievements.length, 100],
  ['BGM', Object.keys(tracks).length, 15],
]
console.table(totals.map(([種別, 実装済み, 目標下限]) => ({ 種別, 実装済み, 目標下限,
  達成率: `${Math.round(実装済み / 目標下限 * 1000) / 10}%`, 残り: Math.max(0, 目標下限 - 実装済み) })))
