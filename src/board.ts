import type {Color, PieceSymbol, Square} from 'chess.js'
import type {Game} from './game'
import {pieceSvg} from './pieces'

const NAMES: Record<PieceSymbol, string> = {
  p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король'
}

/** Простая доска первого этапа. Позже её заменит 3D-сцена с тем же интерфейсом. */
export class Board {
  readonly el = document.createElement('div')
  #cells = new Map<Square, HTMLButtonElement>()
  #drawn = new Map<Square, string>()
  #selected: Square | null = null

  constructor(
    private game: Game,
    private me: Color,
    private canMove: () => boolean,
    private onMove: (uci: string) => void
  ) {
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
    if (!this.canMove()) return
    if (this.#selected) {
      const options = this.game.targets(this.#selected).filter(m => m.to === sq)
      if (options.length) {
        const uci = this.#selected + sq
        this.#selected = null
        if (options.some(m => m.promotion)) this.#promote(uci)
        else this.onMove(uci)
        return
      }
    }
    const p = this.game.piece(sq)
    this.#selected = p?.color === this.me && sq !== this.#selected ? sq : null
    this.render()
  }

  #promote(uci: string) {
    this.render()
    const box = document.createElement('div')
    box.className = 'promo'
    for (const t of ['q', 'r', 'b', 'n'] as const) {
      const b = document.createElement('button')
      b.className = `piece ${this.me}`
      b.setAttribute('aria-label', NAMES[t])
      b.innerHTML = pieceSvg(t)
      b.onclick = e => {
        e.stopPropagation()
        box.remove()
        if (this.canMove()) this.onMove(uci + t)
      }
      box.append(b)
    }
    box.onclick = () => box.remove()
    this.el.append(box)
  }

  render() {
    if (!this.canMove()) this.#selected = null
    const targets = new Set(this.#selected ? this.game.targets(this.#selected).map(m => m.to) : [])
    const last = this.game.moves.at(-1)
    for (const [sq, b] of this.#cells) {
      const p = this.game.piece(sq)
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
      b.classList.toggle('check', this.game.check && p?.type === 'k' && p.color === this.game.turn)
    }
  }
}
