import type {Color, PieceSymbol, Square} from 'chess.js'
import type {Game} from './game'
import type {Progress} from './loading'
import {pieceSvg} from './pieces'
import {askPromotion} from './promo'

const NAMES: Record<PieceSymbol, string> = {
  p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король'
}

export type BoardOptions = {
  game: Game
  me: Color
  canMove: () => boolean
  onMove: (uci: string) => void
  /** Показать пролёт камеры через зал */
  intro?: boolean
  /** Рассказывать, как идёт подготовка. Тогда доска ждёт за экраном загрузки, пока не будет готова (ready) */
  progress?: Progress
  /** Показать счётчик кадров */
  meter?: boolean
  /** Высокая графика не успевает: доску надо открыть заново, уже лёгкую */
  onSlow?: () => void
  /** Партия окончена и последний ход доигран. Может прийти не один раз */
  onEnd?: () => void
}

/** Общий вид доски: 3D-храм или плоский запасной вариант. */
export interface BoardView {
  readonly el: HTMLElement
  render(): void
  /** Всё нарисовано хотя бы раз, можно показывать. true: сначала открыть доску заново, графика выбрана другая */
  ready?(): Promise<boolean>
  setInsets?(top: number, bottom: number): void
  dispose(): void
}

/** Плоская доска: если 3D не запустилось или в адресе есть ?flat. */
export class Board implements BoardView {
  readonly el = document.createElement('div')
  #cells = new Map<Square, HTMLButtonElement>()
  #drawn = new Map<Square, string>()
  #selected: Square | null = null

  constructor(private o: BoardOptions) {
    const {me} = o
    this.el.className = 'board'
    for (let i = 0; i < 64; i++) {
      const x = i % 8
      const y = i >> 3
      const file = me === 'w' ? x : 7 - x
      const rank = me === 'w' ? 7 - y : y
      const sq = (String.fromCharCode(97 + file) + (rank + 1)) as Square
      const b = document.createElement('button')
      b.className = (file + rank) % 2 ? 'cell light' : 'cell dark'
      b.dataset.square = sq
      if (y === 7) b.dataset.file = sq[0]
      if (x === 0) b.dataset.rank = sq[1]
      b.onclick = () => this.#tap(sq)
      this.#cells.set(sq, b)
      this.el.append(b)
    }
    this.render()
  }

  #tap(sq: Square) {
    if (!this.o.canMove()) return
    if (this.#selected) {
      const options = this.o.game.targets(this.#selected).filter(m => m.to === sq)
      if (options.length) {
        const uci = this.#selected + sq
        this.#selected = null
        if (options.some(m => m.promotion)) this.#promote(uci)
        else this.o.onMove(uci)
        return
      }
    }
    const p = this.o.game.piece(sq)
    this.#selected = p?.color === this.o.me && sq !== this.#selected ? sq : null
    this.render()
  }

  #promote(uci: string) {
    this.render()
    askPromotion(this.el, this.o.me, t => { if (this.o.canMove()) this.o.onMove(uci + t) })
  }

  render() {
    if (!this.o.canMove()) this.#selected = null
    const targets = new Set(this.#selected ? this.o.game.targets(this.#selected).map(m => m.to) : [])
    const last = this.o.game.moves.at(-1)
    for (const [sq, b] of this.#cells) {
      const p = this.o.game.piece(sq)
      const key = p ? p.color + p.type : ''
      if (this.#drawn.get(sq) !== key) {
        this.#drawn.set(sq, key)
        b.innerHTML = p ? `<span class="piece ${p.color}">${pieceSvg(p.type)}</span>` : ''
        b.setAttribute('aria-label', p ? `${sq}, ${p.color === 'w' ? 'белые' : 'чёрные'}, ${NAMES[p.type]}` : sq)
      }
      b.classList.toggle('selected', sq === this.#selected)
      b.classList.toggle('target', targets.has(sq))
      b.classList.toggle('capture', targets.has(sq) && !!p)
      b.classList.toggle('last', !!last && (last.slice(0, 2) === sq || last.slice(2, 4) === sq))
      b.classList.toggle('check', this.o.game.check && p?.type === 'k' && p.color === this.o.game.turn)
    }
    if (this.o.game.over) this.o.onEnd?.()
  }

  dispose() {}
}
