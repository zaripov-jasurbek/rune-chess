/** Что выбрал игрок: авто решает по замеру */
export type Graphics = 'auto' | 'high' | 'lite'

const CHOICE = 'rune-chess-graphics'
const VERDICT = 'rune-chess-verdict'
const RUNG = 'rune-chess-rung'
const FAILS = 'rune-chess-fails'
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
/** Что показал замер. slow: высокая графика тормозила уже в партии, сами её больше не пробуем */
type Verdict = '' | 'high' | 'lite' | 'slow'
let verdict: Verdict = (['high', 'lite', 'slow'] as const).find(v => v === read(VERDICT)) ?? ''
const judge = (v: Verdict) => {
  verdict = v
  write(VERDICT, v)
}

export const graphics = () => choice
export const setGraphics = (v: Graphics) => {
  choice = v
  write(CHOICE, v)
  // Выбор поменяли: забываем старые выводы и меряем ещё раз
  judge('')
  write(RUNG, '')
  write(FAILS, '')
}

/** Высокая графика не успевает: дальше только лёгкая */
export const markSlow = () => judge('slow')

/** Лёгкий кадр быстрее этого: есть смысл примерить высокую графику */
const TRY_HIGH = 8
/** Высокий кадр быстрее этого вместе с тенями: оставляем. Один кадр при 60 в секунду это 16,7 мс */
const KEEP_HIGH = 14
/** Высокая графика примеряется прямо сейчас, за экраном загрузки */
let fitting = false

/** С чего открывать доску. probe: телефон ещё не проверен, начинаем с лёгкой и меряем */
export const plan = (): 'high' | 'lite' | 'probe' =>
  choice !== 'auto' ? choice : fitting || verdict === 'high' ? 'high' : verdict ? 'lite' : 'probe'

/** Нужен ли ещё замер, пока идёт загрузка */
export const probing = () => choice === 'auto' && (fitting || !verdict)

/** При каком времени кадра замер можно закончить раньше: уже ясно, что телефон успевает */
export const goal = () => (fitting ? KEEP_HIGH : TRY_HIGH)

/** Итог замера кадра за экраном загрузки. true: доску надо открыть заново с другой графикой */
export const settle = (ms: number): boolean => {
  if (fitting) {
    fitting = false
    judge(ms <= KEEP_HIGH ? 'high' : 'lite')
    return verdict !== 'high'
  }
  if (ms > TRY_HIGH) {
    judge('lite')
    return false
  }
  return (fitting = true)
}

/** Ступени лёгкой графики, от простой к красивой. Всё это меняется на ходу, без новых шейдеров */
export type Rung = {
  /** Чёткость */
  sharp: number
  /** Тени обновляются в каждом кадре, а не через один */
  shade?: boolean
  /** Подробные фигуры */
  fine?: boolean
  /** Туман и лучи в зале */
  air?: boolean
}
export const RUNGS: readonly Rung[] = [
  {sharp: 0.8}, {sharp: 0.95}, {sharp: 1.1}, {sharp: 1.25},
  {sharp: 1.25, shade: true},
  {sharp: 1.25, shade: true, fine: true},
  {sharp: 1.25, shade: true, fine: true, air: true},
  {sharp: 1.5, shade: true, fine: true, air: true},
  {sharp: 1.75, shade: true, fine: true, air: true},
  {sharp: 2, shade: true, fine: true, air: true}
]
/** На этой ступени меряем непроверенный телефон */
const FIRST = 1
/** Кадр новой ступени должен укладываться в это время. Для 30 кадров хватило бы 33 мс, остальное запас на бой и нагрев */
const ROOMY = 20
/** Сколько спокойных ходов ждём перед следующей ступенью */
const CALM = 2

/** Лесенка лёгкой графики: поднимается по одной ступени между ходами, спускается, если партия тормозит */
export class Ladder {
  rung: number
  /** Выше в этой партии не пробуем */
  #peak: number
  #calm = 0
  #fails: number[]

  constructor() {
    this.#fails = (read(FAILS) ?? '').split(',').map(Number)
    // Выбранная вручную лёгкая остаётся лёгкой: растёт только чёткость
    this.#peak = choice === 'lite' ? 3 : RUNGS.length - 1
    // Ступень, на которой дважды тормозило, больше не трогаем
    const bad = this.#fails.findIndex(n => n > 1)
    if (bad >= 0) this.#peak = Math.min(this.#peak, Math.max(0, bad - 1))
    this.rung = Math.min(this.#saved() ?? FIRST, this.#peak)
    if (plan() === 'probe') this.rung = Math.min(FIRST, this.#peak)
  }
  #saved() {
    const v = read(RUNG)
    return v && RUNGS[Number(v)] ? Number(v) : null
  }
  #stand(rung: number) {
    this.rung = rung
    write(RUNG, String(rung))
  }
  /** Первая ступень по замеру, если телефон ещё не играл */
  begin(ms: number) {
    this.#stand(Math.min(this.#peak, this.#saved() ?? (ms > 28 ? 0 : ms > 14 ? 1 : 3)))
  }
  moved() {
    this.#calm++
  }
  get ready() {
    return this.#calm >= CALM && this.rung < this.#peak
  }
  /** Примеряет следующую ступень. measure рисует её и отвечает, сколько мс занял кадр; goal: быстрее уже не нужно */
  climb(apply: (r: number) => void, measure: (goal: number) => number) {
    const next = this.rung + 1
    this.#calm = 0
    apply(next)
    const top = next === RUNGS.length - 1
    const ms = measure(top ? TRY_HIGH : ROOMY)
    if (ms > ROOMY) {
      this.#peak = this.rung
      apply(this.rung)
      return
    }
    this.#stand(next)
    // Дошли доверху с большим запасом: в следующей партии снова примерим высокую
    if (top && ms <= TRY_HIGH && verdict === 'lite') judge('')
  }
  /** Партия тормозит: на ступень вниз */
  drop() {
    this.#calm = 0
    if (!this.rung) { // ниже некуда. Неудачу не записываем: телефон мог быть просто занят
      this.#peak = 0
      return
    }
    this.#fails[this.rung] = (this.#fails[this.rung] || 0) + 1
    write(FAILS, Array.from(this.#fails, n => n || 0).join())
    this.#peak = this.rung - 1
    this.#stand(this.#peak)
  }
}

/** Настоящее имя видеочипа, без версий драйвера */
export const chipName = (gl: WebGLRenderingContext | WebGL2RenderingContext): string => {
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  return (/^ANGLE \([^,]+, ([^,(]+)/.exec(name)?.[1] ?? name).trim()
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
