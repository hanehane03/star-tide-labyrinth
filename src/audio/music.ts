import type { DungeonMusic, TrapDef } from '../content/content.ts'
import type { TrapEvent } from '../core/model.ts'
import { frequency, newTracks, type NewTrack } from './arrangements.ts'

// 星潮航路の航海BGMをタイトルに残し、港には別の小さなアルペジオを置く。
const title = [[110, 164.81, 261.63, 329.63], [98, 146.83, 220, 293.66],
  [87.31, 130.81, 207.65, 261.63], [82.41, 123.47, 196, 293.66]]
const harbor = [[146.83, 220, 293.66, 440, 587.33], [123.47, 185, 293.66, 440, 659.25],
  [98, 146.83, 246.94, 392, 587.33], [110, 164.81, 277.18, 440, 523.25],
  [146.83, 220, 293.66, 440, 659.25], [123.47, 185, 293.66, 392, 587.33],
  [98, 146.83, 246.94, 369.99, 493.88], [110, 164.81, 293.66, 369.99, 440]]
const dungeon = [[82.41, 123.47, 196, 293.66, 369.99], [73.42, 110, 174.61, 261.63, 329.63],
  [65.41, 98, 164.81, 246.94, 293.66], [73.42, 110, 185, 220, 329.63],
  [82.41, 130.81, 164.81, 246.94, 392], [69.30, 103.83, 138.59, 207.65, 311.13],
  [73.42, 110, 164.81, 220, 293.66], [61.74, 92.5, 146.83, 196, 277.18]]
const boss = [[73.42, 110, 146.83, 261.63, 311.13], [69.3, 103.83, 138.59, 233.08, 277.18],
  [65.41, 98, 130.81, 196, 261.63], [61.74, 92.5, 146.83, 220, 293.66],
  [73.42, 110, 164.81, 220, 329.63], [69.3, 103.83, 155.56, 207.65, 311.13],
  [55, 82.41, 130.81, 196, 261.63], [61.74, 92.5, 146.83, 233.08, 277.18]]
const drowned = [[98, 146.83, 196, 293.66, 440], [87.31, 130.81, 174.61, 220, 349.23],
  [82.41, 123.47, 164.81, 246.94, 392], [73.42, 110, 146.83, 220, 329.63],
  [98, 146.83, 196, 246.94, 493.88], [87.31, 130.81, 174.61, 261.63, 440],
  [82.41, 123.47, 164.81, 293.66, 392], [73.42, 110, 174.61, 220, 349.23]]
const spire = [[87.31, 130.81, 261.63, 329.63], [98, 146.83, 293.66, 369.99],
  [110, 164.81, 329.63, 392], [82.41, 123.47, 246.94, 440],
  [87.31, 130.81, 261.63, 392], [98, 146.83, 293.66, 493.88],
  [110, 164.81, 261.63, 523.25], [98, 146.83, 293.66, 440]]
const abyss = [[55, 82.41, 138.59, 185], [61.74, 92.5, 146.83, 196],
  [51.91, 77.78, 123.47, 174.61], [58.27, 87.31, 138.59, 207.65],
  [55, 82.41, 130.81, 196], [61.74, 92.5, 155.56, 220],
  [51.91, 77.78, 146.83, 185], [46.25, 69.3, 123.47, 164.81]]
const endless = [[98, 146.83, 293.66, 493.88], [110, 164.81, 329.63, 440],
  [123.47, 185, 369.99, 587.33], [110, 164.81, 329.63, 523.25],
  [98, 146.83, 293.66, 440], [82.41, 123.47, 261.63, 392],
  [87.31, 130.81, 293.66, 349.23], [98, 146.83, 246.94, 440]]
const silent = [[65.41, 98, 130.81, 220], [58.27, 87.31, 146.83, 196],
  [55, 82.41, 123.47, 185], [51.91, 77.78, 116.54, 174.61],
  [55, 82.41, 123.47, 196], [58.27, 87.31, 138.59, 207.65]]
const lunar = [[82.41, 123.47, 220, 311.13, 415.3], [87.31, 130.81, 261.63, 349.23, 440],
  [73.42, 110, 196, 293.66, 392], [69.3, 103.83, 207.65, 277.18, 369.99],
  [82.41, 123.47, 196, 329.63, 440], [73.42, 110, 220, 293.66, 392]]
export type MusicScene = 'title' | 'harbor' | 'dungeon' | 'boss' | 'lunar-boss' | DungeonMusic | NewTrack
export const tracks: Record<MusicScene, { name: string; scene: string }> = {
  title: { name: '星潮航路', scene: 'タイトル' },
  harbor: { name: '星灯の港', scene: '拠点' },
  dungeon: { name: '迷宮のしじま', scene: 'ダンジョン' },
  boss: { name: '星環の目覚め', scene: 'ボス戦' },
  drowned: { name: '沈んだ星の水脈', scene: '深星の聖域' },
  spire: { name: '天球の螺旋', scene: '原初の星塔' },
  abyss: { name: '深淵の残響', scene: '虚空の深淵' },
  endless: { name: '遠ざかる足音', scene: '無限回廊' },
  silent: { name: '静星の祈り', scene: '静星の禁域' },
  'lunar-boss': { name: '月鏡の神託', scene: '月映の神託者' },
  ...newTracks,
}
const scores = { title, harbor, dungeon, boss, drowned, spire, abyss, endless, silent, 'lunar-boss': lunar }
const arrangement = (scene: MusicScene) => Object.hasOwn(newTracks, scene) ? newTracks[scene as NewTrack] : undefined
type TrapCue = `trap-${TrapDef['effect'] | 'missed' | 'blocked'}`
type Cue = 'move' | 'attack' | 'hit' | 'dodge' | 'critical' | 'item' | 'level' | 'floor' | 'return' | 'death' | 'clear' | 'appraise' | 'cleanse' | 'resonance' | 'boss-warning' | 'low-hp' | 'rare' | 'relic' | 'status-gain' | TrapCue
const cues: Record<Cue, number[]> = {
  move: [294], attack: [384, 256], hit: [171, 119], dodge: [494, 370], critical: [622, 830, 1109],
  item: [659, 880], level: [523, 659, 784, 1047],
  rare: [554.37, 739.99, 987.77, 1318.51], relic: [440, 587.33, 783.99], 'status-gain': [311.13, 233.08],
  appraise: [988, 1319], cleanse: [784, 1047, 1568],
  resonance: [698.46, 1046.5, 1396.91, 1760],
  'boss-warning': [196, 293.66, 440],
  'low-hp': [329.63, 277.18],
  'trap-damage': [146.83, 98], 'trap-sleep': [523.25, 415.3, 311.13],
  'trap-poison': [277.18, 220, 196], 'trap-warp': [392, 659.25, 880], 'trap-drain': [440, 293.66, 185],
  'trap-rust': [164.81, 138.59], 'trap-confuse': [349.23, 466.16, 293.66],
  'trap-summon': [220, 293.66, 220], 'trap-scatter': [523.25, 392, 587.33],
  'trap-missed': [240], 'trap-blocked': [659.25, 987.77],
  'trap-slow': [293.66, 246.94], 'trap-bounce': [392, 523.25, 277.18],
  'trap-quicken': [440, 587.33, 783.99], 'trap-starlace': [349.23, 220, 164.81],
  'trap-erode': [233.08, 185], 'trap-coin-spill': [830.61, 659.25, 987.77],
  'trap-cloud': [220, 261.63, 174.61], 'trap-scald': [277.18, 146.83],
  'trap-exchange': [523.25, 659.25, 392], 'trap-wellspring': [261.63, 392, 493.88], 'trap-pit': [392, 246.94, 130.81],
  floor: [523, 392, 330], return: [392, 523, 659], death: [330, 247, 165], clear: [392, 523, 659, 784, 1047],
}

export class Soundtrack {
  private context?: AudioContext
  private music?: GainNode
  private effects?: GainNode
  private ambience?: GainNode
  private atmosphere?: BiquadFilterNode
  private bar = 0
  private timer?: ReturnType<typeof setInterval>
  private scene: MusicScene = 'title'
  private musicNotes = new Set<OscillatorNode>()

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend().catch(() => {})
      else if (this.context) void this.context.resume().catch(() => {})
    })
  }

  unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.effects = this.context.createGain()
        this.effects.connect(this.context.destination)
        this.music = this.context.createGain()
        this.music.connect(this.context.destination)
        this.music.gain.value = 0
        this.startAmbience(this.context)
      }
      if (!document.hidden) void this.context.resume().catch(() => {})
    } catch { /* Sound availability is independent of turns. */ }
  }

  sync(scene: MusicScene, settings: { sound: boolean; music: number; effects: number; ambience?: number }, listen = false) {
    if (!this.context || !this.music || !this.effects) return
    const transition = this.scene !== scene
    this.scene = scene
    const time = this.context.currentTime
    const volume = settings.sound ? settings.music / 100 : 0
    this.effects.gain.setTargetAtTime(settings.sound ? settings.effects / 100 : 0, time, 0.06)
    const ambient = settings.sound && !listen && scene !== 'title' ? (settings.ambience ?? 30) / 100 : 0
    this.ambience?.gain.setTargetAtTime(ambient * (scene === 'harbor' ? 0.085 : 0.055), time, 0.35)
    this.atmosphere?.frequency.setTargetAtTime(scene === 'harbor' ? 520 : 210, time, 0.3)
    if (transition || !volume) {
      clearInterval(this.timer)
      this.timer = undefined
      this.bar = 0
      const end = time + (transition ? 0.12 : 0.04)
      for (const osc of this.musicNotes) osc.stop(end)
      this.musicNotes.clear()
    }
    this.music.gain.cancelScheduledValues(time)
    if (transition) this.music.gain.setTargetAtTime(0, time, 0.12)
    this.music.gain.setTargetAtTime(volume, time + (transition ? 0.4 : 0), 0.18)
    if (volume && this.timer === undefined) {
      this.phrase(transition ? 0.5 : 0)
      const interval = arrangement(scene)?.seconds ??
        (scene === 'drowned' || scene === 'abyss' || scene === 'silent' ? 4.2 : scene === 'harbor' ? 3.6 : scene === 'boss' ? 2.45 : 3.1)
      this.timer = setInterval(() => this.phrase(), interval * 1000)
    }
  }

  play(cue: Cue, delay = 0) {
    if (!this.context || !this.effects || document.hidden) return
    const combat = cue === 'attack' || cue === 'hit' || cue === 'dodge' || cue === 'critical'
    const type = cue === 'attack' || cue === 'hit' ? 'triangle' : 'sine'
    const volume = cue === 'move' || cue === 'low-hp' ? 0.018 : combat ? 0.048 : 0.062
    cues[cue].forEach((frequency, index) => this.note(this.effects!, frequency, delay + index * (combat ? 0.025 : 0.065),
      combat ? 0.10 : 0.19, volume, type, combat ? 0.009 : 0.022))
  }

  playTrap(effect: TrapDef['effect'], outcome: TrapEvent['outcome'], delay = 0) {
    this.play(`trap-${outcome === 'activated' ? effect : outcome}`, delay)
  }

  private startAmbience(context: AudioContext) {
    const buffer = context.createBuffer(1, 3 * context.sampleRate, context.sampleRate)
    const samples = buffer.getChannelData(0)
    let rng = 0x6d2b79f5
    for (let i = 0; i < samples.length; i++) {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
      const wave = 0.72 + 0.22 * Math.sin(i / samples.length * Math.PI * 2)
      samples[i] = wave * ((rng / 0x100000000) * 2 - 1)
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    this.atmosphere = context.createBiquadFilter()
    this.atmosphere.type = 'lowpass'
    this.ambience = context.createGain()
    this.ambience.gain.value = 0
    source.connect(this.atmosphere).connect(this.ambience).connect(context.destination)
    source.start()
  }

  private phrase(delay = 0) {
    if (!this.context || !this.music || document.hidden) return
    const composed = arrangement(this.scene)
    if (composed) {
      const [bass, ...melody] = composed.bars[this.bar++ % composed.bars.length]
      const beatLength = composed.strikes.length > 1 ? .66 : composed.seconds * .91
      for (const beat of composed.strikes) this.note(this.music, frequency(bass), delay + beat, beatLength, .026, composed.bass, .08)
      melody.forEach((note, index) => this.note(this.music!, frequency(note), delay + composed.pulses[index],
        1.12, index === 0 ? .025 : .027, 'sine', .085))
      return
    }
    const score = scores[this.scene as keyof typeof scores]
    const notes = score[this.bar++ % score.length]
    if (this.scene === 'lunar-boss') {
      this.note(this.music, notes[0], delay, 2.9, 0.034, 'triangle', 0.11)
      notes.slice(1).forEach((note, index) => this.note(this.music!, note, delay + index * 0.5 + 0.18, 1.65, 0.024, 'sine', 0.085))
      return
    }
    if (this.scene === 'drowned' || this.scene === 'abyss' || this.scene === 'silent') {
      this.note(this.music, notes[0], delay, 4.0, 0.021, 'sine', 0.48)
      notes.slice(1).forEach((note, i) => this.note(this.music!, note, delay + i * 0.62 + 0.3, 1.9, 0.023, 'sine', 0.16))
      return
    }
    if (this.scene === 'boss') {
      for (const beat of [0, 0.82, 1.63]) this.note(this.music, notes[0], delay + beat, 0.70, 0.028, 'triangle', 0.045)
      notes.slice(1).forEach((note, i) => this.note(this.music!, note, delay + 0.22 + i * 0.36, 1.68, 0.026, 'sine', 0.045))
      return
    }
    if (this.scene === 'harbor') {
      const timings = [0, 0.26, 0.60, 1.04, 1.62]
      notes.forEach((frequency, index) => this.note(this.music!, frequency, delay + timings[index],
        index === 0 ? 3.2 : 1.8, index === 0 ? 0.025 : 0.029, index === 0 ? 'triangle' : 'sine', index === 0 ? 0.3 : 0.075))
      return
    }
    notes.forEach((frequency, index) => this.note(this.music!, frequency, delay + index * 0.38,
      2.55, index === 0 ? 0.022 : 0.032, index === 0 ? 'triangle' : 'sine', 0.43))
  }

  private note(bus: GainNode, frequency: number, delay: number, length: number, volume: number,
    type: OscillatorType, attack: number) {
    const context = this.context!
    const time = context.currentTime + delay
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = type
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length)
    osc.connect(gain).connect(bus)
    if (bus === this.music) this.musicNotes.add(osc)
    osc.start(time)
    osc.stop(time + length + 0.03)
    osc.onended = () => { this.musicNotes.delete(osc); osc.disconnect(); gain.disconnect() }
  }
}
