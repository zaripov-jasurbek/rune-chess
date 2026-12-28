/** Что выбрал игрок: авто решает по видеочипу и по скорости */
export type Graphics = 'auto' | 'high' | 'lite'

const CHOICE = 'rune-chess-graphics'
const SLOW = 'rune-chess-slow'
const SHARP = 'rune-chess-sharp'
const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Приватный режим: выбор живёт, пока открыта страница
  }
}

let choice: Graphics = (['high', 'lite'] as const).find(v => v === read(CHOICE)) ?? 'auto'
let slow = read(SLOW) === '1'

export const graphics = () => choice
export const setGraphics = (v: Graphics) => {
  choice = v
  write(CHOICE, v)
  // Выбрали «авто» заново: забываем старый вывод и меряем ещё раз
  slow = false
  write(SLOW, '')
  setSharp(SHARPEST)
}

/** Чёткость лёгкой графики. Если телефон не успевал, следующая партия начнётся с меньшей, но на шаг выше прошлой: вдруг он был просто занят */
const SHARPEST = 1.25
export const STEP = 0.15
let sharp = Math.min(SHARPEST, Math.max(0.8, Number(read(SHARP)) || SHARPEST))
export const nextSharp = () => {
  setSharp(Math.min(SHARPEST, sharp + STEP))
  return sharp
}
export const setSharp = (v: number) => {
  sharp = v
  write(SHARP, String(v))
}
/** Высокая графика на этом телефоне не успевает: дальше сразу лёгкая */
export const markSlow = () => {
  slow = true
  write(SLOW, '1')
}

/** Чипы недорогих телефонов: Mali-G72 в Galaxy A51, Mali-G68 в A53. Старшие (G76, G710 и другие) сюда не входят */
export const weakChip = (name: string) =>
  /Mali-(4\d\d|T\d+|G31|G51|G52|G57|G68|G71|G72)\b|Adreno[^\d]*(3\d\d|4\d\d|50\d|51\d|61\d)\b|PowerVR/i.test(name)

export const wantLite = (chip: string) => choice === 'lite' || (choice === 'auto' && (slow || weakChip(chip)))

let chip: string | null = null
/** Настоящее имя видеочипа, без версий драйвера. Узнаём до создания доски: от него зависит, как её создавать */
export const chipName = (): string => {
  if (chip !== null) return chip
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return (chip = '')
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  chip = (/^ANGLE \([^,]+, ([^,(]+)/.exec(name)?.[1] ?? name).trim()
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return chip
}

/**
 * Успевает ли телефон. Копит кадры движения и раз в две секунды отвечает: true, если почти все были медленными.
 * Одиночная долгая запинка (готовится графика) не в счёт, а телефон, где долгие все кадры, должен считаться медленным.
 */
export class Pace {
  #slow = 0
  #all = 0
  #sum = 0
  /** gap: сколько длился кадр, мс. null: ещё рано судить */
  add(gap: number): boolean | null {
    if (gap > 1500) return null // вкладка была скрыта
    this.#all++
    this.#sum += gap
    // 33 мс это режим энергосбережения iPhone, картинка ни при чём
    if (gap > 40) this.#slow++
    if (this.#sum < 2000 || this.#all < 6) return null
    const bad = this.#slow / this.#all > 0.66
    this.#slow = this.#all = this.#sum = 0
    return bad
  }
}
