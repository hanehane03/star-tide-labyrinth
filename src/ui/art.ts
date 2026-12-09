import walk from '../assets/mio-walk.webp?url'
import actions from '../assets/mio-actions.webp?url'
import moonWalk from '../assets/mio-moon-walk.webp?url'
import moonActions from '../assets/mio-moon-actions.webp?url'
import mioAttack from '../assets/mio-attack.webp?url'
import moonAttack from '../assets/mio-moon-attack.webp?url'
import mioDialogue from '../assets/mio-dialogue.webp?url'
import moonDialogue from '../assets/mio-moon-dialogue.webp?url'
import foes from '../assets/enemies.webp?url'
import shopFoes from '../assets/shop-foes.webp?url'
import bossArt from '../assets/boss.webp?url'
import tideFoes from '../assets/tide-foes.webp?url'
import tideLoot from '../assets/tide-loot.webp?url'
import sanctumArt from '../assets/sanctum.webp?url'
import depthsArt from '../assets/depths.webp?url'
import craftArt from '../assets/craft.webp?url'
import trapArt from '../assets/deep-traps.webp?url'
import trialLoot from '../assets/trial-loot.webp?url'
import lunarArt from '../assets/lunar.webp?url'
import special from '../assets/special.webp?url'
import loot from '../assets/loot.webp?url'
import supplies from '../assets/supplies.webp?url'
import forge from '../assets/forge.webp?url'
import ritual from '../assets/ritual.webp?url'
import tiles from '../assets/tiles.webp?url'
import facilities from '../assets/facilities.webp?url'
import logo from '../assets/title-logo.webp?url'
import gate from '../assets/star-gate.webp?url'
import portrait from '../assets/mio.webp?url'
import nebula from '../assets/nebula.webp?url'
import harborPlaza from '../assets/harbor-plaza.webp?url'
import harborFacilities from '../assets/harbor-facilities.webp?url'
import corridorTerrain from '../assets/corridor-terrain.webp?url'
import corridorProps from '../assets/corridor-props.webp?url'
import corridorFoes from '../assets/corridor-enemies.webp?url'
import corridorItems from '../assets/corridor-items.webp?url'
import terrainTide from '../assets/terrain-tide.webp?url'
import terrainDepth from '../assets/terrain-depth.webp?url'
import terrainFar from '../assets/terrain-far.webp?url'
import terrainBeacons from '../assets/terrain-beacons.webp?url'
import relicHunt from '../assets/relic-hunt.webp?url'
import relicWard from '../assets/relic-ward.webp?url'
import relicTrail from '../assets/relic-trail.webp?url'
import foesTide from '../assets/foes-tide.webp?url'
import foesWeft from '../assets/foes-weft.webp?url'
import foesVeil from '../assets/foes-veil.webp?url'
import bossTide from '../assets/boss-tide.webp?url'
import bossStars from '../assets/boss-stars.webp?url'
import bossRewards from '../assets/boss-rewards.webp?url'
import collectionForge from '../assets/collection-forge.webp?url'
import expeditionTools from '../assets/expedition-tools.webp?url'
import expeditionBags from '../assets/expedition-bags.webp?url'
import expeditionTraps from '../assets/expedition-traps.webp?url'
import { items, type EnemyDef, type ItemDef } from '../content/content.ts'
import type { Item, Run } from '../core/model.ts'
import { isUnknown } from '../core/relic-state.ts'
import type { Costume } from '../core/wardrobe.ts'
import { finalFoeAtlases } from '../content/final-foes.ts'
import { finalRelicAtlases } from '../content/final-relics.ts'
import { finalToolAtlases } from '../content/final-tools.ts'

const finalTextureUrls = import.meta.glob<string>('../assets/final-*.webp', { import: 'default', eager: true, query: '?url' })
export const finalAtlases = [...finalFoeAtlases, ...finalRelicAtlases, ...finalToolAtlases] as const
type FinalAtlas = typeof finalAtlases[number]
const finalArt = Object.fromEntries(finalAtlases.map(key => {
  const name = key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase())
  return [key, finalTextureUrls[`../assets/${name}.webp`]]
})) as Record<FinalAtlas, string>
const finalSizes = Object.fromEntries(finalAtlases.map(key => [key, key.startsWith('finalFoes') ? [5, 5] as const : [4, 4] as const])) as
  Record<FinalAtlas, readonly [number, number]>

export const art = { walk, actions, moonWalk, moonActions, mioAttack, moonAttack, mioDialogue, moonDialogue, foes, shopFoes, bossArt, tideFoes, tideLoot, sanctumArt, depthsArt,
  craftArt, trapArt, trialLoot, lunarArt, special, loot, supplies, forge, ritual, tiles, facilities, logo, gate, portrait, nebula, harborPlaza, harborFacilities,
  corridorTerrain, corridorProps, corridorFoes, corridorItems, terrainTide, terrainDepth, terrainFar, terrainBeacons,
  relicHunt, relicWard, relicTrail, foesTide, foesWeft, foesVeil, bossTide, bossStars, bossRewards, collectionForge,
  expeditionTools, expeditionBags, expeditionTraps, ...finalArt }
export const atlasSizes = {
  walk: [4, 4], actions: [4, 2], moonWalk: [4, 4], moonActions: [4, 2], foes: [5, 2], shopFoes: [2, 1], bossArt: [2, 1],
  mioAttack: [8, 3], moonAttack: [8, 3], mioDialogue: [4, 2], moonDialogue: [4, 2],
  tideFoes: [2, 1], tideLoot: [3, 1], sanctumArt: [4, 1], depthsArt: [4, 1], special: [2, 1], loot: [8, 3], supplies: [4, 4],
  craftArt: [2, 1], trapArt: [4, 1],
  trialLoot: [2, 1], lunarArt: [3, 2],
  forge: [3, 1], ritual: [3, 1], tiles: [4, 4], facilities: [3, 1], harborFacilities: [4, 2],
  corridorTerrain: [3, 2], corridorProps: [4, 2], corridorFoes: [5, 3], corridorItems: [4, 2],
  terrainTide: [5, 3], terrainDepth: [5, 3], terrainFar: [5, 3], terrainBeacons: [3, 3],
  relicHunt: [4, 3], relicWard: [4, 3], relicTrail: [4, 3],
  foesTide: [5, 3], foesWeft: [5, 3], foesVeil: [5, 3], bossTide: [5, 2], bossStars: [5, 2], bossRewards: [4, 1],
  collectionForge: [4, 4],
  expeditionTools: [4, 3], expeditionBags: [5, 1], expeditionTraps: [4, 3],
  ...finalSizes,
} as const
export type Atlas = keyof typeof atlasSizes
export const walkAtlas = (costume?: Costume) => costume === 'moon' ? 'moonWalk' : 'walk'
export const actionsAtlas = (costume?: Costume) => costume === 'moon' ? 'moonActions' : 'actions'
export const attackAtlas = (costume?: Costume) => costume === 'moon' ? 'moonAttack' : 'mioAttack'
export const dialogueAtlas = (costume?: Costume) => costume === 'moon' ? 'moonDialogue' : 'mioDialogue'
export function icon(atlas: Atlas, frame: number) {
  const [cols, rows] = atlasSizes[atlas]
  const x = (frame % cols) / (cols - 1) * 100
  const y = rows > 1 ? Math.floor(frame / cols) / (rows - 1) * 100 : 0
  return `<i aria-hidden="true" class="sprite-icon" style="background-image:url('${art[atlas]}');background-size:${cols * 100}% ${rows * 100}%;background-position:${x}% ${y}%"></i>`
}
const corridorItemIds = ['flint', 'shield', 'lens', 'lantern', 'mirror', 'salve', 'fruit', 'home']
function identifiedItemFrame(def: ItemDef): [Atlas, number] {
  const sample = corridorItemIds.indexOf(def.id)
  return sample >= 0 ? ['corridorItems', sample] : [def.atlas ?? (def.kind === 'supply' ? 'supplies' : 'loot'), def.art]
}
export function itemIcon(def: ItemDef) { return icon(...identifiedItemFrame(def)) }
export function enemyIcon(def: EnemyDef) { return icon(def.atlas ?? 'foes', def.art) }
export function itemFrame(run: Run | undefined, item: Item): [Atlas, number] {
  if (isUnknown(run, item)) return ['ritual', 2]
  return identifiedItemFrame(items[item.id])
}
export function visibleItemIcon(run: Run | undefined, item: Item) { return icon(...itemFrame(run, item)) }
