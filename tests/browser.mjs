import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { fieldHeight, fieldWidth, rooms } from '../src/world/harbor.ts'
import manifest from '../package.json' with { type: 'json' }
import { newProfile, start } from '../src/core/profile.ts'
import { expandedRelics } from '../src/content/expanded-relics.ts'
import { item } from '../src/world/generate.ts'
import { items } from '../src/content/content.ts'
import { directions, sight } from '../src/world/grid.ts'
import { expandedBags, expandedSupplies, expandedTraps } from '../src/content/expanded-tools.ts'
import { roll } from '../src/core/random.ts'
import { collectionRelics } from '../src/content/collection-fusions.ts'
import { finalEnemies, finalFoeAtlases } from '../src/content/final-foes.ts'
import { finalRelics, finalRelicAtlases } from '../src/content/final-relics.ts'
import { finalSupplies, finalToolAtlases } from '../src/content/final-tools.ts'

const browsers = [
  process.env.LABYRINTH_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean)
const executablePath = browsers.find(path => existsSync(path))
if (!executablePath) throw new Error('LABYRINTH_BROWSER に Chromium 系ブラウザのパスを指定してください。')
mkdirSync('.qa', { recursive: true })
const publicUrl = process.env.LABYRINTH_TEST_URL
const port = Number(process.env.LABYRINTH_TEST_PORT ?? 4178)
const server = publicUrl ? undefined : await preview({ configFile: false, base: '/labyrinth/', preview: { host: '127.0.0.1', port, strictPort: true } })
const testUrl = publicUrl ?? server.resolvedUrls.local[0]
let browser
const errors = []

function read(page, database = 'star-tide-labyrinth') {
  return page.evaluate(database => new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onsuccess = () => {
      const db = request.result
      const get = db.transaction('slots').objectStore('slots').get(1)
      get.onsuccess = () => { db.close(); resolve(get.result) }
      get.onerror = () => { db.close(); reject(get.error) }
    }
    request.onerror = () => reject(request.error)
  }), database)
}

async function tapBoard(page, x, y) {
  const box = await page.locator('.board-host canvas').boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(box.x + box.width * (x + 0.5) / 9, box.y + box.height * (y + 0.5) / 11)
}

async function otherSaves(page, write = false) {
  return page.evaluate(write => new Promise((resolve, reject) => {
    const request = indexedDB.open('star-tide-profiles', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('profiles')
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('profiles', write ? 'readwrite' : 'readonly')
      const store = tx.objectStore('profiles')
      const nursery = ['star-tide-nursery-v1', 'star-tide-nursery-v1-before-waters']
      if (write) {
        store.put('voyage-marker', 'main')
        nursery.forEach((key, index) => localStorage.setItem(key, 'nursery-marker-' + index))
      }
      const voyage = store.get('main')
      tx.oncomplete = () => { db.close(); resolve([voyage.result, ...nursery.map(key => localStorage.getItem(key))]) }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
    request.onerror = () => reject(request.error)
  }), write)
}
async function turn(page, n) {
  await page.locator('#turn').getByText(new RegExp('^' + n + 'ターン')).waitFor()
}
async function readyBoard(page) {
  await page.locator('.board-host canvas[data-ready]').waitFor()
  await page.locator('.board-host[aria-busy="false"]').waitFor()
}
async function replaceSave(page, row) {
  await page.evaluate(row => new Promise((resolve, reject) => {
    const request = indexedDB.open('star-tide-labyrinth', 1)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('slots', 'readwrite')
      tx.objectStore('slots').put(row, 1)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
    request.onerror = () => reject(request.error)
  }), row)
  await page.reload()
  if (row.current.run) await readyBoard(page)
  else await page.getByText('オートセーブ', { exact: true }).waitFor()
}
async function layout(page, width, height) {
  const geometry = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    canvas: document.querySelector('.board-host canvas')?.getBoundingClientRect().width,
    buttons: [...document.querySelectorAll('.command-bar button')].map(button => button.getBoundingClientRect().height),
    commandBottom: document.querySelector('.command-bar')?.getBoundingClientRect().bottom,
  }))
  assert.equal(geometry.width, width, JSON.stringify(geometry))
  assert.ok(geometry.height <= height + 2, JSON.stringify(geometry))
  if (geometry.buttons.length) {
    assert.ok(geometry.canvas > (height < 620 ? 173 : 230), JSON.stringify(geometry))
    assert.ok(geometry.commandBottom <= height, JSON.stringify(geometry))
    assert.ok(geometry.buttons.every(value => value >= 44))
  }
}
async function enterHarbor(page) {
  await page.getByRole('button', { name: '拠点へ' }).tap()
  await page.locator('.harbor-map').waitFor()
  await page.waitForFunction(() => document.querySelector('.harbor-map img')?.naturalWidth > 0)
}
async function atFieldCell(page, x, y) {
  await page.locator(`.field-stage[data-cell="${x},${y}"]:not([data-moving])`).waitFor({ timeout: 3500 })
}
async function tapField(page, x, y) {
  const box = await page.locator('.field-stage').boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(box.x + box.width * (x + 0.5) / fieldWidth, box.y + box.height * (y + 0.5) / fieldHeight)
}
async function enterFacility(page, name) {
  await page.getByRole('button', { name, exact: true }).tap()
  const room = page.getByRole('region', { name, exact: true })
  await room.waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.waitForFunction(() => document.querySelector('.room-picture img')?.naturalWidth > 0)
  await atFieldCell(page, 11, 27)
  assert.equal(await room.locator('.room-actions').isVisible(), false)
  return room
}
async function leaveFacility(page, facility, exit = '出口から広場へ') {
  await page.getByRole('button', { name: exit, exact: true }).tap()
  await page.locator('.harbor-map').waitFor()
  const { door } = rooms[facility]
  await atFieldCell(page, door.x, door.y)
  assert.equal(await page.locator('.facility-room').count(), 0)
}
async function depart(page) {
  if (await page.getByRole('button', { name: '拠点へ' }).isVisible()) await enterHarbor(page)
  const room = await enterFacility(page, '星門')
  await room.getByRole('button', { name: '星門を調べる', exact: true }).tap()
  await room.locator('.field-stage[data-moving]').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  const gate = page.getByRole('dialog')
  const corridor = gate.getByRole('radio', { name: /^星灯の回廊/ })
  await corridor.waitFor()
  assert.equal(await corridor.isChecked(), true)
  await gate.getByRole('button', { name: '星門をくぐる', exact: true }).tap()
}
async function open(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  await context.addInitScript(() => {
    window.qaNotes = []
    const note = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      window.qaNotes.push(this.frequency.value)
      return note.apply(this, args)
    }
    const real = crypto.getRandomValues.bind(crypto)
    Object.defineProperty(crypto, 'getRandomValues', { value: array => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 17
        return array
      }
      return real(array)
    } })
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()) })
  await page.goto(testUrl)
  await page.getByRole('button', { name: '拠点へ' }).waitFor()
  await page.getByText('オートセーブ', { exact: true }).waitFor()
  return { page, context }
}

try {
  browser = await chromium.launch({ executablePath, headless: true })
  {
    const { page, context } = await open(390, 844)
    const oldSaves = await otherSaves(page, true)
    assert.deepEqual(oldSaves, ['voyage-marker', 'nursery-marker-0', 'nursery-marker-1'])
    await layout(page, 390, 844)
    assert.equal(await page.getByRole('button', { name: '遺物倉庫', exact: true }).count(), 0)
    await page.screenshot({ path: '.qa/title-390.png' })
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await page.waitForFunction(() => window.qaNotes.includes(110) && window.qaNotes.some(value => Math.abs(value - 329.63) < 0.01))
    assert.equal(await page.getByRole('button', { name: 'バックアップ出力', exact: true }).count(), 0)
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await enterHarbor(page)
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 587.33) < 0.01))
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await page.getByRole('button', { name: 'バックアップ出力', exact: true }).waitFor()
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await layout(page, 390, 844)
    await page.screenshot({ path: '.qa/harbor-390.png' })
    assert.equal(await page.locator('.harbor-building').count(), 7)
    const beforeWalking = await read(page)
    await page.evaluate(() => {
      window.qaWalkPositions = []
      window.qaWalkFrames = []
      const observe = () => {
        const field = document.querySelector('.harbor-map .field-stage')
        if (!field?.hasAttribute('data-moving')) return
        const sprite = field.querySelector('.field-mio')
        window.qaWalkPositions.push(sprite.style.getPropertyValue('--left'))
        window.qaWalkFrames.push(sprite.style.getPropertyValue('--sprite-x'))
        requestAnimationFrame(observe)
      }
      const start = new MutationObserver(() => {
        if (document.querySelector('.harbor-map .field-stage[data-moving]')) {
          start.disconnect()
          requestAnimationFrame(observe)
        }
      })
      start.observe(document.querySelector('.field-stage'), { attributes: true, attributeFilter: ['data-moving'] })
    })
    await tapField(page, 14, 20)
    await atFieldCell(page, 14, 20)
    assert.ok(await page.evaluate(() => new Set(window.qaWalkPositions).size > 4))
    assert.ok(await page.evaluate(() => new Set(window.qaWalkFrames).size > 1))
    await tapField(page, 2, 28) // Water next to the harbor path.
    await atFieldCell(page, 14, 20)
    const door = page.getByRole('button', { name: '記憶の碑', exact: true })
    await door.tap()
    await page.locator('.harbor-map .field-stage[data-moving]').waitFor()
    await tapField(page, 13, 21)
    await atFieldCell(page, 13, 21)
    assert.equal(await page.locator('.facility-room').count(), 0)
    const interiors = new Set()
    for (const [name, id] of [['星の工房', 'forge'], ['道具屋', 'shop'], ['星の書庫', 'archive'], ['記憶の碑', 'monument'], ['ミオの部屋', 'mio-room']]) {
      const room = await enterFacility(page, name)
      await room.getByRole('heading', { name, exact: true }).waitFor()
      const { station } = rooms[id]
      await tapField(page, station.x, station.y)
      await atFieldCell(page, station.x, station.y)
      if (id === 'forge') await room.getByRole('button', { name: '作業台を使う' }).waitFor()
      else if (id === 'shop') await room.getByRole('button', { name: '取引する' }).waitFor()
      else if (id === 'archive') await room.getByRole('button', { name: '図鑑を読む' }).waitFor()
      else if (id === 'monument') await room.getByRole('button', { name: '冒険記録を見る' }).waitFor()
      else if (id === 'mio-room') await room.getByRole('button', { name: '外見・BGM' }).waitFor()
      else await room.getByText('準備中', { exact: true }).waitFor()
      interiors.add(await room.locator('img').getAttribute('src'))
      await leaveFacility(page, id)
    }
    const starRoom = await enterFacility(page, '星門')
    interiors.add(await starRoom.locator('img').getAttribute('src'))
    await page.screenshot({ path: '.qa/star-gate-interior-390.png' })
    await leaveFacility(page, 'star-gate', '広場へ')
    assert.deepEqual(await read(page), beforeWalking)
    await depart(page)
    await turn(page, 0)
    await page.locator('.board-host canvas[data-ready]').waitFor()
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 369.99) < 0.01))
    await layout(page, 390, 844)
    await tapBoard(page, 5, 5)
    await turn(page, 1)
    await page.getByRole('button', { name: '拾う' }).tap()
    await turn(page, 2)
    const fetched = await read(page)
    const relic = fetched.current.run.player.inventory.at(-1)
    assert.ok(relic.upgrade >= 0)
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await page.getByRole('button', { name: /＋/ }).tap()
    await turn(page, 2)
    await page.getByRole('button', { name: /攻撃に装備/ }).tap()
    await turn(page, 3)
    await page.getByRole('button', { name: '地図を拡大' }).tap()
    await page.getByRole('dialog').getByRole('heading', { name: '地図' }).waitFor()
    await turn(page, 3)
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await page.screenshot({ path: '.qa/dungeon-390.png' })
    const before = await read(page)
    await page.reload()
    await turn(page, 3)
    assert.deepEqual(await read(page), before)
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await page.getByRole('button', { name: '帰還の星符', exact: true }).tap()
    await page.getByRole('button', { name: '使う', exact: true }).tap()
    await page.getByRole('button', { name: '帰還', exact: true }).tap()
    await page.locator('.result').getByText('星門へ帰還', { exact: true }).waitFor()
    await page.locator('.harbor .mio-reaction[data-event="return"]').getByText('星灯の港へ帰還').waitFor()
    await page.locator('.harbor-map').waitFor()
    const result = await read(page)
    assert.equal(result.current.home.last.outcome, 'return')
    assert.equal(result.current.home.carry.some(item => item.id === 'home'), false)
    assert.equal(result.current.home.gear.attack, relic.uid)
    const vaultRoom = await enterFacility(page, '遺物倉庫')
    interiors.add(await vaultRoom.locator('img').getAttribute('src'))
    assert.equal(interiors.size, 7)
    await page.screenshot({ path: '.qa/vault-interior-390.png' })
    await tapField(page, 11, 11) // Shelves behind the counter.
    await atFieldCell(page, 11, 27)
    const { station } = rooms.vault
    await tapField(page, station.x, station.y)
    await atFieldCell(page, station.x, station.y)
    await page.screenshot({ path: '.qa/vault-station-390.png' })
    await vaultRoom.getByRole('button', { name: '預ける', exact: true }).tap()
    await page.getByRole('button', { name: /＋.*預ける/ }).tap()
    await page.getByText('保管 1 / 200').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: '取り出す', exact: true }).tap()
    await page.getByRole('button', { name: /＋.*取り出す/ }).tap()
    await page.getByText('保管 0 / 200').waitFor()
    assert.deepEqual(await otherSaves(page), oldSaves)
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await vaultRoom.getByRole('button', { name: '手荷物の整理', exact: true }).tap()
    await page.getByRole('dialog').getByRole('button', { name: /＋/ }).waitFor()
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await leaveFacility(page, 'vault')
    await depart(page)
    await turn(page, 0)
    const restarted = await read(page)
    assert.equal(restarted.current.run.depth, 1)
    assert.ok(restarted.current.run.player.inventory.some(item => item.uid === relic.uid))
    await context.close()
    console.log('390×844 広場の歩行・水面の通行判定・移動先の変更・全7施設の入退室・出発・帰還・倉庫と手荷物操作')
  }
  {
    const { page, context } = await open(390, 844)
    await page.getByText(`v${manifest.version}`, { exact: true }).waitFor()
    await depart(page)
    await turn(page, 0)
    const row = await read(page)
    const { floor, player } = row.current.run
    const x = 10, y = 10
    Object.assign(player, { x, y })
    floor.rooms = [{ x: x - 2, y: y - 2, w: 8, h: 5 }]
    floor.tiles.fill(0)
    floor.known.fill(0)
    floor.visible.fill(0)
    floor.enemies = []
    floor.traps = []
    floor.chests = []
    floor.ground = []
    floor.exit = { x: x + 5, y }
    for (let dx = -2; dx <= 5; dx++) for (let dy = -2; dy <= 2; dy++) {
      const i = (y + dy) * floor.width + x + dx
      floor.tiles[i] = floor.known[i] = floor.visible[i] = 1
    }
    await page.addInitScript(() => {
      window.qaPositions = []
      const store = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (row, ...args) {
        const run = row?.current?.run
        if (this.name === 'slots' && run) window.qaPositions.push([run.turn, run.player.x, run.player.y])
        return store.call(this, row, ...args)
      }
    })
    await replaceSave(page, row)
    await tapBoard(page, 8, 5)
    await turn(page, 4)
    assert.deepEqual(await page.evaluate(() => window.qaPositions), [1, 2, 3, 4].map(step => [step, x + step, y]))
    console.log('390×844 4マス先をタップすると全ターンで水平に直進')

    row.current.run.rng = 13579
    floor.traps = [{ x: x + 2, y, id: 'spike', shown: false }]
    await replaceSave(page, row)
    await tapBoard(page, 8, 5)
    await turn(page, 2)
    await page.locator('#latest[data-trap="missed"]').getByText(/古びた針床を踏んだ。不発/).waitFor()
    await page.locator('#latest[data-event="missed"]').getByText('ふう、何も起きなかった。').waitFor()
    await readyBoard(page)
    assert.equal((await read(page)).current.run.player.x, x + 2)
    assert.ok((await read(page)).current.run.floor.traps[0].shown)
    assert.ok(await page.evaluate(() => window.qaNotes.includes(240)))
    console.log('390×844 不発の通知・効果音・発見済みの保存・自動移動停止')

    row.current.run.rng = 17
    floor.traps = [{ x: x + 2, y, id: 'lull', shown: false }]
    await replaceSave(page, row)
    await tapBoard(page, 8, 5)
    await turn(page, 2)
    await page.getByText('残り 4 ターン').waitFor()
    await page.locator('#conditions [data-status="sleep"]').getByText('4T', { exact: true }).waitFor()
    await page.locator('#latest').getByText(/まどろみの印を踏んだ/).waitFor()
    await page.locator('#latest[data-event="activated"]').waitFor()
    assert.equal(await page.getByRole('button', { name: '足踏み' }).isEnabled(), false)
    await layout(page, 390, 844)
    await readyBoard(page)
    await page.getByRole('button', { name: '履歴' }).tap()
    await page.getByRole('dialog').getByText(/まどろみの印を踏んだ/).waitFor()
    await page.waitForTimeout(420)
    assert.equal((await read(page)).current.run.turn, 2)
    await page.getByRole('button', { name: '×', exact: true }).tap()
    await page.waitForFunction(() => document.querySelector('.sleep-count strong')?.textContent === '残り 3 ターン')
    await page.locator('#latest').getByText(/まどろみの印を踏んだ/).waitFor()
    const resume = await read(page)
    assert.deepEqual([resume.current.run.player.x, resume.current.run.player.y, resume.current.run.player.statuses.sleep], [x + 2, y, 3])
    await page.reload()
    await readyBoard(page)
    await turn(page, 6)
    await page.getByText('ミオは睡眠中').waitFor({ state: 'hidden' })
    await page.locator('#latest[data-event="recovered"]').getByText('睡眠 解除').waitFor()
    assert.deepEqual(await page.evaluate(() => window.qaPositions), [4, 5, 6].map(step => [step, x + 2, y]))
    assert.equal(await page.getByRole('button', { name: '足踏み' }).isEnabled(), true)
    await tapBoard(page, 6, 5)
    await turn(page, 8)
    assert.deepEqual((await read(page)).current.run.player.x, x + 4)
    console.log('390×844 自動移動中の睡眠罠・中断・再読込後の自動起床・再タップで到着')

    player.statuses = { sleep: 2 }
    player.hp = 1
    floor.enemies = [{ id: 'slime', uid: ++row.current.run.serial, x: x + 1, y, hp: 9, awake: true, statuses: {}, stolen: 0 }]
    await replaceSave(page, row)
    await page.getByText('残り 2 ターン').waitFor()
    await page.locator('.result').getByText('探索は途絶えた', { exact: true }).waitFor()
    await page.locator('.harbor-map').waitFor()
    const fatal = await read(page)
    assert.equal(fatal.current.run, undefined)
    assert.equal(fatal.current.home.last.outcome, 'death')
    assert.equal(fatal.current.home.last.turn, 1)

    player.hp = 32
    floor.enemies = []
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      window.qaSleepWrites = 0
      IDBObjectStore.prototype.put = function (row, ...args) {
        if (this.name === 'slots' && row?.current?.run?.turn === 1 && ++window.qaSleepWrites === 1) {
          throw new DOMException('Intentional test failure', 'QuotaExceededError')
        }
        return put.call(this, row, ...args)
      }
    })
    await replaceSave(page, row)
    const retry = page.getByRole('button', { name: '再試行', exact: true })
    await retry.waitFor()
    await page.waitForTimeout(420)
    assert.equal(await page.evaluate(() => window.qaSleepWrites), 1)
    assert.equal((await read(page)).current.run.turn, 0)
    await retry.tap()
    await turn(page, 2)
    assert.equal((await read(page)).current.run.player.statuses.sleep, undefined)
    await context.close()
    console.log('390×844 睡眠中の死亡、保存できない間の自動処理の停止、再試行で復帰')
  }
  {
    const { page, context } = await open(320, 640)
    await layout(page, 320, 640)
    await enterHarbor(page)
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/harbor-320.png' })
    const shop = await enterFacility(page, '道具屋')
    await shop.getByRole('button', { name: 'カウンター', exact: true }).tap()
    const trade = page.getByRole('dialog')
    await trade.getByRole('heading', { name: '道具屋', exact: true }).waitFor()
    await trade.getByRole('button', { name: '×', exact: true }).tap()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/shop-interior-320.png' })
    await leaveFacility(page, 'shop')
    await depart(page)
    await turn(page, 0)
    await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('star-tide-labyrinth', 1)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction('slots', 'readwrite')
        const store = tx.objectStore('slots')
        const get = store.get(1)
        get.onsuccess = () => {
          const row = get.result
          const run = row.current.run
          const floor = run.floor
          const x = 10, y = 10
          Object.assign(run.player, { x, y })
          floor.tiles.fill(0)
          floor.visible.fill(0)
          floor.known.fill(1)
          floor.rooms = []
          floor.traps = []
          floor.chests = []
          floor.ground = []
          floor.exit = { x: 16, y }
          for (let column = x; column <= 16; column++) floor.tiles[y * floor.width + column] = 1
          for (let column = x; column <= x + 2; column++) floor.visible[y * floor.width + column] = 1
          floor.enemies = [{ id: 'slime', uid: ++run.serial, x: x + 4, y, hp: 9, awake: true, stolen: 0, statuses: {} }]
          store.put(row, 1)
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
      }
      open.onerror = () => reject(open.error)
    }))
    await page.reload()
    await turn(page, 0)
    await page.locator('.board-host canvas[data-ready]').waitFor()
    await layout(page, 320, 640)
    await tapBoard(page, 7, 5)
    await turn(page, 1)
    await page.waitForTimeout(340)
    let slot = await read(page)
    assert.equal(slot.current.run.turn, 1)
    const foe = slot.current.run.floor.enemies[0]
    const player = slot.current.run.player
    assert.equal(foe.x - player.x, 2)
    await tapBoard(page, 6, 5)
    await page.getByRole('button', { name: '詳細', exact: true }).waitFor()
    await turn(page, 1)
    await tapBoard(page, 5, 5)
    await turn(page, 2)
    await readyBoard(page)
    await page.getByRole('button', { name: '攻撃', exact: true }).tap()
    await turn(page, 3)
    slot = await read(page)
    assert.ok((slot.current.run.floor.enemies[0]?.hp ?? 0) < 9)
    await page.screenshot({ path: '.qa/dungeon-320.png' })
    await context.close()
    console.log('320×640 敵発見で自動移動停止・敵タップは無消費・攻撃でターン進行')
  }
  {
    const { page, context } = await open(320, 640)
    await page.getByText(`v${manifest.version}`, { exact: true }).waitFor()
    await depart(page)
    await turn(page, 0)
    const row = await read(page)
    const run = row.current.run
    const { floor, player } = run
    const x = 10, y = 10
    Object.assign(player, { x, y, facing: 2 })
    floor.tiles.fill(0)
    floor.visible.fill(0)
    floor.known.fill(0)
    floor.rooms = [{ x: 7, y: 7, w: 7, h: 7 }]
    for (let col = 7; col <= 13; col++) { for (let line = 7; line <= 13; line++) {
      const position = line * floor.width + col
      floor.tiles[position] = floor.known[position] = floor.visible[position] = 1
    } }
    floor.traps = [{ x: x - 1, y, id: 'spike', shown: false }]
    floor.chests = []
    floor.ground = []
    floor.exit = { x: x + 1, y }
    run.rng = 17
    floor.enemies = [
      { id: 'slime', uid: ++run.serial, x: x + 1, y, hp: 1, awake: true, stolen: 0, statuses: {} },
      { id: 'crab', uid: ++run.serial, x, y: y + 1, hp: 1, awake: true, stolen: 0, statuses: {} },
      { id: 'wisp', uid: ++run.serial, x, y: y - 1, hp: 12, awake: true, stolen: 0, statuses: {} },
    ]
    await replaceSave(page, row)
    const focus = page.getByRole('button', { name: '詳細', exact: true })
    await tapBoard(page, 5, 5)
    await page.locator('#context').getByText('潮しずく').waitFor()
    await tapBoard(page, 5, 5)
    await focus.waitFor({ state: 'hidden' })
    await tapBoard(page, 4, 6)
    await page.locator('#context').getByText('鈴殻蟹').waitFor()
    await tapBoard(page, 4, 4)
    await page.locator('#context').getByText('迷い灯').waitFor()
    await tapBoard(page, 4, 4)
    await focus.waitFor({ state: 'hidden' })
    await turn(page, 0)
    assert.deepEqual(await read(page), row)
    const attack = page.getByRole('button', { name: '攻撃', exact: true })
    await attack.tap()
    await page.locator('.board-host[aria-busy="true"]').waitFor()
    await attack.dispatchEvent('click', { detail: 1 })
    await attack.dispatchEvent('pointerdown', { pointerType: 'touch' })
    await page.waitForTimeout(135)
    await page.screenshot({ path: '.qa/combat-320.png' })
    await readyBoard(page)
    await attack.dispatchEvent('click', { detail: 1 })
    await turn(page, 1)
    const first = (await read(page)).current.run
    assert.equal(first.floor.enemies.some(enemy => enemy.id === 'slime'), false)
    assert.equal(first.floor.enemies.find(enemy => enemy.id === 'crab').hp, 1)
    assert.equal(first.floor.enemies.find(enemy => enemy.id === 'wisp').hp, 12)
    assert.ok(first.player.hp < player.hp)
    assert.ok(await page.evaluate(() => window.qaNotes.includes(384) && window.qaNotes.includes(171)))

    await tapBoard(page, 4, 6)
    await page.locator('#context').getByText('鈴殻蟹').waitFor()
    await attack.tap()
    await turn(page, 2)
    await readyBoard(page)
    await focus.waitFor({ state: 'hidden' })
    const second = await read(page)
    assert.equal(second.current.run.floor.enemies.some(enemy => enemy.id === 'crab'), false)
    second.current.run.floor.enemies = []
    second.current.run.floor.traps[0].shown = false
    await replaceSave(page, second)
    await page.getByRole('button', { name: '素振り', exact: true }).tap()
    await turn(page, 3)
    const third = await read(page)
    assert.equal(third.current.run.floor.traps[0].shown, true)
    const stair = third.current.run.floor.exit
    third.current.run.floor.ground = [{ ...stair, item: { id: 'fruit', uid: ++third.current.run.serial, upgrade: 0, charges: 1 } }]
    await replaceSave(page, third)
    await tapBoard(page, 5, 5)
    await turn(page, 4)
    const descend = page.getByRole('button', { name: '階段を降りる', exact: true })
    await descend.waitFor()
    await layout(page, 320, 640)
    await page.getByRole('button', { name: '拾う', exact: true }).tap()
    await turn(page, 5)
    await page.locator('#latest[data-event="pickup"] .message-face .sprite-icon').waitFor()
    await page.locator('#latest').getByText(/小星果を拾った/).waitFor()
    assert.equal((await read(page)).current.run.depth, 1)
    await page.getByRole('button', { name: '足踏み' }).tap()
    await turn(page, 6)
    await page.locator('#latest[data-event="pickup"]').waitFor()
    await page.getByRole('button', { name: '履歴' }).tap()
    await page.getByRole('dialog').getByText(/小星果を拾った/).waitFor()
    await page.getByRole('button', { name: '×', exact: true }).tap()
    assert.ok((await read(page)).current.run.player.inventory.some(item => item.uid === third.current.run.serial))
    await descend.tap()
    await page.getByRole('dialog').getByRole('button', { name: '取消' }).tap()
    await turn(page, 6)
    await descend.tap()
    await page.getByRole('dialog').getByRole('button', { name: '降りる' }).tap()
    await turn(page, 7)
    assert.equal((await read(page)).current.run.depth, 2)

    second.current.run.player.hp = 1
    second.current.run.floor.enemies = [{
      id: 'wisp', uid: ++second.current.run.serial, x, y: y - 1, hp: 12, awake: true, stolen: 0, statuses: {},
    }]
    await replaceSave(page, second)
    await page.getByRole('button', { name: '足踏み', exact: true }).tap()
    await page.locator('.board-host[aria-busy="true"]').waitFor()
    const fatal = await read(page)
    assert.equal(fatal.current.run, undefined)
    assert.equal(fatal.current.home.last.outcome, 'death')
    assert.equal(fatal.current.home.last.turn, 3)
    await page.locator('.result').getByText('探索は途絶えた', { exact: true }).waitFor()
    await page.locator('.harbor-map').waitFor()
    const finalRun = structuredClone(third)
    finalRun.current.run.depth = 10
    Object.assign(finalRun.current.run.player, finalRun.current.run.floor.exit)
    await replaceSave(page, finalRun)
    await page.getByRole('button', { name: '踏破する', exact: true }).tap()
    await page.getByRole('dialog').getByRole('button', { name: '踏破する', exact: true }).tap()
    await page.locator('.harbor .result').getByText('回廊を踏破', { exact: true }).waitFor()
    await page.locator('.harbor .mio-reaction[data-event="clear"]').waitFor()
    assert.equal((await read(page)).current.home.shards, 7)
    await page.getByRole('button', { name: 'タイトル', exact: true }).tap()
    await page.getByRole('button', { name: '拠点へ' }).waitFor()
    await enterHarbor(page)
    await page.locator('.harbor .result').getByText('回廊を踏破', { exact: true }).waitFor()
    await context.close()
    console.log('320×640 戦闘・階段・死亡と踏破後の拠点復帰・報酬保存')
  }
  {
    const { page, context } = await open(320, 640)
    await depart(page)
    await turn(page, 0)
    const row = await read(page)
    const { floor, player } = row.current.run
    const x = 10, y = 10
    Object.assign(player, { x, y, hp: player.maxHp })
    Object.assign(floor, { rooms: [{ x: 7, y: 7, w: 7, h: 7 }], traps: [], chests: [], ground: [] })
    for (const grid of [floor.tiles, floor.known, floor.visible]) {
      grid.fill(0)
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) grid[(y + dy) * floor.width + x + dx] = 1
    }
    await page.addInitScript(() => {
      window.qaAttackFrames = []
      window.qaFrameImages = {}
      window.qaFacings = []
      window.qaWalkNoses = {}
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, ...keys) {
        const run = value?.current?.run
        if (this.name === 'slots' && run) window.qaFacings.push([run.player.x, run.player.y, run.player.facing])
        return put.call(this, value, ...keys)
      }
      const blobSources = new WeakMap()
      const imageSources = new Map()
      const xhrResponse = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response')
      Object.defineProperty(XMLHttpRequest.prototype, 'response', { ...xhrResponse, get() {
        const value = xhrResponse.get.call(this)
        if (value instanceof Blob) blobSources.set(value, this.responseURL)
        return value
      } })
      const createObjectURL = URL.createObjectURL
      URL.createObjectURL = function (value) {
        const url = createObjectURL.call(this, value)
        if (blobSources.has(value)) imageSources.set(url, blobSources.get(value))
        return url
      }
      const drawImage = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        if (window.qaCaptureAttacks && this.canvas.getAttribute('aria-label') === 'ダンジョン探索マップ' && args.length === 8) {
          const src = imageSources.get(source.src) ?? source.src
          const atlas = src?.match(/\/(mio-(?:moon-)?(?:attack|walk)|(?:corridor-)?enemies)-[^/]+\.webp$/)?.[1]
          if (atlas) {
            const { a, e, f } = this.getTransform()
            const attacking = atlas.endsWith('-attack')
            const size = attacking ? 40 : 32
            const columns = attacking ? 8 : atlas.endsWith('enemies') ? 5 : 4
            const frame = args[0] / size + columns * (args[1] / size)
            const flipped = a < 0
            window.qaAttackFrames.push({ atlas, frame, x: e, y: f, flipped })
            const key = atlas === 'enemies' ? `${atlas}-${frame}-${e}-${f}` : `${atlas}-${frame}`
            if (atlas !== 'corridor-enemies' && (atlas !== 'enemies' || frame === 5 || frame === 8) && !window.qaFrameImages[key]) {
              queueMicrotask(() => { window.qaFrameImages[key] ??= this.canvas.toDataURL() })
            }
            if (atlas.endsWith('-walk') && [2, 3, 14, 15].includes(frame) && !(key in window.qaWalkNoses)) {
              // Verify the actual atlas pixels drawn by Phaser, not just the facing ID.
              const tile = document.createElement('canvas')
              tile.width = tile.height = 32
              const context = tile.getContext('2d')
              drawImage.call(context, source, args[0], args[1], 32, 32, 0, 0, 32, 32)
              const face = context.getImageData(0, 13, 32, 3).data
              let x = 0, seen = 0
              for (let i = 0; i < face.length; i += 4) {
                const [r, g, b, alpha] = face.subarray(i, i + 4)
                if (alpha && r >= 190 && b >= 100 && r > 1.08 * g && g > 1.1 * b) {
                  x += (i / 4) % 32
                  seen++
                }
              }
              window.qaWalkNoses[key] = seen ? (flipped ? 31 - x / seen : x / seen) : null
            }
          }
        }
        return drawImage.call(this, source, ...args)
      }
    })
    mkdirSync('.qa/mio-facing-frames', { recursive: true })
    const capture = () => page.evaluate(() => { window.qaCaptureAttacks = true })
    const waitFrame = (atlas, frame) => page.waitForFunction(
      ({ atlas, frame }) => window.qaAttackFrames.some(sprite => sprite.atlas === atlas && sprite.frame === frame), { atlas, frame })
    const saveFrame = async (key, label) => {
      const image = await page.evaluate(key => window.qaFrameImages[key], key)
      writeFileSync(`.qa/mio-facing-frames/${label}.png`, Buffer.from(image.split(',')[1], 'base64'))
    }
    const saveSettled = async label => {
      const image = await page.locator('.board-host canvas').evaluate(canvas => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(canvas.toDataURL())))))
      writeFileSync(`.qa/mio-facing-frames/${label}.png`, Buffer.from(image.split(',')[1], 'base64'))
    }
    for (const [index, { x: dx, y: dy }] of [...directions, ...directions].entries()) {
      const moon = index >= 8
      const heading = index % 8
      const outfit = moon ? 'moon' : 'voyage'
      if (moon) {
        row.current.home.cleared = true
        row.current.home.costume = 'moon'
      }
      player.facing = (heading + 4) % 8
      row.current.run.rng = 17
      const walking = moon ? 'mio-moon-walk' : 'mio-walk'
      const idle = heading * 2
      floor.enemies = []
      await replaceSave(page, row)
      await capture()
      await tapBoard(page, 4 + dx, 5 + dy)
      await turn(page, 1)
      await waitFrame(walking, idle + 1)
      await waitFrame(walking, idle)
      assert.deepEqual(await page.evaluate(() => window.qaFacings), [[x + dx, y + dy, heading]])
      if (heading === 1 || heading === 7) {
        const noses = await page.evaluate(() => window.qaWalkNoses)
        for (const frame of [idle, idle + 1]) {
          const nose = noses[`${walking}-${frame}`]
          assert.ok(Number.isFinite(nose) && (nose - 15.5) * dx > 0, `${walking} frame ${frame} faces the wrong way`)
        }
      }
      await saveFrame(`${walking}-${idle + 1}`, `${outfit}-${heading}-step`)
      await saveFrame(`${walking}-${idle}`, `${outfit}-${heading}-idle`)

      floor.enemies = [{ id: 'slime', uid: ++row.current.run.serial, x: x + dx, y: y + dy, hp: 20, awake: true, stolen: 0, statuses: {} }]
      await replaceSave(page, row)
      await capture()
      await page.getByRole('button', { name: '攻撃', exact: true }).tap()
      await turn(page, 1)
      await readyBoard(page)
      const frames = await page.evaluate(() => window.qaAttackFrames)
      const mioAtlas = moon ? 'mio-moon-attack' : 'mio-attack'
      const poses = [heading, heading + 8, heading + 16]
      for (const pose of poses) assert.ok(frames.some(frame => frame.atlas === mioAtlas && frame.frame === pose), `${mioAtlas} ${pose}`)
      assert.ok(frames.some(frame => frame.atlas === mioAtlas && frame.frame === poses[1] &&
        (frame.x - 144) * dx + (frame.y - 176) * dy > 3), `ミオの踏み込み ${heading}`)
      await waitFrame(walking, idle)
      assert.ok(frames.some(frame => frame.atlas === 'corridor-enemies' && frame.frame === 2 &&
        (144 + dx * 32 - frame.x) * dx + (176 + dy * 32 - frame.y) * dy > 3), `敵の踏み込み ${heading}`)
      assert.equal((await read(page)).current.run.player.facing, heading)
      for (const [phase, pose] of poses.entries()) {
        await saveFrame(`${mioAtlas}-${pose}`, `${outfit}-${heading}-attack-${phase}`)
      }
      await saveSettled(`${outfit}-${heading}-after-attack`)
    }
    console.log('320×640 両衣装の8方向移動・待機・攻撃と復帰、南東と南西の実スプライト画素')

    for (const dx of [1, -1]) {
      const heading = dx > 0 ? 1 : 7
      player.facing = 4
      floor.enemies = []
      await replaceSave(page, row)
      await capture()
      await tapBoard(page, 4 + dx * 3, 8)
      await turn(page, 3)
      await waitFrame('mio-moon-walk', heading * 2)
      assert.deepEqual(await page.evaluate(() => window.qaFacings), [1, 2, 3].map(n => [x + dx * n, y + n, heading]))
      assert.ok(await page.evaluate(frame => window.qaAttackFrames.some(sprite => sprite.atlas === 'mio-moon-walk' && sprite.frame === frame),
        heading * 2 + 1))
      await saveFrame(`mio-moon-walk-${heading * 2 + 1}`, `moon-${heading}-auto-step`)
    }
    for (const [id, frame, dx] of [['tick', 5, 1], ['thief', 8, -1]]) {
      const shiftedX = 144 - dx * 32
      const shiftedY = 176 - 32
      floor.enemies = [{ id, uid: ++row.current.run.serial, x: x - dx * 2, y: y - 2, hp: 20, awake: true, stolen: 0, statuses: {} }]
      await replaceSave(page, row)
      await capture()
      await page.getByRole('button', { name: '足踏み', exact: true }).tap()
      await turn(page, 1)
      const enemy = (await read(page)).current.run.floor.enemies[0]
      assert.deepEqual([enemy.x, enemy.y], [x - dx, y - 1])
      await page.waitForFunction(({ frame, shiftedX, shiftedY }) => window.qaAttackFrames.some(sprite =>
        sprite.atlas === 'enemies' && sprite.frame === frame && sprite.x === shiftedX && sprite.y === shiftedY), { frame, shiftedX, shiftedY })
      const step = await page.evaluate(({ frame, shiftedX, shiftedY }) => window.qaAttackFrames.find(sprite =>
        sprite.atlas === 'enemies' && sprite.frame === frame && sprite.x === shiftedX && sprite.y === shiftedY), { frame, shiftedX, shiftedY })
      assert.equal(step.flipped, dx > 0)
      await saveFrame(`enemies-${frame}-${step.x}-${step.y}`, `${id}-step`)
      await page.evaluate(() => { window.qaAttackFrames = []; window.qaFrameImages = {} })
      await page.getByRole('button', { name: '足踏み', exact: true }).tap()
      await turn(page, 2)
      await readyBoard(page)
      const frames = await page.evaluate(() => window.qaAttackFrames)
      const strike = frames.find(sprite => sprite.atlas === 'enemies' && sprite.frame === frame &&
        (sprite.x - shiftedX) * dx > 2 && sprite.y - shiftedY > 2)
      assert.ok(strike, `${id} did not step toward Mio`)
      assert.equal(strike.flipped, dx > 0)
      await saveFrame(`enemies-${frame}-${strike.x}-${strike.y}`, `${id}-attack`)
      const settled = frames.findLast(sprite => sprite.atlas === 'enemies' && sprite.frame === frame &&
        sprite.x === shiftedX && sprite.y === shiftedY)
      assert.ok(settled)
      assert.equal(settled.flipped, dx > 0)
    }
    console.log('320×640 南東と南西の3マス自動移動、錆歯甲虫と影拾いの斜め追跡・斜め攻撃')

    const sampleEnemy = 'corridor-enemies'
    const watch = async (id, dx, dy, hp, label) => {
      floor.enemies = [{ id, uid: ++row.current.run.serial, x: x + dx, y: y + dy, hp,
        awake: true, stolen: 0, statuses: {} }]
      await replaceSave(page, row)
      await capture()
      await page.getByRole('button', { name: label, exact: true }).tap()
      await turn(page, 1)
    }
    for (const [index, id] of ['slime', 'crab', 'bat'].entries()) {
      const idle = index * 5
      await watch(id, 2, 2, 20, '足踏み')
      await waitFrame(sampleEnemy, idle + 1)
      await waitFrame(sampleEnemy, idle)
      await watch(id, 1, 1, 20, '攻撃')
      await waitFrame(sampleEnemy, idle + 3)
      await waitFrame(sampleEnemy, idle + 2)
      await readyBoard(page)
      await watch(id, 1, 1, 1, '攻撃')
      await waitFrame(sampleEnemy, idle + 4)
      await readyBoard(page)
      assert.equal((await read(page)).current.run.floor.enemies.length, 0)
    }
    await page.setViewportSize({ width: 320, height: 568 })
    floor.enemies = []
    player.statuses = { poison: 3, confuse: 2 }
    const exit = floor.exit
    floor.exit = { x, y }
    floor.ground = [{ x, y, item: item(++row.current.run.serial, 'mirror') }]
    await replaceSave(page, row)
    await layout(page, 320, 568)
    await page.getByRole('button', { name: '拾う', exact: true }).waitFor()
    await page.getByRole('button', { name: '階段を降りる', exact: true }).waitFor()
    assert.equal(await page.locator('#latest .message-face').count(), 1)
    await page.screenshot({ path: '.qa/corridor-short-320.png' })
    floor.exit = exit
    player.statuses = {}
    await page.setViewportSize({ width: 320, height: 640 })
    console.log('星灯の回廊の敵3体の5姿勢と、320×568で罠・状態異常・拾得・階段・操作ボタンの配置')

    player.xp = 8
    player.facing = 1
    floor.enemies = [{ id: 'slime', uid: ++row.current.run.serial, x: x + 1, y: y + 1, hp: 1,
      awake: true, stolen: 0, statuses: {} }]
    floor.enemies.push({ id: 'slime', uid: ++row.current.run.serial, x: x - 1, y,
      hp: 30, awake: true, stolen: 0, statuses: {} })
    floor.ground = [{ x, y, item: item(++row.current.run.serial, 'mirror') }]
    await replaceSave(page, row)
    await page.getByRole('button', { name: '攻撃', exact: true }).tap()
    const panel = page.locator('#latest')
    const level = page.locator('#latest[data-event="level"]')
    await level.getByText('やった！ レベル2になったよ！').waitFor()
    await panel.locator('.message-combat').getByText(/与ダメージ \d/).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/mio-reaction-level-320.png' })
    await readyBoard(page)
    await page.getByRole('button', { name: '攻撃', exact: true }).tap()
    await turn(page, 2)
    await readyBoard(page)
    await page.waitForTimeout(1750)
    await level.getByText('やった！ レベル2になったよ！').waitFor()
    await turn(page, 2)
    const panelBounds = await panel.boundingBox()
    await page.getByRole('button', { name: '拾う', exact: true }).tap()
    await page.locator('#latest[data-event="rare"]').getByText(/白波鏡だ/).waitFor()
    assert.deepEqual(await panel.boundingBox(), panelBounds)
    await context.close()
    console.log('320×640 会話の継続と固定レイアウト')
  }
  {
    const { page, context } = await open(320, 640)
    const current = newProfile()
    current.home.shards = 7
    current.home.carry.push(item(100, 'lantern', 1), item(101, 'lens', 2), item(102, 'flint', 2), item(103, 'mirror', 2),
      item(104, 'forge-slot'), item(105, 'forge-crucible'))
    await replaceSave(page, { revision: 1, current, backup: current })
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    await page.getByRole('button', { name: /手荷物/ }).tap()
    await press('眠りのレンズ ＋2')
    await press('遺物を保護')
    await dialog.getByText('保護中', { exact: true }).waitFor()
    assert.equal((await read(page)).current.home.carry.find(entry => entry.uid === 101).locked, true)
    await press('×')

    async function workbench() {
      const forge = await enterFacility(page, '星の工房')
      await press('作業台', forge)
      await dialog.getByRole('heading', { name: '星の工房', exact: true }).waitFor()
    }
    await workbench()
    await press('遺物を合成')
    await press('珊瑚灯 ＋1')
    const protectedMaterial = dialog.getByRole('button', { name: /眠りのレンズ.*保護中/ })
    await protectedMaterial.waitFor()
    assert.equal(await protectedMaterial.isDisabled(), true)
    await press('×')
    await page.getByRole('button', { name: '作業台を使う', exact: true }).tap()
    await press('手荷物・保護')
    await page.getByRole('button', { name: /眠りのレンズ.*保護中/ }).tap()
    await press('保護を解除')
    await dialog.getByRole('button', { name: '遺物を保護' }).waitFor()
    await press('×')

    await page.getByRole('button', { name: '作業台を使う', exact: true }).tap()
    await press('遺物を強化')
    await press('珊瑚灯 ＋1')
    await dialog.getByText('消費する星片', { exact: true }).waitFor()
    const beforeEnhance = await read(page)
    await press('確定へ')
    await press('確認に戻る')
    assert.deepEqual(await read(page), beforeEnhance)
    await press('確定へ')
    await press('強化する')
    await dialog.getByRole('heading', { name: '加工完了' }).waitFor()
    assert.equal(await dialog.locator('.mio-reaction[data-event="fusion"]').count(), 0)
    assert.deepEqual([(await read(page)).current.home.shards, (await read(page)).current.home.carry.find(entry => entry.uid === 100).upgrade], [6, 2])
    await press('工房へ')
    await dialog.getByRole('button', { name: /能力枠を拡張/ }).tap()
    await press('珊瑚灯 ＋2')
    await dialog.getByText('開枠の星晶 ×1').waitFor()
    await press('確定へ')
    await press('能力枠を拡張する')
    await dialog.getByRole('heading', { name: '加工完了' }).waitFor()
    assert.equal((await read(page)).current.home.carry.find(entry => entry.uid === 100).socketBonus, 1)

    await press('工房へ')
    await press('遺物を合成')
    await press('珊瑚灯 ＋2')
    await press('眠りのレンズ ＋2')
    await dialog.getByText('特殊合成', { exact: true }).waitFor()
    await dialog.getByText('夢潮の珊瑚灯 ＋4').waitFor()
    await dialog.getByText('良質 · 攻撃 3 · 防御 3', { exact: true }).waitFor()
    await layout(page, 320, 640)
    assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true)
    await page.screenshot({ path: '.qa/forge-special-320.png' })
    await press('確定へ')
    await press('合成する')
    await dialog.getByRole('heading', { name: '加工完了' }).waitFor()
    await dialog.locator('.mio-reaction[data-event="fusion"]').getByText(/夢潮の珊瑚灯/).waitFor()
    const forged = (await read(page)).current.home
    assert.equal(forged.shards, 3)
    assert.ok(!forged.carry.some(entry => entry.uid === 101 || entry.uid === 104))
    assert.deepEqual(forged.carry.find(entry => entry.uid === 100), {
      id: 'dream-beacon', uid: 100, upgrade: 4, charges: 1, socketBonus: 1, inherited: ['scout'], catalogued: 'dream-beacon',
    })
    await press('×')
    await leaveFacility(page, 'forge')
    await depart(page)
    await turn(page, 0)
    await readyBoard(page)
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await press('星継ぎの星器')
    await press('使う')
    await press('星火の穂先 ＋2')
    await press('白波鏡 ＋2')
    const reflect = dialog.getByRole('checkbox', { name: '隣接攻撃を一部反射' })
    await reflect.uncheck()
    await reflect.check()
    await dialog.getByText('消費する道具').waitFor()
    await press('確定へ')
    await turn(page, 0)
    await press('合成する')
    await turn(page, 1)
    const saved = await read(page)
    assert.equal(saved.current.home.shards, 3)
    assert.ok(!saved.current.run.player.inventory.some(entry => entry.uid === 103 || entry.uid === 105))
    assert.deepEqual(saved.current.run.player.inventory.find(entry => entry.uid === 102).inherited, ['reflect'])
    await page.reload()
    await turn(page, 1)
    assert.deepEqual(await read(page), saved)
    await context.close()
    console.log('320×640 作業台からの強化・保護・枠拡張・特殊合成・探索中の継承と保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    const current = newProfile()
    current.home.shards = 4
    current.home.gold = 5
    const normal = { revision: 1, current, backup: current }
    await replaceSave(page, normal)
    await enterHarbor(page)
    const panel = page.getByRole('dialog')
    const press = (name, scope = panel) => scope.getByRole('button', { name, exact: true }).tap()
    const readDebug = () => read(page, 'star-tide-labyrinth-debug')
    async function openDebug() {
      await page.getByRole('button', { name: '設定', exact: true }).tap()
      await press('デバッグモード')
    }
    async function openTools(tab) {
      await openDebug()
      await press(tab)
    }

    await openDebug()
    await press('通常セーブを複製して開く')
    await press('複製して開く')
    await page.locator('.debug-badge').waitFor()
    assert.equal((await readDebug()).current.home.shards, 4)
    await panel.getByLabel('数量', { exact: true }).fill('20')
    await press('通貨に反映')
    await panel.getByText('反映しました。').waitFor()
    assert.equal((await readDebug()).current.home.shards, 24)
    await panel.getByLabel('通貨', { exact: true }).selectOption('gold')
    await panel.getByLabel('方法', { exact: true }).selectOption('set')
    await panel.getByLabel('数量', { exact: true }).fill('50')
    await press('通貨に反映')
    await panel.getByText('反映しました。').waitFor()
    assert.equal((await readDebug()).current.home.gold, 50)

    await press('道具')
    await panel.getByLabel('名前で検索').fill('珊瑚')
    await panel.getByLabel('種類で絞り込み').selectOption('relic')
    const itemPicker = panel.getByLabel('道具', { exact: true })
    assert.deepEqual(await itemPicker.locator('option').allTextContents(), ['珊瑚灯', '夢潮の珊瑚灯', '珊瑚潮の留め殻', '珊瑚尖の針束'])
    await panel.getByLabel('種類で絞り込み').selectOption('supply')
    assert.equal(await panel.getByRole('button', { name: '道具を入手' }).isDisabled(), true)
    await panel.getByLabel('種類で絞り込み').selectOption('relic')
    await itemPicker.selectOption('lantern')
    await press('道具を入手')
    await panel.getByText('反映しました。').waitFor()
    const relic = (await readDebug()).current.home.carry.find(entry => entry.id === 'lantern')
    await panel.getByLabel('強化値', { exact: true }).fill('8')
    await panel.getByLabel('追加の継承枠（基本2）').fill('1')
    await panel.getByRole('checkbox', { name: '隣接攻撃を一部反射' }).check()
    await press('遺物に反映')
    await panel.getByText('反映しました。').waitFor()
    const edited = (await readDebug()).current.home.carry.find(entry => entry.uid === relic.uid)
    assert.deepEqual([edited.upgrade, edited.socketBonus, edited.inherited], [8, 1, ['reflect']])
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/debug-items-320.png' })
    await press('×')

    const workshop = await enterFacility(page, '星の工房')
    await press('作業台', workshop)
    await press('遺物を強化')
    await press('珊瑚灯 ＋8')
    await press('確定へ')
    await press('強化する')
    await panel.getByRole('heading', { name: '加工完了' }).waitFor()
    assert.equal((await readDebug()).current.home.shards, 22)
    await press('×')
    await leaveFacility(page, 'forge')
    assert.deepEqual(await read(page), normal)

    await openTools('場所')
    await panel.getByLabel('階層', { exact: true }).fill('5')
    await press('指定階層へ移動')
    await readyBoard(page)
    assert.equal((await readDebug()).current.run.depth, 5)
    await openTools('場所')
    await panel.getByLabel('敵', { exact: true }).selectOption('armor')
    await press('敵を出現させる')
    await panel.getByText('反映しました。').waitFor()
    await panel.getByLabel('罠', { exact: true }).selectOption('spike')
    await press('罠を設置する')
    await panel.getByText('反映しました。').waitFor()
    assert.equal((await readDebug()).current.run.floor.enemies.at(-1).id, 'armor')
    assert.equal((await readDebug()).current.run.floor.traps.at(-1).id, 'spike')
    await press('施設を解放')
    await panel.getByText('反映しました。').waitFor()
    assert.ok((await readDebug()).current.debug.unlocked.includes('facility:forge'))

    await press('ミオ')
    await press('無敵にする')
    await panel.getByText('反映しました。').waitFor()
    await panel.getByLabel('レベル', { exact: true }).fill('12')
    await panel.getByLabel('現在HP', { exact: true }).fill('2')
    await panel.getByLabel(/^基礎攻撃/).fill('40')
    await press('ステータスに反映')
    await panel.getByText('反映しました。').waitFor()
    await panel.getByLabel('状態', { exact: true }).selectOption('poison')
    await press('状態に反映')
    await panel.getByText('毒 3T').waitFor()
    await press('状態異常をすべて解除')
    await panel.getByText('現在の状態異常はありません。').waitFor()
    await press('HP・星力を全回復')
    await panel.getByText('反映しました。').waitFor()
    const prepared = (await readDebug()).current
    assert.deepEqual([prepared.run.player.level, prepared.run.player.hp, prepared.run.player.debug.attack, prepared.debug.invincible],
      [12, prepared.run.player.maxHp, 40, true])
    assert.equal(prepared.run.turn, 0)
    await page.reload()
    await readyBoard(page)
    await page.locator('.debug-badge').waitFor()
    assert.deepEqual((await readDebug()).current, prepared)

    await openTools('セーブ')
    await press('通常プレイに戻る')
    await page.locator('.debug-badge').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /拠点へ/ }).waitFor()
    assert.deepEqual(await read(page), normal)
    await openDebug()
    await press('デバッグ用セーブを開く')
    await page.locator('.debug-badge').waitFor()
    await press('セーブ')
    await press('デバッグセーブを初期化')
    await press('初期化する')
    await panel.getByText('デバッグセーブを初期化しました。').waitFor()
    const reset = await readDebug()
    assert.equal(reset.current.run, undefined)
    assert.equal(reset.current.home.shards, 0)
    assert.deepEqual(reset.current, reset.backup)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 デバッグの複製・専用通貨で工房・階層と敵罠・状態変更・再開・初期化・通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    await enterHarbor(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const readDebug = () => read(page, 'star-tide-labyrinth-debug')
    async function tools(tab) {
      await page.getByRole('button', { name: '設定', exact: true }).tap()
      await press('デバッグモード')
      await press(tab)
    }
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン', { exact: true }).selectOption('trial-unidentified')
    await press('指定階層へ移動')
    await readyBoard(page)
    await turn(page, 0)
    const { run } = (await readDebug()).current
    const found = run.floor.ground.find(pile => pile.x === run.player.x + 1 && pile.y === run.player.y).item
    const realName = items[found.id].name
    const fakeName = `未識別の遺物 ${String(run.identification.aliases.indexOf(found.id) + 1).padStart(2, '0')}`
    assert.equal(found.unidentified, true)
    await tapBoard(page, 5, 5)
    await page.locator('.ground-label').getByText(fakeName, { exact: true }).waitFor()
    const spriteStyle = await page.locator('.ground-label .sprite-icon').getAttribute('style')
    const ritualImage = readFileSync('src/assets/ritual.webp').toString('base64')
    assert.ok(spriteStyle.includes(ritualImage) || /ritual-[\w-]+\.webp/.test(spriteStyle), '共通の遺物アトラスを表示する')
    assert.ok(spriteStyle.includes('background-position:100%'), 'アトラスの未識別コマを表示する')
    await page.getByRole('button', { name: '拾う', exact: true }).tap()
    await turn(page, 2)

    await tools('道具')
    for (const id of ['appraisal', 'purification']) {
      await dialog.getByLabel('道具', { exact: true }).selectOption(id)
      await press('道具を入手')
      await dialog.getByText('反映しました。').waitFor()
    }
    await dialog.getByLabel('遺物', { exact: true }).selectOption(String(found.uid))
    await dialog.getByLabel('侵蝕の設定', { exact: true }).selectOption('hidden')
    await press('遺物に反映')
    await dialog.getByText('反映しました。').waitFor()
    assert.equal((await readDebug()).current.run.player.inventory.find(value => value.uid === found.uid).eroded, true)
    await press('×')
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await press(fakeName)
    await dialog.getByRole('heading', { name: fakeName }).waitFor()
    assert.equal(await dialog.getByText(realName).count(), 0)
    assert.equal(await dialog.getByText('固有能力', { exact: true }).count(), 0)
    assert.equal(await dialog.locator('.stat-grid').count(), 0)
    assert.equal(await dialog.locator('.relic-erosion').count(), 0)
    await dialog.getByRole('button', { name: '防御に装備', exact: true }).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/unknown-relic-320.png' })
    await press('一覧へ')
    await press('識星の星符')
    await press('使う')
    await press(fakeName)
    await press('星符を使う')
    await turn(page, 3)
    await page.waitForFunction(() => window.qaNotes.includes(988))
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await dialog.getByRole('button', { name: new RegExp(realName) }).tap()
    await dialog.getByText('識別済み', { exact: true }).waitFor()
    await dialog.getByText('侵蝕', { exact: true }).waitFor()
    await dialog.getByRole('button', { name: /^防御に装備/ }).tap()
    await turn(page, 4)
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await dialog.getByRole('button', { name: new RegExp(realName) }).tap()
    assert.equal(await dialog.getByRole('button', { name: '防御を外す', exact: true }).isDisabled(), true)
    assert.equal(await dialog.getByRole('button', { name: '投げる', exact: true }).count(), 0)
    assert.equal(await dialog.getByRole('button', { name: '置く', exact: true }).count(), 0)
    await press('一覧へ')
    await press('浄潮の星符')
    await press('使う')
    await dialog.getByRole('button', { name: new RegExp(realName) }).tap()
    await press('星符を使う')
    await turn(page, 5)
    await page.waitForFunction(() => window.qaNotes.includes(1568))
    const cured = (await readDebug()).current.run
    assert.equal(cured.player.inventory.find(value => value.uid === found.uid).eroded, undefined)
    assert.equal(cured.player.gear.defense, found.uid)
    assert.equal(cured.player.inventory.find(value => value.uid === found.uid).upgrade, found.upgrade)
    await page.reload()
    await readyBoard(page)
    await turn(page, 5)
    assert.deepEqual((await readDebug()).current.run, cured)

    await tools('道具')
    await dialog.getByLabel('遺物', { exact: true }).selectOption(String(found.uid))
    await dialog.getByLabel('侵蝕の設定', { exact: true }).selectOption('shown')
    await press('遺物に反映')
    await dialog.getByText('反映しました。').waitFor()
    await press('通貨')
    await dialog.getByLabel('数量', { exact: true }).fill('8')
    await press('通貨に反映')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await press('帰還の星符')
    await press('使う')
    await press('帰還')
    await page.locator('.harbor-map').waitFor()
    const workshop = await enterFacility(page, '星の工房')
    await press('作業台', workshop)
    await dialog.getByRole('button', { name: /^侵蝕を解除/ }).tap()
    await dialog.getByRole('button', { name: new RegExp(realName) }).tap()
    await dialog.getByRole('heading', { name: '侵蝕解除の確認' }).waitFor()
    await press('確定へ')
    await press('侵蝕を解除する')
    await dialog.getByRole('heading', { name: '侵蝕解除完了' }).waitFor()
    const after = (await readDebug()).current.home
    assert.equal(after.shards, 6)
    assert.equal(after.carry.find(value => value.uid === found.uid).eroded, undefined)
    assert.equal(after.gear.defense, found.uid)
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 未識別の共通画像・識別と解除SE・装備の固定・再開・星の工房での解除・通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    await enterHarbor(page)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const readDebug = () => read(page, 'star-tide-labyrinth-debug')
    const openBag = () => page.getByRole('button', { name: /^手荷物/ }).tap()
    await openBag()
    await press('ミオの状態')
    await dialog.getByText('発見した共鳴はありません。').waitFor()
    assert.equal(await dialog.getByText('宵火の連刃').count(), 0)
    await press('×')
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('共鳴')
    await press('検証用の遺物を入手', dialog.locator('form').filter({ hasText: '星葬の鐘' }))
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await openBag()
    for (const [name, slot] of [['燈鐘', '防御'], ['星火の穂先', '能力'], ['夜縫いの短剣', '攻撃']]) {
      await dialog.getByRole('button', { name: new RegExp(name) }).tap()
      await dialog.getByRole('button', { name: new RegExp('^' + slot + 'に装備') }).tap()
      await dialog.getByRole('button', { name: 'ミオの状態', exact: true }).waitFor()
    }
    await page.locator('.resonance-banner').getByText(/宵火の連刃・星葬の鐘/).waitFor()
    await dialog.locator('.mio-reaction[data-event="resonance"]').getByText(/宵火の連刃・星葬の鐘/).waitFor()
    await page.waitForFunction(() => window.qaNotes.includes(1760))
    await press('ミオの状態')
    assert.equal(await dialog.getByText('発動中', { exact: true }).count(), 2)
    await dialog.getByText('星火の穂先 ＋ 夜縫いの短剣 ＋ 燈鐘', { exact: true }).waitFor()
    assert.equal(await dialog.getByText('夢返し', { exact: true }).count(), 0)
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/resonance-320.png' })
    const discovered = (await readDebug()).current.home.resonances
    assert.deepEqual(discovered, ['night-ember', 'requiem'])
    await page.reload()
    await page.locator('.debug-badge').waitFor()
    await openBag()
    await dialog.getByRole('button', { name: /燈鐘/ }).tap()
    await press('防御を外す')
    await press('ミオの状態')
    assert.equal(await dialog.getByText('発動中', { exact: true }).count(), 1)
    assert.equal(await dialog.getByText('発見済み', { exact: true }).count(), 1)
    assert.deepEqual((await readDebug()).current.home.resonances, discovered)
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 共鳴の未発見秘匿・検証セット・初回演出・複数発動・解除・保存とデバッグ分離')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    await enterHarbor(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const wallet = async () => (await read(page, 'star-tide-labyrinth-debug')).current.home
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('港の道具屋を試す準備')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    const shop = await enterFacility(page, '道具屋')
    await press('カウンター', shop)
    await press('小星果 8 星貨')
    await dialog.getByRole('heading', { name: '購入の確認' }).waitFor()
    assert.equal((await wallet()).gold, 100)
    await press('購入する')
    await dialog.getByText('購入しました。').waitFor()
    assert.equal((await wallet()).gold, 92)
    await press('売却')
    await dialog.getByRole('button', { name: '小星薬 5 星貨', exact: true }).first().tap()
    await dialog.getByRole('heading', { name: '売却の確認' }).waitFor()
    await press('戻る')
    assert.equal((await wallet()).gold, 92)
    await dialog.getByRole('button', { name: '小星薬 5 星貨', exact: true }).first().tap()
    await press('売却する')
    await dialog.getByText('売却しました。').waitFor()
    assert.equal((await wallet()).gold, 97)
    assert.deepEqual(await read(page), initial)
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/harbor-trade-320.png' })
    await page.reload()
    await page.locator('.harbor-map').waitFor()
    assert.equal((await wallet()).gold, 97)
    await context.close()
    console.log('320×640 港の道具屋の購入・売却・取消・保存再開・通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: typeof name === 'string' }).tap()
    const readDebug = () => read(page, 'star-tide-labyrinth-debug')
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('階層', { exact: true }).fill('3')
    await press('指定階層へ移動')
    await readyBoard(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('場所')
    await press('迷宮の道具屋を試す準備')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await press('拾う', page)
    await turn(page, 1)
    const { run } = (await readDebug()).current
    const goods = run.floor.shop.stock.find(entry => run.player.inventory.some(value => value.uid === entry.uid))
    assert.ok(goods)
    await press('店 · 未払い ' + goods.price, page)
    await dialog.getByRole('heading', { name: '灯商いの店' }).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/dungeon-shop-320.png' })
    await press('星貨 ' + goods.price + ' で精算する')
    await turn(page, 2)
    assert.equal((await readDebug()).current.run.player.gold, 100 - goods.price)
    await press('道具屋', page)
    await press('売却')
    const sale = dialog.locator(`[data-cmd="dungeon-sale-quote:${goods.uid}"]`)
    await sale.tap()
    await press('売却する')
    await turn(page, 3)
    assert.ok((await readDebug()).current.run.player.gold > 100 - goods.price)
    await page.reload()
    await readyBoard(page)
    await turn(page, 3)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 迷宮の道具屋の未払い表示・精算・売却・保存再開・通常セーブの分離')
  }
  {
    const { page, context } = await open(390, 844)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const debugRun = async () => (await read(page, 'star-tide-labyrinth-debug')).current
    const tools = async (tab) => {
      await press('設定', page)
      await press('デバッグモード')
      await press(tab)
    }
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('階層', { exact: true }).fill('3')
    await dialog.getByLabel('特殊フロア', { exact: true }).selectOption('spring')
    await press('指定階層へ移動')
    await readyBoard(page)
    await page.getByText('星力の泉', { exact: true }).first().waitFor()
    await press('星力を補う', page)
    await page.getByText('星力の泉で星力を補った。', { exact: true }).waitFor()
    assert.ok((await debugRun()).run.floor.special.spent)
    await tools('場所')
    await dialog.getByLabel('隠し部屋の入口へ').check()
    await press('指定階層へ移動')
    await readyBoard(page)
    const { floor, player, turn: t } = (await debugRun()).run
    assert.ok(floor.secret && !floor.secret.opened)
    const at = floor.secret.entrance
    await tapBoard(page, at.x - player.x + 4, at.y - player.y + 5)
    await page.getByText(/近くで素振り/).waitFor()
    await layout(page, 390, 844)
    await page.screenshot({ path: '.qa/secret-wall-390.png' })
    await page.locator('#commands [data-cmd="attack"]').tap()
    await turn(page, t + 1)
    assert.ok((await debugRun()).run.floor.secret.opened)
    await page.reload()
    await readyBoard(page)
    assert.equal((await debugRun()).home.exploration.secretRooms, 1)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('390×844 星力の泉の一度きりの回復・壁の刻印・隠し部屋の開放と保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const debugSave = async () => (await read(page, 'star-tide-labyrinth-debug')).current
    await enterHarbor(page)
    let gate = await enterFacility(page, '星門')
    await press('星門を調べる', gate)
    await dialog.getByRole('heading', { name: '星門', exact: true }).waitFor()
    const moon = dialog.locator('input[value="moon-maze"]')
    assert.ok(await moon.isDisabled())
    assert.equal(await dialog.getByText('未解放', { exact: true }).count(), 9)
    await dialog.getByText('蒼潮の遺跡の踏破で解放').waitFor()
    await press('×')
    await leaveFacility(page, 'star-gate', '広場へ')
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('港の道具屋を試す準備')
    await dialog.getByText('反映しました。').waitFor()
    await press('場所')
    await dialog.getByLabel('ダンジョン', { exact: true }).selectOption('moon-maze')
    await press('ダンジョンを解放')
    await dialog.getByText('反映しました。').waitFor()
    const stored = (await debugSave()).home
    await press('×')
    gate = await enterFacility(page, '星門')
    await press('星門を調べる', gate)
    await dialog.getByRole('heading', { name: '星門', exact: true }).waitFor()
    await moon.check()
    await press('星門をくぐる')
    await dialog.getByText('手荷物・装備・星貨を港に残し、Lv.1で探索を始めます。').waitFor()
    await press('持ち込まず出発')
    await readyBoard(page)
    await turn(page, 0)
    const { home: { journal, ...home }, run } = await debugSave()
    assert.deepEqual(home, stored)
    assert.equal(journal.dungeons['moon-maze'].attempts, 1)
    assert.deepEqual([run.dungeon.id, run.player.gold, run.player.inventory.length], ['moon-maze', 0, 0])
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/moon-maze-320.png' })
    await page.reload()
    await readyBoard(page)
    assert.deepEqual((await debugSave()).run, run)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 星門の解放条件・持ち込み禁止の確認・空の手荷物で出発・保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    const archive = await enterFacility(page, '星の書庫')
    await press('閲覧台', archive)
    await dialog.getByRole('heading', { name: '星の書庫の図鑑' }).waitFor()
    assert.equal(await dialog.getByText('星潮の天測盤').count(), 0)
    await press('共鳴')
    assert.equal(await dialog.locator('.archive-entry').count(), 0)
    await press('合成')
    assert.equal(await dialog.locator('.archive-entry').count(), 0)
    await press('×')
    await leaveFacility(page, 'archive')
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('記録')
    await press('図鑑の見本を記録')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    const demoArchive = await enterFacility(page, '星の書庫')
    await press('閲覧台', demoArchive)
    await dialog.getByText('星火の穂先', { exact: true }).tap()
    await dialog.getByText(/最高強化値 \+3/).waitFor()
    await press('共鳴')
    await dialog.locator('.archive-entry').first().waitFor()
    await press('合成')
    await dialog.getByText('夢潮の珊瑚灯', { exact: true }).tap()
    await dialog.getByText('珊瑚灯 ＋ 眠りのレンズ', { exact: true }).waitFor()
    await press('敵')
    await dialog.getByText('迷い灯', { exact: true }).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/archive-320.png' })
    const saved = (await read(page, 'star-tide-labyrinth-debug')).current.home.codex
    await page.reload()
    await page.locator('.harbor-map').waitFor()
    assert.deepEqual((await read(page, 'star-tide-labyrinth-debug')).current.home.codex, saved)
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 星の書庫・未発見情報の秘匿・図鑑の見本とデバッグセーブ分離')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    const monument = await enterFacility(page, '記憶の碑')
    await press('碑を調べる', monument)
    await dialog.getByRole('heading', { name: '記憶の碑', exact: true }).waitFor()
    await press('実績')
    assert.equal(await dialog.getByText('壁の向こうの星', { exact: true }).count(), 0)
    await press('×')
    await leaveFacility(page, 'monument')
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('記録')
    await press('実績と冒険記録の見本を作る')
    await dialog.getByText('反映しました。').waitFor()
    await dialog.getByLabel('実績を検索').fill('月映の神託者')
    await dialog.getByLabel('実績', { exact: true }).selectOption('boss-lunar-oracle')
    await press('選んだ実績を記録')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    const demo = await enterFacility(page, '記憶の碑')
    await press('碑を調べる', demo)
    await dialog.getByText(/死因 星力切れ/).waitFor()
    await press('実績')
    await dialog.getByText('壁の向こうの星', { exact: true }).waitFor()
    await dialog.getByText('月映の神託者を越えて', { exact: true }).waitFor()
    await press('称号')
    await press('帰り星')
    await dialog.locator('p').getByText('帰り星', { exact: true }).waitFor()
    assert.equal((await read(page, 'star-tide-labyrinth-debug')).current.home.journal.title, 'first-return')
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/monument-320.png' })
    await page.reload()
    await page.locator('.harbor-map').waitFor()
    assert.equal((await read(page, 'star-tide-labyrinth-debug')).current.home.journal.title, 'first-return')
    const after = await enterFacility(page, '記憶の碑')
    await press('碑を調べる', after)
    await press('称号')
    await press('称号を外す')
    await dialog.getByText('なし', { exact: true }).waitFor()
    assert.equal((await read(page, 'star-tide-labyrinth-debug')).current.home.journal.title, undefined)
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 記憶の碑・死因付きの記録・隠し実績・称号の選択と保存・解除')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: typeof name === 'string' }).tap()
    const debugSave = async () => (await read(page, 'star-tide-labyrinth-debug')).current.home
    await enterHarbor(page)
    let room = await enterFacility(page, 'ミオの部屋')
    await press('ミオの机', room)
    await dialog.getByRole('heading', { name: 'ミオの部屋', exact: true }).waitFor()
    assert.ok(await dialog.getByRole('button', { name: /^月灯りの装い/ }).isDisabled())
    await press('BGM鑑賞')
    await page.evaluate(() => { window.qaNotes = [] })
    await press(/^迷宮のしじま/)
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 369.99) < 0.01))
    await page.evaluate(() => { window.qaNotes = [] })
    await press('×')
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 587.33) < 0.01))
    await leaveFacility(page, 'mio-room')
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('ミオ')
    await press('月灯りの装いを解放')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    room = await enterFacility(page, 'ミオの部屋')
    const stage = room.locator('.field-stage')
    const original = await stage.getAttribute('style')
    await press('ミオの机', room)
    await press(/^月灯りの装い/)
    await dialog.getByRole('button', { name: /^月灯りの装い.*着用中/ }).waitFor()
    assert.equal((await debugSave()).costume, 'moon')
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/mio-room-320.png' })
    assert.notEqual(await stage.getAttribute('style'), original)
    await page.reload()
    await page.locator('.harbor-map').waitFor()
    assert.equal((await debugSave()).costume, 'moon')
    assert.notEqual(await page.locator('.harbor-map .field-stage').getAttribute('style'), original)
    room = await enterFacility(page, 'ミオの部屋')
    await press('ミオの机', room)
    await press(/^旅立ちの装い/)
    await dialog.getByRole('button', { name: /^旅立ちの装い.*着用中/ }).waitFor()
    assert.equal((await debugSave()).costume, undefined)
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 ミオの部屋・BGM鑑賞と港への復帰・外見の解放・着替え・保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: typeof name === 'string' }).tap()
    const debugSave = async () => (await read(page, 'star-tide-labyrinth-debug')).current
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('永続強化を試す準備')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    const shop = await enterFacility(page, '星の工房')
    await press('作業台', shop)
    await press('ミオの永続強化')
    await press(/^最大HP/)
    await dialog.getByRole('heading', { name: '最大HPの強化', exact: true }).waitFor()
    await dialog.getByText('34', { exact: true }).waitFor()
    await dialog.getByText('4 個', { exact: true }).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/training-320.png' })
    assert.equal((await debugSave()).home.shards, 100)
    await press('星片を使って強化')
    await dialog.getByText('強化しました。').waitFor()
    assert.deepEqual([(await debugSave()).home.shards, (await debugSave()).home.training.hp], [96, 1])
    await press('×')
    await leaveFacility(page, 'forge')
    await depart(page)
    await readyBoard(page)
    const first = (await debugSave()).run.player
    assert.deepEqual([first.hp, first.maxHp, first.training.hp], [34, 34, 1])
    await press('設定', page)
    await press('デバッグモード')
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン', { exact: true }).selectOption('moon-maze')
    await press('指定階層へ移動')
    await readyBoard(page)
    const { run, home } = await debugSave()
    assert.deepEqual([run.player.hp, run.player.maxHp, run.player.training, home.training.hp], [32, 32, undefined, 1])
    await page.reload()
    await readyBoard(page)
    assert.equal((await debugSave()).home.training.hp, 1)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 永続強化の費用と確認・持ち込み可否での補正の切り替え・保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    await depart(page)
    await turn(page, 0)
    const row = await read(page)
    const { run } = row.current
    const { player, floor } = run
    run.depth = 2
    run.rng = 17
    Object.assign(player, { x: 10, y: 10, facing: 2 })
    floor.tiles.fill(1)
    floor.known.fill(1)
    floor.visible.fill(1)
    floor.traps = []
    floor.chests = []
    floor.enemies = [{ id: 'bat', uid: ++run.serial, x: 11, y: 10, hp: 1, awake: true, stolen: 0, statuses: {} }]
    await replaceSave(page, row)
    await page.getByRole('button', { name: '攻撃', exact: true }).tap()
    await turn(page, 1)
    await readyBoard(page)
    const defeated = { 'star-lantern': [2] }
    assert.deepEqual((await read(page)).current.home.codex.enemyPlaces.bat, defeated)
    await page.reload()
    await turn(page, 1)
    await readyBoard(page)
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await page.getByRole('button', { name: '帰還の星符', exact: true }).tap()
    await page.getByRole('button', { name: '使う', exact: true }).tap()
    await page.getByRole('button', { name: '帰還', exact: true }).tap()
    await page.locator('.harbor-map').waitFor()
    const archive = await enterFacility(page, '星の書庫')
    await archive.getByRole('button', { name: '閲覧台', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: '敵', exact: true }).tap()
    await dialog.getByText('累計討伐', { exact: true }).waitFor()
    await dialog.getByText('1 体', { exact: true }).waitFor()
    await dialog.locator('summary').getByText('宵羽蝠', { exact: true }).tap()
    await dialog.getByText('討伐 1', { exact: true }).waitFor()
    await dialog.getByText('特殊能力　ときどき2回行動する', { exact: true }).waitFor()
    await dialog.getByText('星灯の回廊 2F', { exact: true }).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/enemy-codex-320.png' })
    assert.deepEqual((await read(page)).current.home.codex.enemyPlaces.bat, defeated)
    await context.close()
    console.log('320×640 通常プレイの討伐、再開と帰還後の敵図鑑、累計・特殊能力・出現場所')
  }
  {
    const { page, context } = await open(320, 640)
    const current = newProfile()
    Object.assign(current.home, { gold: 2100, bank: 450 })
    await replaceSave(page, { revision: 1, current, backup: current })
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    async function visitBank() {
      await enterHarbor(page)
      const vault = await enterFacility(page, '遺物倉庫')
      await press('保管箱', vault)
      await press('星貨')
      await dialog.getByRole('heading', { name: '星貨の預金', exact: true }).waitFor()
    }
    const amount = dialog.getByRole('textbox', { name: '金額' })
    const balances = async () => {
      const { gold, bank } = (await read(page)).current.home
      return [gold, bank]
    }
    await visitBank()
    await press('＋1000')
    await press('＋500')
    await press('＋100')
    assert.equal(await amount.inputValue(), '1600')
    await dialog.locator('[data-bank-gold]').getByText('500', { exact: true }).waitFor()
    await dialog.locator('[data-bank-saved]').getByText('2,050', { exact: true }).waitFor()
    for (const rejected of ['-1', '1.5', 'abc', '2101']) {
      await amount.fill(rejected)
      assert.ok(await dialog.getByRole('button', { name: '預ける', exact: true }).isDisabled())
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
    }
    await amount.fill('２７５')
    await dialog.locator('[data-bank-gold]').getByText('1,825', { exact: true }).waitFor()
    await dialog.locator('[data-bank-saved]').getByText('725', { exact: true }).waitFor()
    assert.deepEqual(await balances(), [2100, 450])
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/bank-320.png' })
    await press('預ける')
    await dialog.getByText('星貨を預けました。').waitFor()
    assert.deepEqual(await balances(), [1825, 725])
    await press('引き出し')
    await amount.fill('726')
    assert.ok(await dialog.getByRole('button', { name: '引き出す', exact: true }).isDisabled())
    await amount.fill('225')
    await press('引き出す')
    await dialog.getByText('星貨を引き出しました。').waitFor()
    assert.deepEqual(await balances(), [2050, 500])
    await press('全額')
    await press('引き出す')
    await dialog.getByText('星貨を引き出しました。').waitFor()
    assert.deepEqual(await balances(), [2550, 0])
    await press('預け入れ')
    await press('全額')
    await press('預ける')
    await dialog.getByText('星貨を預けました。').waitFor()
    await page.reload()
    await page.getByRole('button', { name: '拠点へ', exact: true }).waitFor()
    assert.deepEqual(await balances(), [0, 2550])
    await visitBank()
    await dialog.getByText('2,550', { exact: true }).waitFor()
    await context.close()
    console.log('320×640 倉庫の任意額と全額の入出金、加算ボタン、不正入力の拒否、残高の保存再開')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const debugSave = async () => (await read(page, 'star-tide-labyrinth-debug')).current
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await press('指定階層へ移動')
    await readyBoard(page)
    const tools = async () => {
      await press('設定', page)
      await press('デバッグモード')
      await press('場所')
    }
    async function stepOn(id, chance, outcome) {
      await tools()
      await dialog.getByLabel('罠', { exact: true }).selectOption(id)
      await dialog.getByLabel('罠の発動率', { exact: true }).selectOption(chance)
      await dialog.getByLabel('未発見で設置').check()
      await press('罠を設置する')
      await dialog.getByText('反映しました。').waitFor()
      const { run } = await debugSave()
      const trap = run.floor.traps.at(-1)
      assert.equal(trap.shown, false)
      await press('×')
      await tapBoard(page, 4 + trap.x - run.player.x, 5 + trap.y - run.player.y)
      await turn(page, run.turn + 1)
      await page.locator(`#latest[data-trap="${outcome}"]`).waitFor()
      await readyBoard(page)
      assert.equal((await debugSave()).run.floor.traps.at(-1).shown, true)
    }
    await stepOn('spike', '0', 'missed')
    await stepOn('venom', '100', 'activated')
    await page.locator('#conditions [data-status="poison"]').getByText('5T', { exact: true }).waitFor()
    await page.locator('#latest').getByText(/青毒の噴気孔を踏んだ。発動し、毒/).waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/traps-320.png' })
    await page.reload()
    await readyBoard(page)
    await page.locator('#conditions [data-status="poison"]').getByText('5T', { exact: true }).waitFor()
    await press('履歴', page)
    await dialog.getByRole('heading', { name: '罠の記録' }).waitFor()
    await dialog.getByText(/古びた針床を踏んだ。不発/).waitFor()
    await dialog.getByText(/青毒の噴気孔を踏んだ。発動/).waitFor()
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 デバッグの罠発動率と未発見配置・毒の残りターン・履歴と再開・通常セーブの分離')
  }
  {
    const { page, context } = await open(390, 844)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const debugRun = async () => (await read(page, 'star-tide-labyrinth-debug')).current.run
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('ボス', { exact: true }).selectOption('astral-warden')
    await press('ボス戦へ移動')
    await readyBoard(page)
    await page.getByTitle('星環の祭殿', { exact: true }).waitFor()
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 73.42) < 0.01))
    await press('足踏み', page)
    await turn(page, 1)
    await press('足踏み', page)
    await turn(page, 2)
    await page.locator('#latest.boss-warning').getByText(/星環の光条まで 1ターン/).waitFor()
    await layout(page, 390, 844)
    await page.screenshot({ path: '.qa/boss-arena-390.png' })
    const before = await debugRun()
    assert.equal(before.floor.boss.attack.move, 'beam')
    await page.reload()
    await readyBoard(page)
    await page.locator('#latest.boss-warning').getByText(/星環の光条まで 1ターン/).waitFor()
    await tapBoard(page, 4, 6)
    await turn(page, 3)
    await readyBoard(page)
    assert.equal((await debugRun()).player.hp, before.player.hp)
    await press('設定', page)
    await press('デバッグモード')
    await press('場所')
    await dialog.getByLabel('ボス', { exact: true }).selectOption('lunar-oracle')
    await press('ボス戦へ移動')
    await readyBoard(page)
    await page.getByTitle('月映の祭壇').waitFor()
    const lunarTurn = (await debugRun()).turn
    await press('足踏み', page)
    await turn(page, lunarTurn + 1)
    await press('足踏み', page)
    await turn(page, lunarTurn + 2)
    await page.locator('#latest.boss-warning').getByText(/月鏡の十字光まで 2ターン/).waitFor()
    await page.screenshot({ path: '.qa/lunar-arena-390.png' })
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('390×844 ボス2種のデバッグ移動・専用BGM・攻撃予告・回避・保存と通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    const initial = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await press('指定階層へ移動')
    await readyBoard(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('場所')
    await dialog.getByLabel('敵を検索').fill('潮縫い')
    const enemy = dialog.getByLabel('敵', { exact: true })
    assert.deepEqual(await enemy.locator('option').allTextContents(), ['潮縫いクラゲ'])
    await press('敵を出現させる')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await page.reload()
    await readyBoard(page)
    const debug = (await read(page, 'star-tide-labyrinth-debug')).current
    assert.ok(debug.run.floor.enemies.some(value => value.id === 'tide-healer'))
    assert.deepEqual(await read(page), initial)
    await context.close()
    console.log('320×640 新しい敵の検索・出現・再開と通常セーブの分離')
  }
  {
    const { page, context } = await open(390, 844)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const debugRun = async () => (await read(page, 'star-tide-labyrinth-debug')).current.run
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン').selectOption('drowned-sanctum')
    await dialog.getByLabel('浅瀬の近くへ').check()
    await press('指定階層へ移動')
    await readyBoard(page)
    await page.getByTitle('深星の聖域').waitFor()
    const { floor, player } = await debugRun()
    const at = floor.tiles.findIndex((tile, i) => {
      const x = i % floor.width, y = Math.floor(i / floor.width)
      return tile === 2 && Math.max(Math.abs(player.x - x), Math.abs(player.y - y)) === 1 &&
        floor.tiles[y * floor.width + player.x] && floor.tiles[player.y * floor.width + x] &&
        !floor.enemies.some(e => e.x === x && e.y === y)
    })
    assert.notEqual(at, -1)
    await tapBoard(page, 4 + at % floor.width - player.x, 5 + Math.floor(at / floor.width) - player.y)
    await turn(page, 1)
    await readyBoard(page)
    const after = await debugRun()
    assert.equal(after.player.y * floor.width + after.player.x, at)
    assert.equal(after.player.stars, player.stars - 1)
    await page.locator('#conditions [data-terrain="shallows"]').waitFor()
    await layout(page, 390, 844)
    await page.screenshot({ path: '.qa/sanctum-390.png' })
    await page.reload()
    await readyBoard(page)
    assert.equal((await debugRun()).player.stars, player.stars - 1)
    await press('設定', page)
    await press('デバッグモード')
    await press('道具')
    await dialog.getByLabel('名前で検索').fill('灯塩')
    await dialog.getByLabel('道具', { exact: true }).selectOption('flare-salt')
    await press('道具を入手')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await press('道具', page)
    await dialog.getByRole('button', { name: /潮照らしの灯塩/ }).tap()
    await press('使う')
    await turn(page, 2)
    await readyBoard(page)
    assert.equal((await debugRun()).floor.tiles[at], 1)
    assert.equal(await page.locator('#conditions [data-terrain="shallows"]').count(), 0)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('390×844 深星の聖域の浅瀬・星力消費・灯塩で乾燥・再開・通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('共鳴')
    await dialog.getByText('星環の照準', { exact: true }).waitFor()
    const craft = dialog.locator('form[data-debug-action="forge-kit"]').filter({ hasText: '貫星の紡ぎ針' })
    await press('素材を入手', craft)
    await dialog.getByText('反映しました。').waitFor()
    const prepared = (await read(page, 'star-tide-labyrinth-debug')).current
    assert.ok(prepared.home.carry.some(value => value.id === 'wake-needle'))
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン').selectOption('blue-ruins')
    await dialog.getByLabel('階層', { exact: true }).fill('8')
    await dialog.getByLabel('特殊フロア', { exact: true }).selectOption('veil')
    await press('指定階層へ移動')
    await readyBoard(page)
    await page.locator('.dungeon-name').getByText('薄明の霧', { exact: true }).waitFor()
    assert.equal((await read(page, 'star-tide-labyrinth-debug')).current.run.floor.special.id, 'veil')
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 共鳴・特殊合成のデバッグ準備・新しい特殊フロアの指定と通常セーブの分離')
  }
  {
    const { page, context } = await open(320, 640)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン').selectOption('void-abyss')
    await dialog.getByLabel('階層', { exact: true }).fill('99')
    await press('指定階層へ移動')
    await readyBoard(page)
    await page.getByTitle('虚空の深淵').waitFor()
    await layout(page, 320, 640)
    await page.screenshot({ path: '.qa/abyss-99-320.png' })
    await page.reload()
    await readyBoard(page)
    const save = (await read(page, 'star-tide-labyrinth-debug')).current.run
    assert.equal(save.depth, 99)
    assert.equal(save.player.level, 1)
    assert.equal(save.floor.gate, undefined)
    assert.deepEqual(save.player.inventory, [])
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('320×640 99Fへの直接移動・持ち込み禁止と再開・通常セーブの分離')
  }
  {
    const { page, context } = await open(390, 844)
    const normal = await read(page)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    await enterHarbor(page)
    await press('設定', page)
    await press('デバッグモード')
    await press('デバッグ用セーブを開く')
    await press('場所')
    await dialog.getByLabel('移動先のダンジョン').selectOption('endless-corridor')
    await dialog.getByLabel('階層', { exact: true }).fill('120')
    await press('指定階層へ移動')
    await readyBoard(page)
    await page.locator('#hud .floor').getByText(/120\s*F/).waitFor()
    await layout(page, 390, 844)
    await page.screenshot({ path: '.qa/endless-120-390.png' })
    await page.reload()
    await readyBoard(page)
    const save = (await read(page, 'star-tide-labyrinth-debug')).current
    assert.equal(save.run.depth, 120)
    assert.equal(save.run.dungeon.id, 'endless-corridor')
    assert.ok(save.run.floor.chests.some(chest => chest.item.id === 'endless-glass'))
    assert.ok(save.run.floor.gate)
    assert.equal(save.home.journal.dungeons['endless-corridor'].depth, 120)
    assert.deepEqual(await read(page), normal)
    await context.close()
    console.log('390×844 無限回廊120F・定期帰還・限定遺物・最高階記録と再開')
  }
  if (process.env.LABYRINTH_STRESS) {
    const { page, context } = await open(320, 640)
    await depart(page)
    await readyBoard(page)
    const row = await read(page)
    row.current.run.floor.enemies = []
    row.current.run.floor.traps = []
    row.current.run.floor.rooms = []
    await replaceSave(page, row)
    const cdp = await context.newCDPSession(page)
    await cdp.send('HeapProfiler.collectGarbage')
    const before = (await cdp.send('Runtime.getHeapUsage')).usedSize
    const samples = []
    const wait = page.getByRole('button', { name: '足踏み', exact: true })
    for (let t = 1; t <= 120; t++) {
      const start = performance.now()
      await wait.tap()
      await turn(page, t)
      samples.push(performance.now() - start)
    }
    await cdp.send('HeapProfiler.collectGarbage')
    const after = (await cdp.send('Runtime.getHeapUsage')).usedSize
    await cdp.detach()
    await page.reload()
    await readyBoard(page)
    await turn(page, 120)
    assert.equal((await read(page)).current.run.turn, 120)
    assert.ok((await read(page)).current.run.log.length <= 12)
    await context.close()
    samples.sort((a, b) => a - b)
    console.log('320×640 120ターン連続入力と再開', JSON.stringify({
      turnP95Ms: Math.round(samples[Math.floor(samples.length * 0.95)]), heapBefore: before, heapAfter: after,
    }))
  }
  if (process.env.LABYRINTH_LEGACY_SAVE) {
    const { page, context } = await open(390, 844)
    const legacy = JSON.parse(readFileSync(process.env.LABYRINTH_LEGACY_SAVE, 'utf8'))
    await replaceSave(page, legacy)
    await turn(page, legacy.current.run.turn)
    assert.deepEqual(await read(page), legacy)
    await page.getByRole('button', { name: '足踏み', exact: true }).tap()
    await turn(page, legacy.current.run.turn + 1)
    const after = await read(page)
    assert.equal(after.current.version, legacy.current.version)
    assert.equal(after.revision, legacy.revision + 1)
    await context.close()
    console.log('公開版 v0.1.0 による探索中セーブを現行版で継続')
  }
  {
    const { page, context } = await open(320, 568)
    const fixture = newProfile()
    fixture.home.shards = 20
    fixture.home.warehouse = [item(20, 'mirror', 1), item(21, 'mirror', 4)]
    await replaceSave(page, { revision: 1, current: fixture, backup: fixture })
    await enterHarbor(page)
    const vault = await enterFacility(page, '遺物倉庫')
    const { station } = rooms.vault
    await tapField(page, station.x, station.y)
    await atFieldCell(page, station.x, station.y)
    await vault.getByRole('button', { name: '預ける', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: '拡張', exact: true }).tap()
    await dialog.getByText('200枠 → 300枠', { exact: true }).waitFor()
    await dialog.getByRole('button', { name: '拡張する', exact: true }).tap()
    await dialog.getByText('保管 2 / 300 枠').waitFor()
    assert.equal((await read(page)).current.home.shards, 8)
    await dialog.getByRole('searchbox', { name: '名前で検索' }).fill('小星薬')
    await dialog.getByRole('button', { name: '一括選択', exact: true }).tap()
    await dialog.getByRole('button', { name: /小星薬.*選択/ }).tap()
    await dialog.getByRole('button', { name: 'まとめて預ける', exact: true }).tap()
    await dialog.getByRole('button', { name: '預ける', exact: true }).tap()
    await dialog.getByText('保管 3 / 300 枠').waitFor()
    await dialog.getByRole('button', { name: '取り出す', exact: true }).tap()
    await dialog.getByRole('searchbox', { name: '名前で検索' }).fill('白波鏡')
    await dialog.locator('.vault-line').filter({ hasText: '＋4' }).getByRole('button', { name: '詳細' }).tap()
    await dialog.getByText('同じ遺物と比較').waitFor()
    await dialog.getByRole('button', { name: 'お気に入り登録', exact: true }).tap()
    await dialog.getByRole('button', { name: '保護する', exact: true }).tap()
    await dialog.getByRole('button', { name: '保護解除', exact: true }).waitFor()
    await dialog.getByRole('button', { name: '倉庫一覧へ', exact: true }).tap()
    await dialog.getByText('絞り込み・並べ替え').tap()
    await dialog.getByLabel('系統', { exact: true }).selectOption('潮')
    await dialog.getByLabel('希少性', { exact: true }).selectOption('2')
    await dialog.getByLabel('お気に入り', { exact: true }).check()
    assert.equal(await dialog.locator('.vault-line').count(), 1)
    await page.screenshot({ path: '.qa/v091-vault-320.png' })
    const saved = (await read(page)).current
    assert.equal(saved.home.storageRank, 1)
    assert.ok(saved.home.warehouse.find(value => value.uid === 21)?.favorite && saved.home.warehouse.find(value => value.uid === 21)?.locked)
    assert.deepEqual(saved.home.warehouse.filter(value => value.id === 'salve').map(value => value.uid), [1, 2])
    await dialog.getByRole('button', { name: '×', exact: true }).tap()
    await leaveFacility(page, 'vault')
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await dialog.getByRole('button', { name: '標準', exact: true }).tap()
    await dialog.getByRole('button', { name: '速い', exact: true }).waitFor()
    const ambience = dialog.getByLabel('環境音量')
    await ambience.evaluate(input => { input.value = '42'; input.dispatchEvent(new Event('change', { bubbles: true })) })
    await page.waitForFunction(async () => {
      const db = await new Promise(resolve => { const request = indexedDB.open('star-tide-labyrinth', 1); request.onsuccess = () => resolve(request.result) })
      return new Promise(resolve => {
        const get = db.transaction('slots').objectStore('slots').get(1)
        get.onsuccess = () => { db.close(); resolve(get.result.current.settings.ambience === 42) }
      })
    })
    assert.equal((await read(page)).current.settings.fastEffects, true)
    await context.close()
    console.log('320×568 倉庫拡張・一括移動・スタック・検索・系統／希少性絞り込み・比較・保護・環境音と演出速度の保存')
  }
  {
    const out = '.qa/v093'
    mkdirSync(out, { recursive: true })
    const { page, context } = await open(320, 568)
    const profile = newProfile()
    assert.ok(start(profile, 17))
    const run = profile.run
    const { player, floor } = run
    floor.enemies = []; floor.traps = []; floor.ground = []
    player.gear = {}
    const makeItem = (id, upgrade = 0) => item(++run.serial, id, upgrade)
    for (const [atlas, file] of [['relicHunt','relic-hunt'], ['relicWard','relic-ward'], ['relicTrail','relic-trail']]) {
      player.inventory = expandedRelics.filter(def => def.atlas === atlas).map(def => makeItem(def.id))
      await replaceSave(page, { revision: 1, current: profile, backup: profile })
      await layout(page, 320, 568)
      await page.getByRole('button', { name: '道具', exact: true }).tap()
      const dialog = page.getByRole('dialog')
      const icons = await dialog.locator('.item-list .sprite-icon').evaluateAll(images => images.map(image => [image.style.backgroundImage, image.style.backgroundPosition]))
      assert.equal(icons.length, 12)
      assert.ok(icons.every(([url]) => url.includes(file)))
      assert.equal(new Set(icons.map(([, pos]) => pos)).size, 12)
      await page.screenshot({ path: out + '/' + file + '-320.png' })
      await dialog.getByRole('button', { name: '×', exact: true }).tap()
    }
    const unknown = { ...makeItem('silver-hourglass', 3), unidentified: true }
    const tool = makeItem('forked-dowser', 1)
    player.inventory = [unknown, tool]
    run.identification = { known: [], aliases: [unknown.id] }
    floor.ground = [{ x: player.x, y: player.y, item: { ...makeItem('moonfang'), unidentified: true } }]
    run.identification.aliases.push('moonfang')
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    const hidden = dialog.getByRole('button', { name: '未識別の遺物 01', exact: true })
    const sprite = await hidden.locator('.sprite-icon').getAttribute('style')
    assert.ok(sprite.includes(readFileSync('src/assets/ritual.webp').toString('base64')) || /ritual-[\w-]+/.test(sprite))
    assert.ok(!sprite.includes('relic-trail') && !(await hidden.locator('.item-rarity').count()))
    await hidden.tap()
    await dialog.getByText('装備・発動・識星の星符で正体が分かります。').waitFor()
    assert.equal(await dialog.getByText('白銀の砂漏').count(), 0)
    await dialog.getByRole('button', { name: '一覧へ', exact: true }).tap()
    await dialog.getByRole('button', { name: /雫追いの探り棒/ }).tap()
    await dialog.getByText('階段または踏破門への方角と距離が分かる。').waitFor()
    await dialog.getByRole('button', { name: '発動', exact: true }).tap()
    await turn(page,1)
    assert.ok((await read(page)).current.run.log.some(line => /階段は.*マス先/.test(line)))
    const charm = makeItem('starlit-drawstring', 2)
    player.inventory = [charm, tool]
    player.gear = { ability: charm.uid }
    floor.gate = { x: player.x, y: player.y }; floor.returnLimit = 1
    floor.ground = []
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await page.getByRole('button', { name: '帰還する', exact: true }).tap()
    await dialog.getByText('最大 2 点を選べます。選ばない品は迷宮に残ります。').waitFor()
    await page.screenshot({ path: out + '/return-slots-320.png' })
    assert.deepEqual(errors, [])
    console.log('320×568 新規遺物36点の全専用コマ、未識別表示、階段探知と帰還枠')
    await context.close()
  }
  {
    const out = '.qa/v095'
    mkdirSync(out, { recursive: true })
    const { page, context } = await open(320, 568)
    const profile = newProfile()
    assert.ok(start(profile, 17))
    const run = profile.run
    const { floor, player } = run
    floor.chests = []; floor.ground = []; floor.enemies = []
    Object.assign(player, { x: 10, y: 10, gear: {} })
    for (let y = 5; y <= 15; y++) for (let x = 6; x <= 14; x++) floor.tiles[y * floor.width + x] = 1
    sight(floor, player)
    floor.traps = expandedTraps.map((trap, index) => ({ x: 7 + index % 6, y: 8 + Math.floor(index / 6), id: trap.id, shown: true }))
    player.inventory = [...expandedBags, ...expandedSupplies].map(def => item(++run.serial, def.id))
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await layout(page, 320, 568)
    await page.screenshot({ path: `${out}/traps-320.png` })
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    const icons = await dialog.locator('.item-list .sprite-icon').evaluateAll(images => images.map(image => [image.style.backgroundImage, image.style.backgroundPosition]))
    assert.equal(icons.length, 17)
    for (const [sheet, expected] of [['expedition-bags', 5], ['expedition-tools', 12]]) {
      assert.equal(new Set(icons.filter(([url]) => url.includes(sheet)).map(([, pos]) => pos)).size, expected)
    }
    await page.screenshot({ path: `${out}/items-320.png` })
    floor.enemies = [{ uid: ++run.serial, id: 'slime', x: 12, y: 10, hp: 12, statuses: { sleep: 3 }, awake: true, stolen: 0 }]
    floor.traps = [{ id: 'binding-vine', x: 11, y: 10, shown: false }]
    run.rng = Array.from({ length: 1000 }, (_, i) => i + 1).find(seed => roll({ rng: seed }, 100) < 60)
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await page.getByRole('button', { name: '道具', exact: true }).tap()
    await dialog.getByRole('button', { name: /潮磁の弧/ }).tap()
    await dialog.getByRole('button', { name: '使う', exact: true }).tap()
    await dialog.getByRole('button', { name: '潮しずく', exact: true }).tap()
    await turn(page, 1)
    const played = (await read(page)).current.run
    assert.equal(played.floor.enemies[0].x, 11)
    assert.equal(played.floor.traps[0].shown, true)
    assert.equal(played.trapHistory.at(-1).outcome, 'activated')
    assert.equal(played.trapHistory.at(-1).player, false)
    await page.screenshot({ path: `${out}/pulled-trap-320.png` })
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 消耗品12種と収納5種の専用アイコン、罠11種、対象指定から敵を引き寄せ、罠と1ターンの保存')
  }
  {
    const out = '.qa/v096'
    mkdirSync(out, { recursive: true })
    const { page, context } = await open(320, 568)
    const dialog = page.getByRole('dialog')
    const press = (name, scope = dialog) => scope.getByRole('button', { name, exact: true }).tap()
    const book = newProfile()
    book.home.carry = collectionRelics.map((def, index) => item(index + 30, def.id))
    await replaceSave(page, { revision: 1, current: book, backup: book })
    await enterHarbor(page)
    await page.getByRole('button', { name: /手荷物/ }).tap()
    const frames = await dialog.locator('.item-list .sprite-icon').evaluateAll(icons => icons.map(icon => [icon.style.backgroundImage, icon.style.backgroundPosition]))
    assert.equal(frames.length, 16)
    assert.ok(frames.every(([image]) => image.includes('collection-forge')))
    assert.equal(new Set(frames.map(([, position]) => position)).size, 16)
    await page.screenshot({ path: `${out}/fusion-items-320.png` })

    const profile = newProfile()
    profile.home.carry = [item(31, 'chime-fork', 2), item(32, 'wick-shears', 3)]
    profile.home.shards = 3
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await enterHarbor(page)
    const forge = await enterFacility(page, '星の工房')
    await press('作業台', forge)
    await press('遺物を合成')
    await dialog.getByRole('button', { name: /鈴断ちの音叉/ }).tap()
    await dialog.getByRole('button', { name: /灯芯切り/ }).tap()
    await dialog.getByText('火葬鐘の音叉 ＋5', { exact: false }).waitFor()
    await page.screenshot({ path: `${out}/fusion-preview-320.png` })
    await press('確定へ')
    await press('合成する')
    await dialog.getByRole('heading', { name: '加工完了' }).waitFor()
    const crafted = (await read(page)).current
    assert.deepEqual(crafted.home.codex.fusions, ['ember-fork'])
    assert.equal(crafted.home.carry[0].upgrade, 5)
    assert.equal(crafted.home.shards, 0)
    await page.reload()
    await enterHarbor(page)
    const archive = await enterFacility(page, '星の書庫')
    await press('閲覧台', archive)
    await press('共鳴')
    assert.equal(await dialog.locator('.archive-entry').count(), 0)
    await press('合成')
    assert.equal(await dialog.locator('.archive-entry').count(), 1)
    await dialog.getByText('火葬鐘の音叉', { exact: true }).tap()
    await dialog.getByText(/鈴断ちの音叉.*灯芯切り/).waitFor()
    await dialog.getByText('発動', { exact: false }).last().waitFor()
    assert.equal(await dialog.getByText('蝕刻の砂架').count(), 0)
    await page.screenshot({ path: `${out}/fusion-codex-320.png` })
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 特殊合成16種の専用アイコン、工房での合成と保存再開、未発見の組み合わせと幻を秘匿')
  }
  {
    const out = '.qa/v097'
    mkdirSync(out, { recursive: true })
    const { page, context } = await open(320, 568)
    await enterHarbor(page)
    await layout(page, 320, 568)
    const sparkle = page.locator('.harbor-map .field-light.glimmer').first()
    assert.notEqual(await sparkle.evaluate(node => getComputedStyle(node).animationName), 'none')
    assert.equal(await sparkle.evaluate(node => getComputedStyle(node).pointerEvents), 'none')
    await page.screenshot({ path: `${out}/harbor-320.png` })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await sparkle.evaluate(node => getComputedStyle(node).animationName), 'none')
    const room = await enterFacility(page, 'ミオの部屋')
    await room.getByRole('button', { name: 'ミオの机', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'BGM鑑賞' }).tap()
    assert.equal(await dialog.locator('[data-cmd^="audition:"]').count(), 15)
    for (const [song, rootNote] of [['波文の小径', 43], ['薄月と迷い路', 38], ['石の天球儀', 40], ['逆潮の門衛', 36], ['闇を量る刻', 33]]) {
      await page.evaluate(() => { window.qaNotes.length = 0 })
      await dialog.getByRole('button', { name: new RegExp(song) }).tap()
      await page.waitForFunction(note => window.qaNotes.some(value => Math.abs(value - 440 * (2 ** ((note - 69) / 12))) < 0.01), rootNote)
    }
    await page.screenshot({ path: `${out}/music-320.png` })
    await dialog.getByRole('button', { name: '鑑賞を終える', exact: true }).tap()
    assert.equal(await dialog.locator('[data-cmd^="audition:"][aria-pressed="true"]').count(), 0)
    await dialog.getByRole('button', { name: '×', exact: true }).tap()
    await leaveFacility(page, 'mio-room')
    const normal = await read(page)
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await dialog.getByRole('button', { name: 'デバッグモード', exact: true }).tap()
    await dialog.getByRole('button', { name: 'デバッグ用セーブを開く', exact: true }).tap()
    await dialog.getByRole('button', { name: '音響', exact: true }).tap()
    await page.evaluate(() => { window.qaNotes.length = 0 })
    await dialog.getByRole('button', { name: '希少遺物', exact: true }).tap()
    await page.waitForFunction(() => window.qaNotes.some(value => Math.abs(value - 1318.51) < .01))
    assert.deepEqual(await read(page), normal)
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 港の環境アニメーション・動き軽減・全15曲のBGM鑑賞と新曲5曲の発音')
  }

  {
    const { page, context } = await open(320, 568)
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => /\/board-[\w-]+\.js$/.test(entry.name)).length), 0)
    const engine = /\/board-[\w-]+\.js$/
    await page.route(engine, route => route.abort())
    await depart(page)
    const recover = page.getByRole('button', { name: 'セーブから再開' })
    await recover.waitFor()
    assert.equal(await page.getByRole('button', { name: '足踏み' }).isDisabled(), true)
    const saved = (await read(page)).current.run
    assert.equal(saved.turn, 0)
    await page.unroute(engine)
    await recover.tap()
    await readyBoard(page)
    assert.deepEqual((await read(page)).current.run, saved)
    assert.ok(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => /\/board-[\w-]+\.js$/.test(entry.name))))
    await page.getByRole('button', { name: '足踏み', exact: true }).tap()
    await turn(page, 1)
    await layout(page, 320, 568)
    await page.screenshot({ path: '.qa/v098-loading-recovered-320.png' })
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 描画エンジンを探索開始まで遅延し、読込失敗から同じセーブを再開')
  }
  {
    const { page, context } = await open(320, 568)
    const profile = newProfile()
    const output = '.qa/v099'
    mkdirSync(output, { recursive: true })
    assert.ok(start(profile, 17))
    const run = profile.run
    run.floor.tiles.fill(1)
    run.floor.rooms = [{ x: 5, y: 5, w: 12, h: 12 }]
    run.floor.chests = []; run.floor.ground = []; run.floor.traps = []
    Object.assign(run.player, { x: 10, y: 10, gear: {} })
    sight(run.floor, run.player)
    const seed = () => replaceSave(page, { revision: 1, current: profile, backup: profile })
    const imageName = name => name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase())
    for (const atlas of finalFoeAtlases) {
      run.floor.enemies = finalEnemies.filter(def => def.atlas === atlas).map((def, i) => ({
        uid: ++run.serial, id: def.id, x: 8 + i, y: 8, hp: def.hp - 1, statuses: {}, awake: true, stolen: 0,
      }))
      await seed()
      await layout(page, 320, 568)
      assert.ok(await page.evaluate(name => performance.getEntriesByType('resource').some(entry => entry.name.includes(name)), imageName(atlas)))
      for (const foe of run.floor.enemies) {
        await tapBoard(page, 4 + foe.x - run.player.x, 5 + foe.y - run.player.y)
        await page.getByText(finalEnemies.find(def => def.id === foe.id).name, { exact: false }).first().waitFor()
      }
      await page.screenshot({ path: `${output}/${imageName(atlas)}.png` })
    }
    run.floor.enemies = []
    const dialog = page.getByRole('dialog')
    for (const atlas of [...finalRelicAtlases, ...finalToolAtlases]) {
      run.player.inventory = [...finalRelics, ...finalSupplies].filter(def => def.atlas === atlas).map(def => item(++run.serial, def.id))
      await seed()
      await page.getByRole('button', { name: '道具', exact: true }).tap()
      const icons = await dialog.locator('.item-list .sprite-icon').evaluateAll(icons => icons.map(icon => [icon.style.backgroundImage, icon.style.backgroundPosition]))
      assert.equal(icons.length, run.player.inventory.length)
      assert.ok(icons.every(([image]) => image.includes(imageName(atlas))))
      assert.equal(new Set(icons.map(([, position]) => position)).size, icons.length)
      await page.screenshot({ path: `${output}/${imageName(atlas)}.png` })
    }
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 追加55体の表示と選択、遺物61種・道具26種の固有コマと表示')
  }
  {
    const { page, context } = await open(320, 568)
    const out = '.qa/v0910'
    mkdirSync(out, { recursive: true })
    const profile = newProfile()
    assert.ok(start(profile, 17))
    const run = profile.run
    run.floor.enemies = []; run.floor.traps = []; run.floor.chests = []; run.floor.ground = []
    run.player.inventory = [item(++run.serial, 'flint', 1)]
    run.player.statuses = { paralysis: 4, seal: 12, darkness: 12, weakness: 12, delirium: 12 }
    const beforePoint = { x: run.player.x, y: run.player.y }
    sight(run.floor, run.player)
    await replaceSave(page, { revision: 1, current: profile, backup: profile })
    await page.getByText('ミオは麻痺中', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: '足踏み' }).isDisabled(), true)
    await layout(page, 320, 568)
    await page.screenshot({ path: `${out}/paralyzed-320.png` })
    await turn(page, 4)
    const normal = await read(page)
    assert.deepEqual({ x: normal.current.run.player.x, y: normal.current.run.player.y }, beforePoint)
    assert.equal(normal.current.run.player.statuses.paralysis, undefined)
    assert.equal(normal.current.run.player.statuses.seal, 8)
    const dialog = page.getByRole('dialog')
    const press = (name, target = dialog) => target.getByRole('button', { name, exact: true }).tap()
    await press('道具', page)
    await dialog.getByRole('button', { name: /星火の穂先/ }).tap()
    await dialog.getByText('封印中のため遺物を発動できません。').waitFor()
    assert.equal(await dialog.getByRole('button', { name: '発動', exact: true }).isDisabled(), true)
    await press('×')
    await press('設定', page)
    await press('デバッグモード')
    await press('通常セーブを複製して開く')
    await press('複製して開く')
    await press('ミオ')
    await press('状態異常をすべて解除')
    await dialog.getByText('反映しました。').waitFor()
    await press('場所')
    await press('強制退出の検証を開始')
    await dialog.getByText('反映しました。').waitFor()
    await press('×')
    await page.getByText('強制退出まで').waitFor()
    await page.screenshot({ path: `${out}/collapse-320.png` })
    for (let i = 5; i < 9; i++) { await press('足踏み', page); await turn(page, i) }
    await press('足踏み', page)
    await page.getByRole('heading', { name: '星灯の港', exact: true }).waitFor()
    assert.equal((await read(page, 'star-tide-labyrinth-debug')).current.home.last.outcome, 'death')
    assert.deepEqual(await read(page), normal)
    assert.deepEqual(errors, [])
    await context.close()
    console.log('320×568 麻痺の自動復帰・封印中の発動制限・デバッグ枠限定の強制退出と通常セーブ分離')
  }
  if (process.env.LABYRINTH_TEST_RELEASE) {
    const entry = readFileSync('dist-release/index.html', 'utf8').match(/src="\.\/(assets\/[^"]+\.js)"/)?.[1]
    assert.ok(entry)
    const code = readFileSync(`dist-release/${entry}`, 'utf8')
    assert.equal(/data-debug-action|debug-badge|debug-copy-confirm|star-tide-labyrinth-debug|\.invincible|trial-unidentified|trial-partial|test-collapse/.exec(code)?.[0],
      undefined, '正式版にデバッグ用コードが含まれる')
    const release = await preview({ configFile: false, build: { outDir: 'dist-release' },
      preview: { host: '127.0.0.1', port: port + 1, strictPort: true } })
    const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })
    try {
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(release.resolvedUrls.local[0])
      await page.getByText('オートセーブ', { exact: true }).waitFor()
      await page.getByRole('button', { name: '設定', exact: true }).tap()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('heading', { name: '設定' }).waitFor()
      assert.equal(await dialog.getByRole('button', { name: 'デバッグモード', exact: true }).count(), 0)
      await dialog.getByRole('button', { name: '×', exact: true }).tap()
      await depart(page)
      await readyBoard(page)
      await turn(page, 0)
    } finally { await context.close(); release.httpServer.close() }
    console.log('正式版ビルドでデバッグ操作・保存先を除外し、通常の出発を確認')
  }
  {
    const context = await browser.newContext({ offline: true, hasTouch: true })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pathToFileURL(process.cwd() + '/play/index.html').href)
    await page.getByText('オートセーブ', { exact: true }).waitFor()
    await depart(page)
    await page.locator('.board-host canvas[data-ready]').waitFor()
    await page.getByRole('button', { name: '足踏み', exact: true }).click()
    await turn(page, 1)
    await page.reload()
    await turn(page, 1)
    await context.close()
    console.log('単一HTMLをネットワークなしで開き、探索と自動保存・再開')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  if (server) await new Promise(resolve => server.httpServer.close(resolve))
}
