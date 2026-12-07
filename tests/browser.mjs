import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const browsers = [
  process.env.LABYRINTH_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean)
const executablePath = browsers.find(path => existsSync(path))
if (!executablePath) throw new Error('LABYRINTH_BROWSER に Chromium 系ブラウザのパスを指定してください。')
mkdirSync('.qa', { recursive: true })
const publicUrl = process.env.LABYRINTH_TEST_URL
const server = publicUrl ? undefined : await preview({ configFile: false, base: '/labyrinth/', preview: { host: '127.0.0.1', port: 4178, strictPort: true } })
const testUrl = publicUrl ?? server.resolvedUrls.local[0]
let browser
const errors = []

function read(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('star-tide-labyrinth', 1)
    request.onsuccess = () => {
      const db = request.result
      const get = db.transaction('slots').objectStore('slots').get(1)
      get.onsuccess = () => { db.close(); resolve(get.result) }
      get.onerror = () => { db.close(); reject(get.error) }
    }
    request.onerror = () => reject(request.error)
  }))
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
async function layout(page, width, height) {
  const geometry = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    canvas: document.querySelector('.board-host canvas')?.getBoundingClientRect().width,
    buttons: [...document.querySelectorAll('.command-bar button')].map(button => button.getBoundingClientRect().height),
  }))
  assert.equal(geometry.width, width, JSON.stringify(geometry))
  assert.ok(geometry.height <= height + 2, JSON.stringify(geometry))
  if (geometry.buttons.length) {
    assert.ok(geometry.canvas > 230, JSON.stringify(geometry))
    assert.ok(geometry.buttons.every(value => value >= 44))
  }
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
  await page.getByRole('button', { name: '星門をくぐる' }).waitFor()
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
    await page.screenshot({ path: '.qa/hub-390.png' })
    await page.getByRole('button', { name: '設定', exact: true }).tap()
    await page.waitForFunction(() => window.qaNotes.includes(110) && window.qaNotes.some(value => Math.abs(value - 329.63) < 0.01))
    await page.getByRole('button', { name: '×' }).tap()
    await page.getByRole('button', { name: '星門をくぐる' }).tap()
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
    await page.getByRole('button', { name: '×' }).tap()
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
    const result = await read(page)
    assert.equal(result.current.home.last.outcome, 'return')
    assert.equal(result.current.home.carry.some(item => item.id === 'home'), false)
    assert.equal(result.current.home.gear.attack, relic.uid)
    await page.getByRole('button', { name: '倉庫', exact: true }).tap()
    await page.getByRole('button', { name: /＋.*預ける/ }).tap()
    await page.getByText('保管 1 / 200').waitFor()
    await page.getByRole('button', { name: '取り出す', exact: true }).tap()
    await page.getByRole('button', { name: /＋.*取り出す/ }).tap()
    await page.getByText('保管 0 / 200').waitFor()
    assert.deepEqual(await otherSaves(page), oldSaves)
    await context.close()
    console.log('390×844 タップ移動・取得・装備・地図・再開・帰還・倉庫・BGM切替・同一オリジンの旧作セーブ分離')
  }
  {
    const { page, context } = await open(320, 640)
    await layout(page, 320, 640)
    await page.getByRole('button', { name: '星門をくぐる' }).tap()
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
    await page.getByRole('button', { name: '攻撃', exact: true }).waitFor()
    await turn(page, 1)
    await tapBoard(page, 5, 5)
    await turn(page, 2)
    await page.getByRole('button', { name: '攻撃', exact: true }).tap()
    await turn(page, 3)
    slot = await read(page)
    assert.ok((slot.current.run.floor.enemies[0]?.hp ?? 0) < 9)
    await page.screenshot({ path: '.qa/dungeon-320.png' })
    await context.close()
    console.log('320×640 敵発見で自動移動停止・敵タップは無消費・攻撃でターン進行')
  }
  {
    const context = await browser.newContext({ offline: true })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pathToFileURL(process.cwd() + '/play/index.html').href)
    await page.getByText('オートセーブ', { exact: true }).waitFor()
    await page.getByRole('button', { name: '星門をくぐる' }).click()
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
