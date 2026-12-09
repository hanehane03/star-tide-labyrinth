import './panel.css'
import { abilityNames, balance, dungeonDepthLimit, dungeons, enemies, forgeRecipes, forgeRules, items, statusNames, traps, type ItemDef } from '../content/content.ts'
import type { Item, Profile } from '../core/model.ts'
import { facilitySites } from '../world/harbor.ts'
import { debugDungeons, debugItems, debugLimit, type DebugAction } from './actions.ts'
import { describeResonance, resonances } from '../content/resonances.ts'
import { specialFloors, type SpecialFloorId } from '../content/special-floors.ts'
import { trainingBonus, trainingRules, trainingStats, type TrainingStat } from '../core/training.ts'
import { bosses } from '../content/bosses.ts'
import { achievements } from '../core/adventure.ts'
import { tracks } from '../audio/music.ts'

export const panels = { wallet: '通貨', items: '道具', mio: 'ミオ', world: '場所', resonance: '共鳴', records: '記録', audio: '音響', save: 'セーブ' } as const
export type Panel = keyof typeof panels
export const samples = { attack: '攻撃', hit: '被弾', dodge: '回避', critical: '会心', rare: '希少遺物', relic: '遺物発動',
  'status-gain': '状態異常', resonance: '共鳴発見', 'boss-warning': 'ボスの予告', return: '帰還', death: '死亡' } as const
const kindNames: Record<ItemDef['kind'], string> = { relic: '遺物', supply: '消耗品', bag: '収納装備' }

const esc = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const button = (label: string, cmd: string, cls = '') => `<button type="button" data-cmd="${cmd}" class="${cls}">${label}</button>`
const options = (entries: Iterable<readonly [string, string]>, selected?: string) => [...entries]
  .map(([id, name]) => `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(name)}</option>`).join('')
const definitions = (values: Record<string, { name: string }>) => Object.entries(values).map(([id, entry]) => [id, entry.name] as const)
const number = (label: string, name: string, value: number | undefined, min: number, max: number, optional = false) =>
  `<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" value="${value ?? ''}" inputmode="${min < 0 ? 'decimal' : 'numeric'}" ${optional ? '' : 'required'}></label>`
const select = (label: string, name: string, choices: string) =>
  `<label>${label}<select name="${name}" aria-label="${esc(label)}">${choices}</select></label>`
const form = (name: string, label: string, fields = '', cls = '') =>
  `<form class="debug-form" data-debug-action="${name}">${fields}<button type="submit" class="${cls}">${label}</button></form>`

export function badge(visible: boolean) {
  let node = document.querySelector<HTMLElement>('.debug-badge')
  if (visible && !node) {
    node = document.createElement('aside')
    node.className = 'debug-badge'
    node.textContent = 'デバッグモード'
    document.body.append(node)
  } else if (!visible) node?.remove()
}

export function debugEntry(slot: number) {
  return `<p>デバッグ専用セーブで試遊します。通常セーブ ${slot} を複製して始めることもできます。</p>
    <div class="debug-stack">${button('デバッグ用セーブを開く', 'debug-enter', 'primary')}
    ${button('通常セーブを複製して開く', 'debug-copy')}</div>`
}

function wallet(profile: Profile) {
  const gold = profile.run?.player.gold ?? profile.home.gold
  return `<div class="sheet-summary"><span>星片 <strong>${profile.home.shards}</strong></span><span>星貨 <strong>${gold}</strong></span></div>
    ${form('currency', '通貨に反映', `<div class="debug-grid">${select('通貨', 'currency', options([['shards', '星片'], ['gold', '星貨']]))}
    ${select('方法', 'operation', options([['add', '追加'], ['set', '設定']]))}</div>
    ${number('数量', 'amount', 10, 0, debugLimit.wallet)}`, 'primary')}
    ${profile.run ? '' : form('harbor-shop-kit', '港の道具屋を試す準備', '<small>星貨を100以上にし、小星薬を1個用意。</small>') +
      form('training-kit', '永続強化を試す準備', '<small>星片を100以上にします。</small>') +
      form('storage-kit', '倉庫拡張を試す準備', '<small>次の倉庫拡張に必要な星片を用意します。</small>')}`
}

function relicFields(value: Item | undefined) {
  const def = value && items[value.id]
  if (!value || def?.kind !== 'relic') return ''
  return `<div class="debug-grid">${number('強化値', 'upgrade', value.upgrade, forgeRules.minUpgrade, forgeRules.maxUpgrade)}
    ${number(`追加の継承枠（基本${def.sockets}）`, 'socketBonus', value.socketBonus ?? 0, 0, forgeRules.maxExpansion)}</div>
    <div class="debug-grid">${select('侵蝕の設定', 'erosion', options([['', '維持'], ['clean', '解除'], ['hidden', '侵蝕・未判定'], ['shown', '侵蝕・判明済み']]))}
    ${select('識別の設定', 'identity', options([['', '維持'], ['known', '識別済み'], ['unknown', '未識別']]))}</div>
    <fieldset><legend>継承能力</legend><div class="debug-checks">${Object.entries(abilityNames).filter(([id]) => id !== def.passive)
      .map(([id, label]) => `<label><input type="checkbox" name="inherit" value="${id}" ${value.inherited?.some(flag => flag === id) ? 'checked' : ''}>${label}</label>`).join('')}</div></fieldset>`
}

function inventory(profile: Profile, selected?: number) {
  const relics = debugItems(profile).filter(entry => items[entry.id].kind === 'relic')
  const value = relics.find(entry => entry.uid === selected) ?? relics[0]
  const kindFilter = options([['', 'すべて'], ...Object.entries(kindNames)])
  return `<h3>入手</h3>
    ${form('give', '道具を入手', `<div class="debug-grid">
      <label>名前で検索<input type="search" name="query" placeholder="名前・ID"></label>
      ${select('種類で絞り込み', 'kind', kindFilter)}</div>
      ${select('道具', 'id', options(definitions(items)))}
      <div class="debug-grid">${number('個数', 'amount', 1, 1, debugLimit.amount)}
      ${select('入手先', 'where', options([['carry', '手荷物'], ['warehouse', '遺物倉庫']]))}</div>`, 'primary')}
    <h3>遺物の編集</h3>
    ${value ? form('relic', '遺物に反映', `${select('遺物', 'uid', options(relics.map(entry =>
      [String(entry.uid), `${items[entry.id].name} ${entry.upgrade >= 0 ? '＋' : '−'}${Math.abs(entry.upgrade)} · #${entry.uid}`]), String(value.uid)))}
      <div data-relic-fields>${relicFields(value)}</div>`) : '<p class="muted">遺物を入手すると編集できます。</p>'}`
}

function mio(profile: Profile) {
  const player = profile.run?.player
  const safe = profile.debug!.invincible
  const invincible = form('invincible', safe ? '無敵を解除' : '無敵にする',
    `<div class="sheet-summary"><span>無敵モード</span><strong>${safe ? 'オン' : 'オフ'}</strong></div><input type="hidden" name="enabled" value="${!safe}">`)
  if (!player) return invincible + form('wardrobe-kit', '月灯りの装いを解放', '<small>ミオの部屋の机で試着できます。</small>') +
    form('training-rank', '永続強化の段階に反映', `<div class="debug-grid">${select('永続強化の能力', 'id',
      options(trainingStats.map(stat => [stat, `${trainingRules[stat].name}（現在 ${profile.home.training?.[stat] ?? 0} / ${trainingRules[stat].cap}）`])))}
      ${number('強化段階（0で解除）', 'rank', 1, 0, Math.max(...trainingStats.map(stat => trainingRules[stat].cap)))}</div>`) +
    '<p class="muted">「場所」からダンジョンへ移動すると、ミオの数値と状態を編集できます。</p>'
  const growth = player.level - 1
  return `${invincible}${form('heal', 'HP・星力を全回復')}
    <h3>ステータス</h3>${form('mio', 'ステータスに反映', `<div class="debug-grid">
    ${number('レベル', 'level', player.level, 1, debugLimit.level)}
    ${number('現在HP', 'hp', player.hp, 1, debugLimit.health)}
    ${number('最大HP', 'maxHp', player.maxHp, 1, debugLimit.health)}
    ${number('現在の星力', 'stars', player.stars, 0, debugLimit.health)}
    ${number('最大星力', 'maxStars', player.maxStars, 1, debugLimit.health)}
    ${number(`基礎攻撃（通常 ${balance.baseAttack + growth * balance.attackGrowth + trainingBonus(player.training, 'attack')}）`, 'attack', player.debug?.attack, 0, debugLimit.base, true)}
    ${number(`基礎防御（通常 ${balance.baseDefense + growth * balance.defenseGrowth + trainingBonus(player.training, 'defense')}）`, 'defense', player.debug?.defense, 0, debugLimit.base, true)}</div>
    <p class="muted">基礎攻撃・防御を空欄にすると、レベルに応じた値を使います。</p>`, 'primary')}
    <h3>状態異常</h3><p>${Object.entries(player.statuses).map(([key, turns]) =>
      `${statusNames[key as keyof typeof statusNames]} ${turns}T`).join(' · ') || '現在の状態異常はありません。'}</p>
    ${form('status', '状態に反映', `<div class="debug-grid">${select('状態', 'id', options(Object.entries(statusNames)))}
      ${select('状態の対象', 'target', options([['', 'ミオ'], ...profile.run!.floor.enemies.map(enemy => [String(enemy.uid), `${enemies[enemy.id].name} #${enemy.uid}`] as const)]))}
      ${number('残りターン（0で解除）', 'turns', 3, 0, debugLimit.status)}</div>`)}
    ${form('clear-status', '状態異常をすべて解除')}`
}

function world(profile: Profile) {
  const run = profile.run
  const dungeon = debugDungeons.find(entry => entry.id === run?.dungeon.id) ?? debugDungeons[0]
  const move = form('floor', '指定階層へ移動', `<div class="debug-grid">
    ${select('移動先のダンジョン', 'id', options(debugDungeons.map(entry => [entry.id, entry.name]), dungeon.id))}
    ${number('階層', 'depth', run?.depth ?? 1, 1, dungeonDepthLimit(dungeon))}</div>
    ${select('特殊フロア', 'special', options([['', '通常抽選'], ...Object.entries(specialFloors).map(([id, value]) => [id, value.name] as const)]))}
    <label><input type="checkbox" name="secret"> 隠し部屋の入口へ</label>
    <label><input type="checkbox" name="shallows"> 浅瀬の近くへ</label>`, 'primary')
  const coordinates = run ? `<div class="debug-grid">${number('X座標', 'x', undefined, 0, run.floor.width - 1, true)}
    ${number('Y座標', 'y', undefined, 0, run.floor.height - 1, true)}</div>` : ''
  const unlock = (kind: 'dungeon' | 'facility', entries: readonly { id: string; name: string }[], label: string) =>
    form('unlock', `${label}を解放`, `<input type="hidden" name="kind" value="${kind}">
      ${select(label, 'id', options([['*', 'すべて'], ...entries.map(entry => [entry.id, `${entry.name}${profile.debug!.unlocked.includes(`${kind}:${entry.id}`) ? '（解放済み）' : ''}`] as const)]))}`)
  return `${move}
    ${form('boss-fight', 'ボス戦へ移動', select('ボス', 'id', options(Object.keys(bosses).map(id => [id, enemies[id].name] as const))))}
    ${run ? `<h3>出現・設置</h3><p class="muted">座標を空欄にするとミオの隣に配置します。ミオは X ${run.player.x} / Y ${run.player.y}。</p>
    ${form('stay-warning', '長時間滞在の警告を準備', '<small>次のターンで最初の警告を表示します。</small>')}
    ${form('test-collapse', run.collapseAt === undefined ? '強制退出の検証を開始' : '強制退出の検証を解除',
      `<small>検証枠内で5ターンの退避時間を付与します。期限切れは手荷物・星貨を失います。</small><input type="hidden" name="enabled" value="${run.collapseAt === undefined}">`)}
    ${form('dungeon-shop-kit', '迷宮の道具屋を試す準備', '<small>売り場の商品前へ移動し、星貨を100以上にします。</small>')}
    ${form('spawn', '敵を出現させる', '<label>敵を検索<input name="query" type="search" autocomplete="off"></label>' +
      select('敵', 'id', options(definitions(enemies))) + coordinates)}
    ${form('trap', '罠を設置する', '<label>罠を検索<input name="query" type="search" autocomplete="off"></label>' +
      select('罠', 'id', options(definitions(traps))) + coordinates +
      select('罠の発動率', 'chance', options([['', '定義どおり'], ['100', '100％'], ['0', '0％']])) +
      '<label><input type="checkbox" name="hidden"> 未発見で設置</label>')}` : ''}
    <h3>解放</h3>${unlock('dungeon', dungeons, 'ダンジョン')}${unlock('facility', facilitySites, '施設')}`
}

export function debugView(profile: Profile, panel: Panel, message = '', selected?: number) {
  const content = panel === 'wallet' ? wallet(profile) : panel === 'items' ? inventory(profile, selected)
    : panel === 'mio' ? mio(profile) : panel === 'world' ? world(profile) : panel === 'resonance' ?
      `<p>遺物を受け取ったら、手荷物から各枠に装備できます。</p>${resonances.map(entry =>
        form('resonance-kit', '検証用の遺物を入手', `<h3>${entry.name}</h3>
          <span>${entry.relics.map(id => items[id].name).join(' ＋ ')}</span>
          <p>${describeResonance(entry)}</p><input type="hidden" name="id" value="${entry.id}">`)).join('')}
        <h3>特殊合成</h3>${forgeRecipes.map(recipe => form('forge-kit', '素材を入手',
          `<span>${recipe.pair.map(id => items[id].name).join(' ＋ ')} → ${items[recipe.result].name}</span>
          <input type="hidden" name="id" value="${recipe.result}">`)).join('')}` :
      panel === 'records' ? form('codex-sample', '図鑑の見本を記録', '<small>遺物・道具・敵・罠・共鳴・地形の閲覧を試せます。</small>') +
        form('achievement-sample', '実績と冒険記録の見本を作る', '<small>途中帰還・死亡の履歴と称号を確認できます。</small>') +
        form('achievement-unlock', '選んだ実績を記録', '<label>実績を検索<input name="query" type="search" autocomplete="off"></label>' +
          select('実績', 'id', options(achievements.map(entry => [entry.id, entry.title] as const)))) :
      panel === 'audio' ? `<h3>効果音</h3><div class="button-row">${Object.entries(samples).map(([id, name]) => button(name, `debug-sound:${id}`)).join('')}</div>
        <h3>BGM</h3>${button('鑑賞を終える', 'debug-song:stop')}${Object.entries(tracks).map(([id, track]) => button(track.name, `debug-song:${id}`)).join('')}` :
      `<p>この枠はデバッグ専用です。</p><div class="debug-stack">${button('通常プレイに戻る', 'debug-exit', 'primary')}
      ${button('デバッグセーブを初期化', 'debug-reset', 'danger')}</div>`
  return `<nav class="debug-tabs" aria-label="デバッグ項目">${Object.entries(panels).map(([id, label]) =>
    `<button type="button" data-cmd="debug-panel:${id}" aria-pressed="${id === panel}" class="${id === panel ? 'primary' : ''}">${label}</button>`).join('')}</nav>
    ${message ? `<p role="status" class="debug-message">${esc(message)}</p>` : ''}<div class="debug-stack">${content}</div>`
}

function parse(form: HTMLFormElement): DebugAction | undefined {
  const values = new FormData(form)
  const text = (key: string) => String(values.get(key) ?? '')
  const num = (key: string) => text(key) === '' ? NaN : Number(text(key))
  const optional = (key: string) => text(key) === '' ? undefined : num(key)
  const id = text('id')
  const type = form.dataset.debugAction
  switch (type) {
    case 'currency': return { type, currency: text('currency') === 'gold' ? 'gold' : 'shards',
      operation: text('operation') === 'set' ? 'set' : 'add', amount: num('amount') }
    case 'give': return { type, id, amount: num('amount'), where: text('where') === 'warehouse' ? 'warehouse' : 'carry' }
    case 'resonance-kit':
    case 'forge-kit':
    case 'achievement-unlock': return { type, id }
    case 'harbor-shop-kit':
    case 'codex-sample':
    case 'achievement-sample':
    case 'wardrobe-kit':
    case 'training-kit':
    case 'storage-kit':
    case 'stay-warning':
    case 'dungeon-shop-kit': return { type }
    case 'relic': return { type, uid: num('uid'), upgrade: num('upgrade'), socketBonus: num('socketBonus'),
      inherited: values.getAll('inherit') as (keyof typeof abilityNames)[],
      erosion: text('erosion') as 'clean' | 'hidden' | 'shown' | undefined,
      identity: text('identity') as 'known' | 'unknown' | undefined }
    case 'training-rank': return { type, stat: id as TrainingStat, rank: num('rank') }
    case 'mio': return { type, stats: { level: num('level'), hp: num('hp'), maxHp: num('maxHp'),
      stars: num('stars'), maxStars: num('maxStars'), attack: optional('attack'), defense: optional('defense') } }
    case 'invincible': return { type, enabled: text('enabled') === 'true' }
    case 'heal':
    case 'clear-status': return { type }
    case 'status': return { type, id: id as keyof typeof statusNames, turns: num('turns'), target: optional('target') }
    case 'test-collapse': return { type, enabled: text('enabled') === 'true' }
    case 'boss-fight': return { type, id, seed: crypto.getRandomValues(new Uint32Array(1))[0] }
    case 'floor': return { type, id, depth: num('depth'), seed: crypto.getRandomValues(new Uint32Array(1))[0],
      special: (text('special') || undefined) as SpecialFloorId | undefined, secret: values.has('secret'), shallows: values.has('shallows') }
    case 'spawn':
    case 'trap': return { type, id, point: text('x') || text('y') ? { x: num('x'), y: num('y') } : undefined,
      ...(type === 'trap' && { chance: optional('chance'), hidden: values.has('hidden') }) }
    case 'unlock': return { type, kind: text('kind') === 'facility' ? 'facility' : 'dungeon', id }
  }
}

export function bindDebug(sheet: HTMLDialogElement, getProfile: () => Profile, submit: (action: DebugAction) => void) {
  sheet.addEventListener('submit', event => {
    const form = event.target
    if (!(form instanceof HTMLFormElement) || !form.dataset.debugAction) return
    event.preventDefault()
    const action = parse(form)
    if (action) submit(action)
  })
  sheet.addEventListener('input', event => {
    const source = event.target
    if (!(source instanceof HTMLInputElement || source instanceof HTMLSelectElement)) return
    const form = source.form
    if (!form?.dataset.debugAction) return
    const action = form.dataset.debugAction
    if ((source.name === 'query' || source.name === 'kind') &&
      (action === 'give' || action === 'spawn' || action === 'trap' || action === 'achievement-unlock')) {
      const fields = new FormData(form)
      const query = String(fields.get('query')).normalize('NFKC').trim().toLowerCase()
      const kind = fields.get('kind')
      const entries = action === 'achievement-unlock' ? achievements.map(entry => ({ id: entry.id, name: entry.title }))
        : action === 'give' ? Object.values(items).filter(item => !kind || item.kind === kind)
        : Object.values(action === 'spawn' ? enemies : traps)
      const choices = entries.filter(entry => [entry.name, entry.id].some(value => value.normalize('NFKC').toLowerCase().includes(query)))
      const picker = form.querySelector<HTMLSelectElement>('select[name=id]')!
      const selected = picker.value
      picker.replaceChildren(...choices.map(item => new Option(item.name, item.id, false, item.id === selected)))
      if (!choices.length) picker.add(new Option('一致する候補がありません', ''))
      form.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = !choices.length
    } else if (form.dataset.debugAction === 'relic' && source.name === 'uid') {
      form.querySelector('[data-relic-fields]')!.innerHTML = relicFields(debugItems(getProfile()).find(value => value.uid === Number(source.value)))
    } else if (form.dataset.debugAction === 'floor' && source.name === 'id') {
      const dungeon = debugDungeons.find(entry => entry.id === source.value)
      const level = form.querySelector<HTMLInputElement>('input[name=depth]')!
      if (!dungeon) return
      const limit = dungeonDepthLimit(dungeon)
      level.max = String(limit)
      if (Number(level.value) > limit) level.value = level.max
    }
  })
}

export { applyDebug } from './actions.ts'
