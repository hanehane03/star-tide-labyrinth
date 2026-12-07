// 星潮航路 game.js の航海BGM。拠点用に元の4小節とテンポを維持する。
const harbor = [[110, 164.81, 261.63, 329.63], [98, 146.83, 220, 293.66],
  [87.31, 130.81, 207.65, 261.63], [82.41, 123.47, 196, 293.66]]
const dungeon = [[82.41, 123.47, 196, 293.66, 369.99], [73.42, 110, 174.61, 261.63, 329.63],
  [65.41, 98, 164.81, 246.94, 293.66], [73.42, 110, 185, 220, 329.63],
  [82.41, 130.81, 164.81, 246.94, 392], [69.30, 103.83, 138.59, 207.65, 311.13],
  [73.42, 110, 164.81, 220, 293.66], [61.74, 92.5, 146.83, 196, 277.18]]
type Cue = 'move' | 'attack' | 'hit' | 'dodge' | 'critical' | 'item' | 'level' | 'floor' | 'return' | 'death' | 'clear'
const cues: Record<Cue, number[]> = {
  move: [294], attack: [384, 256], hit: [171, 119], dodge: [494, 370], critical: [622, 830, 1109],
  item: [659, 880], level: [523, 659, 784, 1047],
  floor: [523, 392, 330], return: [392, 523, 659], death: [330, 247, 165], clear: [392, 523, 659, 784, 1047],
}

export class Soundtrack {
  private context?: AudioContext
  private music?: GainNode
  private effects?: GainNode
  private bar = 0
  private timer?: ReturnType<typeof setInterval>
  private inDungeon = false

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
      }
      if (!document.hidden) void this.context.resume().catch(() => {})
    } catch { /* Sound availability is independent of turns. */ }
  }

  sync(inDungeon: boolean, settings: { sound: boolean; music: number; effects: number }) {
    if (!this.context || !this.music || !this.effects) return
    const transition = this.inDungeon !== inDungeon
    this.inDungeon = inDungeon
    const time = this.context.currentTime
    const volume = settings.sound ? settings.music / 100 : 0
    this.effects.gain.setTargetAtTime(settings.sound ? settings.effects / 100 : 0, time, 0.06)
    if (transition || !volume) {
      clearInterval(this.timer)
      this.timer = undefined
      this.bar = 0
    }
    this.music.gain.cancelScheduledValues(time)
    if (transition) this.music.gain.setTargetAtTime(0, time, 0.12)
    this.music.gain.setTargetAtTime(volume, time + (transition ? 0.4 : 0), 0.18)
    if (volume && this.timer === undefined) {
      this.phrase(transition ? 0.5 : 0)
      this.timer = setInterval(() => this.phrase(), 3100)
    }
  }

  play(cue: Cue, delay = 0) {
    if (!this.context || !this.effects || document.hidden) return
    const combat = cue === 'attack' || cue === 'hit' || cue === 'dodge' || cue === 'critical'
    const type = cue === 'attack' || cue === 'hit' ? 'triangle' : 'sine'
    const volume = cue === 'move' ? 0.018 : combat ? 0.048 : 0.062
    cues[cue].forEach((frequency, index) => this.note(this.effects!, frequency, delay + index * (combat ? 0.025 : 0.065),
      combat ? 0.10 : 0.19, volume, type, combat ? 0.009 : 0.022))
  }

  private phrase(delay = 0) {
    if (!this.context || !this.music || document.hidden) return
    const score = this.inDungeon ? dungeon : harbor
    const notes = score[this.bar++ % score.length]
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
    osc.start(time)
    osc.stop(time + length + 0.03)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
  }
}
