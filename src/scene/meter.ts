import type * as THREE from 'three'

/** Проверка: название и что временно выключить. Возвращает, как вернуть обратно */
type Trial = readonly [name: string, off: () => () => void]

/** Кадры, которые пропускаем после переключения: видеокарта готовит новое */
const SKIP = 20
/** Сколько длится один замер, мс */
const SPAN = 2500

/** Счётчик кадров. Считает только движение: в покое игра сама рисует реже. Касание запускает проверку по частям. */
export class Meter {
  readonly el = document.createElement('button')
  /** Идёт проверка: рисуем без остановки */
  testing = false
  /** Перерисовывать ли тени в каждом кадре проверки, как во время хода */
  shadows = true
  #gpu: string
  #n = 0
  #sum = 0
  #worst = 0
  #shown = 0
  #skip = 0
  #index = 0
  #undo: (() => void) | null = null
  #report: string[] = []

  constructor(renderer: THREE.WebGLRenderer, private trials: readonly Trial[]) {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    this.#gpu = (/^ANGLE \([^,]+, ([^,(]+)/.exec(name)?.[1] ?? name).trim() // без версий драйвера
    this.el.className = 'meter'
    this.el.textContent = this.#gpu + '\nсделай ход или нажми для проверки'
    this.el.onclick = () => {
      if (this.testing) return
      this.testing = true
      this.#report = []
      this.#start(0)
    }
  }

  frame(gap: number, busy: boolean, ratio: number) {
    if (gap > 1000) return // вкладка была скрыта
    if (this.testing) return this.#trial(gap, ratio)
    if (!busy || this.#report.length) return
    this.#n++
    this.#sum += gap
    this.#worst = Math.max(this.#worst, gap)
    this.#shown += gap
    if (this.#shown < 500) return
    this.#shown = 0
    this.el.textContent = `${this.#gpu}\n${Math.round((1000 * this.#n) / this.#sum)} к/с, худший ${Math.round(this.#worst)} мс, чёткость ${ratio.toFixed(2)}`
    if (this.#sum > 5000) this.#n = this.#sum = this.#worst = 0
  }

  #start(i: number) {
    this.#index = i
    this.#skip = SKIP
    this.#n = this.#sum = 0
    this.el.textContent = `Проверка ${i + 1} из ${this.trials.length}…`
    this.#undo = this.trials[i]![1]()
  }

  #trial(gap: number, ratio: number) {
    if (this.#skip-- > 0) return
    this.#n++
    this.#sum += gap
    if (this.#sum < SPAN) return
    this.#undo?.()
    const ms = this.#sum / this.#n
    this.#report.push(`${this.trials[this.#index]![0]}: ${Math.round(1000 / ms)} к/с, ${ms.toFixed(1)} мс`)
    if (this.#index + 1 < this.trials.length) return this.#start(this.#index + 1)
    this.#n = this.#sum = this.#worst = 0
    this.testing = false
    this.el.textContent = [`${this.#gpu}, чёткость ${ratio.toFixed(2)}`, ...this.#report].join('\n')
  }
}
