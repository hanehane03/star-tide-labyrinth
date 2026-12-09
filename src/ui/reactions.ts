import { enemies, items, statusNames, traps, type Status } from '../content/content.ts'
import type { Action, Item, Profile, Run, TrapEvent } from '../core/model.ts'
import { isUnknown, relicName } from '../core/relic-state.ts'
import { activeResonances } from '../core/resonance.ts'
import type { CombatEvent } from '../core/combat.ts'
import { floorStayWarning } from '../content/floor-stay.ts'

const lines = {
  level: 'もう少し、遠くまで行けそう。',
  pickup: '冒険の役に立ちそう。',
  rare: 'この輝き……大事に持ち帰ろう。',
  activated: '罠だ！ 足元に気をつけよう。',
  missed: 'ふう、何も起きなかった。',
  blocked: '遺物が守ってくれた。',
  status: '少し、慎重に進もう。',
  recovered: 'よし、また進める。',
  resonance: 'この遺物、響き合ってる……！',
  fusion: '星の光が、新しい形になった。',
  boss: 'やった……奥へ進める！',
  clear: 'この迷宮、踏破できた！',
  return: 'ふう、港に帰ってこられた。',
  death: '星灯の港で、もう一度支度しよう。',
  relic: '手のひらに、星の光が集まってくる。',
  stay: 'そろそろ、この階を離れたほうがよさそう。',
} as const

type Kind = keyof typeof lines
export interface MioReaction { kind: Kind; label: string; line: string; face: number; detail?: string }

const faces: Record<Kind, number> = {
  level: 1, pickup: 1, rare: 2, activated: 3, missed: 5, blocked: 5,
  status: 4, recovered: 5, resonance: 2, fusion: 2, boss: 7, clear: 1, return: 5, stay: 4, death: 4, relic: 2,
}

export const reactionPriority: Record<Kind, number> = {
  clear: 6, return: 6, boss: 5, activated: 4, missed: 4, blocked: 4,
  fusion: 3, resonance: 3, rare: 3, level: 2, status: 2, recovered: 2, pickup: 1, stay: 4, death: 6, relic: 1,
}

export function combatDetail(events: readonly CombatEvent[]) {
  const damage = (entries: CombatEvent[]) => entries.map(event =>
    event.damage === 0 ? '回避' : event.critical ? `会心 ${event.damage}` : String(event.damage)).join('・')
  const dealt = damage(events.filter(event => event.attacker?.kind === 'mio'))
  const taken = damage(events.filter(event => event.target.kind === 'mio'))
  return [dealt && `与ダメージ ${dealt}`, taken && `被ダメージ ${taken}`].filter(Boolean).join(' ／ ')
}

function rareRelic(run: Run, value: Item) {
  const def = items[value.id]
  return !isUnknown(run, value) && def.kind === 'relic' && def.rarity >= 2
}

function fusionResult(before: readonly Item[], after: readonly Item[]) {
  return after.find(value => before.some(base => base.uid === value.uid && base.id !== value.id))
}

export function explorationReactions(before: Profile, after: Profile, action?: Action['type'], trapEvents: readonly TrapEvent[] = []): MioReaction[] {
  const result: MioReaction[] = []
  const add = (kind: Kind, label: string, line = String(lines[kind]), detail?: string, face = faces[kind]) =>
    result.push({ kind, label, line, detail, face })
  const old = before.run
  const run = after.run
  if (old && !run) {
    const outcome = after.home.last?.outcome
    if (outcome === 'clear') add('clear', `${old.dungeon.name} 踏破`)
    if (outcome === 'return') add('return', '星灯の港へ帰還')
    if (outcome === 'death') add('death', `${old.dungeon.name} ${old.depth}Fで探索終了`)
    return result
  }
  if (action === 'forge') {
    const relic = fusionResult(old?.player.inventory ?? before.home.carry, run?.player.inventory ?? after.home.carry)
    if (relic && !isUnknown(run, relic)) add('fusion', `特殊合成 · ${items[relic.id].name}`)
  }
  if (!old && run) return result
  const previous = new Set(activeResonances(before).map(entry => entry.id))
  const activated = activeResonances(after).filter(entry => !previous.has(entry.id))
  if (activated.length) add('resonance', `共鳴 · ${activated.map(entry => entry.name).join('・')}`)
  if (!action || !old || !run) return result
  const warning = old.depth === run.depth && old.floorTurn !== run.floorTurn && floorStayWarning(run.floorTurn)
  if (warning) add('stay', '長時間滞在', lines.stay, warning)
  const trap = trapEvents.find(event => event.player)
  if (trap) {
    const outcome = { activated: '発動', missed: '不発', blocked: '無効化' }[trap.outcome]
    const name = traps[trap.id].name
    add(trap.outcome, `${name} · ${outcome}`,
      trap.outcome === 'activated' ? `しまった、${name}だ！` : lines[trap.outcome], trap.text)
  }
  const boss = run.floor.boss
  if (boss?.defeated && !old.floor.boss?.defeated) add('boss', `${enemies[boss.id].name} 撃破`)
  if (run.player.level > old.player.level) add('level', `Lv.${run.player.level} に上がった`, `やった！ レベル${run.player.level}になったよ！`)
  if (action === 'pick' || action === 'swap') {
    const found = run.player.inventory.find(value => !old.player.inventory.some(held => held.uid === value.uid))
    const gold = run.player.gold - old.player.gold
    const coins = gold > 0 ? `星貨 ＋${gold}` : undefined
    if (found && rareRelic(run, found)) {
      const name = items[found.id].name
      add('rare', `希少遺物 · ${name}`, `わあ、${name}だ！ 大事に持ち帰ろう。`, coins)
    } else if (found) {
      const name = relicName(run, found)
      add('pickup', name + (action === 'swap' ? 'と交換' : 'を拾った'),
        name + (action === 'swap' ? 'と交換したよ。' : 'を見つけた！'), coins)
    } else if (coins) add('pickup', '星貨を拾った', `星貨を${gold}枚拾ったよ！`)
  }
  if (action === 'open') {
    const chest = old.floor.chests.find(value => !run.floor.chests.some(entry => entry.item.uid === value.item.uid))
    if (chest && rareRelic(run, chest.item)) {
      const name = items[chest.item.id].name
      add('rare', `希少遺物 · ${name}`, `宝箱に${name}が入ってた！`)
    }
  }
  if (action === 'use') {
    const changed = old.player.inventory.find(value => items[value.id].kind === 'relic' &&
      !isUnknown(old, value) && (run.player.inventory.find(entry => entry.uid === value.uid)?.upgrade ?? -10) < value.upgrade)
    if (changed) {
      const name = items[changed.id].name
      const at = run.log.lastIndexOf(`${name}を発動した。`)
      const detail = at > 0 && /^(階段|踏破門)は/.test(run.log[at - 1]) ? run.log[at - 1] : undefined
      add('relic', `${name}を発動した`, lines.relic, detail)
    }
  }
  const statuses = Object.keys(statusNames) as Status[]
  const gained = statuses.filter(key => run.player.statuses[key] && !old.player.statuses[key])
  const lost = statuses.filter(key => old.player.statuses[key] && !run.player.statuses[key])
  if (gained.length) {
    const beneficial = gained.every(key => key === 'haste' || key === 'regen')
    const label = gained.map(key => `${statusNames[key]} ${run.player.statuses[key]}T`).join('・')
    const wording = gained.includes('sleep') ? 'まぶたが……重い……。'
      : gained.includes('paralysis') ? '体がしびれて、動かない……。'
      : gained.includes('darkness') ? '急に暗くなった。足元を確かめよう。'
      : gained.includes('seal') ? '遺物の光が消えた。道具でしのごう。'
      : gained.includes('fear') ? 'あの影には近づけない。少し離れよう。'
      : gained.includes('delirium') ? '影の形が揺れてる……どれが本物？'
      : gained.includes('weakness') ? '力が入らない。いったん距離を取ろう。'
      : beneficial ? '体が少し、軽くなった。' : 'うう……慎重に進もう。'
    add('status', label, wording, undefined, gained.includes('sleep') ? 6 : beneficial ? 1 : 4)
  }
  if (lost.length) {
    const beneficial = lost.every(key => key === 'haste' || key === 'regen')
    add('recovered', lost.map(key => statusNames[key]).join('・') + ' 解除',
      lost.includes('sleep') ? 'ふう、目が覚めた。' : beneficial ? '星の加護が消えていく。' : lines.recovered)
  }
  return result.sort((a, b) => reactionPriority[b.kind] - reactionPriority[a.kind])
}
