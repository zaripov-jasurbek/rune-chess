import type {Color, PieceSymbol} from 'chess.js'
import index from './sound.json'

type Name = keyof typeof index.sounds
export type Bank = {sounds: AudioBuffer; hall: AudioBuffer; shift: number; hallShift: number}

/** Записи камня, металла и огня. Как они собраны и откуда: tools/sounds/README.md */
export const loadBank = async (): Promise<Bank> => {
  // Разбирать файлы можно и до первого касания, для этого живой звук не нужен
  const reader = new OfflineAudioContext(1, 1, 44100)
  const [sounds, hall] = await Promise.all(['bank', 'hall'].map(async name => {
    const r = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.aac?v=3`)
    if (!r.ok) throw new Error(`Звук ${name}: ${r.status}`)
    return reader.decodeAudioData(await r.arrayBuffer())
  })) as [AudioBuffer, AudioBuffer]
  return {sounds, hall, shift: shiftOf(sounds), hallShift: shiftOf(hall)}
}
/** Браузеры по-разному добавляют тишину в начало AAC. Ищем щелчок-метку и узнаём, на сколько всё сдвинуто */
const shiftOf = (b: AudioBuffer) => {
  const d = b.getChannelData(0)
  let at = 0
  for (let i = 0; i < b.sampleRate * (index.mark + 0.18); i++) if (Math.abs(d[i]!) > Math.abs(d[at]!)) at = i
  return at / b.sampleRate - index.mark
}

type Take = {pan?: number; loud?: number; echo?: number; rate?: number; from?: number; time?: number; rise?: number; fall?: number}

/** Играет записи в нужный миг. Не знает, живой это звук или запись для проверки. */
export class Voices {
  #dry: GainNode
  #wet: GainNode
  #last = new Map<Name, number>()
  #duck: GainNode

  constructor(readonly ctx: BaseAudioContext, out: AudioNode, private bank: Bank, boost = 1) {
    // Предохранитель: несколько ударов разом не перегрузят динамик
    const press = ctx.createDynamicsCompressor()
    press.threshold.value = -7
    press.knee.value = 6
    press.ratio.value = 8
    press.attack.value = 0.003
    press.release.value = 0.2
    press.connect(out)
    // boost поднимает тихое, а громкие удары держит предохранитель
    this.#dry = ctx.createGain()
    this.#dry.gain.value = boost
    this.#dry.connect(press)
    this.#duck = ctx.createGain()
    this.#duck.connect(this.#dry)
    this.#wet = ctx.createGain()
    this.#wet.gain.value = boost
    const hall = ctx.createConvolver()
    hall.buffer = this.#echo(2.6)
    this.#wet.connect(hall).connect(press)
  }

  /** Эхо каменного зала: редкие отражения от стен, потом хвост, в котором верх гаснет раньше низа */
  #echo(time: number) {
    const {sampleRate} = this.ctx
    const b = this.ctx.createBuffer(2, Math.round(time * sampleRate), sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let low = 0
      let mid = 0
      for (let i = Math.round(0.018 * sampleRate); i < d.length; i++) {
        const t = i / sampleRate
        const n = Math.random() * 2 - 1
        low += (n - low) * 0.045
        mid += (n - mid) * 0.3
        d[i] = Math.min(1, t / 0.07) * (low * 2.6 * Math.exp(-t * 2.3) + (mid - low) * 0.75 * Math.exp(-t * 4.2) + (n - mid) * 0.2 * Math.exp(-t * 9))
      }
      for (const [k, t] of [0.019, 0.031, 0.043, 0.058, 0.077, 0.101].entries()) d[Math.round((t + c * 0.0037) * sampleRate)]! += (k % 2 ? -0.9 : 0.9) * 0.82 ** k
    }
    return b
  }

  #play(name: Name, {pan = 0, loud = 0, echo = 0.3, rate = 1, from = 0, time, rise = 0, fall = 0.03}: Take = {}) {
    const takes = index.sounds[name]
    // Подряд один и тот же вариант не берём, скорость чуть гуляет: двух одинаковых ударов не бывает
    let n = Math.floor(Math.random() * takes.length)
    if (n === this.#last.get(name)) n = (n + 1) % takes.length
    this.#last.set(name, n)
    const [start, length] = takes[n] as [number, number]
    const t = this.ctx.currentTime
    const s = this.ctx.createBufferSource()
    s.buffer = this.bank.sounds
    s.playbackRate.value = rate * (0.96 + Math.random() * 0.08)
    const span = Math.min(time ?? 99, (length - from) / s.playbackRate.value)
    const g = this.ctx.createGain()
    const v = 10 ** (loud / 20)
    g.gain.setValueAtTime(rise ? 0 : v, t)
    if (rise) g.gain.linearRampToValueAtTime(v, t + rise)
    g.gain.setValueAtTime(v, t + Math.max(rise, span - fall))
    g.gain.linearRampToValueAtTime(0, t + span)
    const p = this.ctx.createStereoPanner()
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan))
    s.connect(g).connect(p)
    p.connect(this.#dry)
    const send = this.ctx.createGain()
    send.gain.value = echo
    p.connect(send).connect(this.#wet)
    s.start(t, this.bank.shift + start + from)
    s.stop(t + span + 0.01)
  }

  // ---------- ходы ----------

  step(type: PieceSymbol, pan = 0) {
    this.#play(type === 'p' ? 'stepLight' : 'stepHeavy', {pan})
  }
  land(type: PieceSymbol, pan = 0) {
    this.#play(type === 'p' ? 'landLight' : type === 'n' ? 'landHoof' : type === 'k' || type === 'r' ? 'landHeavy' : 'landMid', {pan})
  }
  /** Башню тащат по плитам */
  grind(time: number, pan = 0) {
    this.#play('grind', {pan, time: time + 0.1, rise: 0.12, fall: 0.18, from: Math.random() * 0.5, echo: 0.22})
  }
  /** Слон и ферзь парят */
  fly(time: number, pan = 0) {
    this.#play('fly', {pan, time: time + 0.15, rise: 0.15, fall: 0.35})
  }
  /** Конь отталкивается копытами и летит, приземление отдельно */
  leap(pan = 0) {
    this.#play('leap', {pan})
  }

  // ---------- бой ----------

  /** Клинок рассекает воздух, у слона с посоха срывается огонь */
  swing(type: PieceSymbol, pan = 0) {
    this.#play(type === 'b' ? 'cast' : type === 'p' ? 'swingLight' : 'swingHeavy', {pan})
  }
  /** Колдовство набирает силу и обрывается ударом */
  charge(time: number, by: Color, pan = 0) {
    const all = index.sounds.charge[0]![1]!
    this.#play('charge', {pan, from: Math.max(0, all - time), rise: 0.15, rate: by === 'w' ? 1.03 : 0.94, echo: 0.45})
  }
  /** Удар и раскол статуи: слои складываются по тому, кто бьёт и кого */
  hit(by: PieceSymbol, victim: PieceSymbol, pan = 0) {
    // Гул на миг проваливается: на тишине удар кажется огромным
    const t = this.ctx.currentTime
    this.#duck.gain.cancelScheduledValues(t)
    this.#duck.gain.setTargetAtTime(0.12, t, 0.012)
    this.#duck.gain.setTargetAtTime(1, t + 1.1, 0.7)
    this.#play(victim === 'p' ? 'crushLight' : 'crushHeavy', {pan, echo: 0.5})
    if (by === 'p') this.#play('metalLight', {pan, echo: 0.4})
    if (by === 'k' || by === 'n') this.#play('metalHeavy', {pan, echo: 0.4})
    if (by === 'b' || by === 'q') this.#play('burst', {pan, echo: 0.5})
    if (by === 'r') this.#play('landHeavy', {pan, rate: 0.78, loud: 4, echo: 0.5})
  }

  /** Клинок короля ломается и звенит о плиту */
  snap(pan = 0) {
    this.#play('metalLight', {pan, echo: 0.5})
  }
  /** Каменный король рухнул */
  topple(pan = 0) {
    this.#play('landHeavy', {pan, rate: 0.8, loud: 4, echo: 0.6})
    this.#play('metalHeavy', {pan, loud: -5, echo: 0.5})
  }

  // ---------- знаки ----------

  lift(pan = 0) {
    this.#play('lift', {pan, echo: 0.4})
  }
  promote(pan = 0) {
    this.#play('promote', {pan, echo: 0.45})
  }
  check() {
    this.#play('check', {echo: 0.45})
  }
  end(how: 'won' | 'lost' | 'draw') {
    this.#play(how, {echo: 0.5})
  }

  /** Гул подземелья и живой огонь по кругу. Возвращает громкость, ею зал плавно включают и гасят */
  hall(): GainNode {
    const s = this.ctx.createBufferSource()
    const g = this.ctx.createGain()
    const [start, length] = index.hall as [number, number]
    s.buffer = this.bank.hall
    s.loop = true
    s.loopStart = this.bank.hallShift + start
    s.loopEnd = s.loopStart + length
    s.connect(g).connect(this.#duck)
    s.start(0, s.loopStart + Math.random() * length)
    return g
  }
}

const KEY = 'rune-chess-sound'
/** Динамик телефона слабый и почти не играет низ: тихие ходы и гул поднимаем на 9 дБ */
const PHONE = 2.8
const phone = () => matchMedia('(pointer: coarse)').matches

/** Звук игры. До первого касания браузер его не разрешает, поэтому всё создаётся по касанию. */
class Sound {
  #ctx: AudioContext | null = null
  #voices: Voices | null = null
  #master: GainNode | null = null
  #hall: GainNode | null = null
  #bank: Bank | null = null
  #loading = false
  #inside = false
  #sleep = 0
  on = true

  constructor() {
    try {
      this.on = localStorage.getItem(KEY) !== 'off'
    } catch {
      // Приватный режим: звук включён, выбор не запомнится
    }
  }

  /** Следит за касаниями и за тем, видна ли страница */
  listen() {
    for (const e of ['pointerup', 'click', 'keydown']) document.addEventListener(e, () => this.#wake(), {capture: true, passive: true})
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.#ctx?.suspend().catch(() => {})
      else if (this.on && this.#inside) void this.#ctx?.resume().catch(() => {})
    })
  }
  #wake() {
    if (!this.on || document.hidden) return
    if (!this.#ctx) {
      try {
        // iPhone: иначе режим «без звука» глушит всю игру. Выключить звук можно кнопкой в партии
        const session = (navigator as {audioSession?: {type: string}}).audioSession
        if (session) session.type = 'playback'
        this.#ctx = new AudioContext()
        this.#master = this.#ctx.createGain()
        this.#master.gain.value = phone() ? 0.75 : 0.9 // запас, чтобы усиленные удары не хрипели
        this.#master.connect(this.#ctx.destination)
        this.#ready()
      } catch (e) {
        console.warn('Звук недоступен', e)
        this.on = false
      }
    }
    if (this.#ctx && this.#ctx.state !== 'running') void this.#ctx.resume().catch(() => {})
  }

  /** Записи качаем, когда доска уже на экране, и только если звук нужен */
  #load() {
    if (this.#loading || !this.on || !this.#inside) return
    this.#loading = true
    loadBank().then(b => {
      this.#bank = b
      this.#ready()
    }).catch(e => {
      this.#loading = false // попробуем ещё раз со следующей партией
      console.warn('Звуки не загрузились', e)
    })
  }
  /** Есть и записи, и разрешение на звук */
  #ready() {
    if (this.#voices || !this.#ctx || !this.#master || !this.#bank) return
    this.#voices = new Voices(this.#ctx, this.#master, this.#bank, phone() ? PHONE : 1)
    this.#ambience()
  }

  /** Гул слышен только за доской */
  enter() {
    this.#inside = true
    clearTimeout(this.#sleep)
    if (this.on && !document.hidden) void this.#ctx?.resume().catch(() => {})
    this.#load()
    this.#ambience()
  }
  leave() {
    this.#inside = false
    this.#ambience()
    // В меню тихо, и звук засыпает, чтобы не тратить батарею. Не сразу: пока грузится зал, касаний нет,
    // а разбудить звук без касания телефон может не дать
    clearTimeout(this.#sleep)
    this.#sleep = window.setTimeout(() => { if (!this.#inside) void this.#ctx?.suspend().catch(() => {}) }, 30_000)
  }
  #ambience() {
    if (!this.#voices || !this.#ctx) return
    if (!this.#hall) {
      if (!this.#inside) return
      this.#hall = this.#voices.hall()
      this.#hall.gain.value = 0
    }
    const t = this.#ctx.currentTime
    this.#hall.gain.cancelScheduledValues(t)
    this.#hall.gain.setTargetAtTime(this.#inside ? 1 : 0, t, this.#inside ? 1.2 : 0.25)
  }

  toggle() {
    this.on = !this.on
    try {
      localStorage.setItem(KEY, this.on ? 'on' : 'off')
    } catch {
      // Приватный режим
    }
    if (this.on) {
      this.#wake()
      this.#load()
    } else void this.#ctx?.suspend().catch(() => {})
    return this.on
  }

  /** Сыграть, если звук включён и уже разрешён. Опоздавшие звуки не копим */
  play(f: (v: Voices) => void) {
    if (this.on && this.#voices && this.#ctx?.state === 'running') f(this.#voices)
  }
}
export const sound = new Sound()
