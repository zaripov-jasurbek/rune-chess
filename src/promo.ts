import type {Color} from 'chess.js'
import {pieceSvg} from './pieces'

const NAMES = {q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь'} as const

/** Выбор фигуры при превращении пешки. Касание мимо отменяет ход. */
export const askPromotion = (parent: HTMLElement, color: Color, done: (piece: string) => void) => {
  const box = document.createElement('div')
  box.className = 'promo'
  for (const t of ['q', 'r', 'b', 'n'] as const) {
    const b = document.createElement('button')
    b.className = `piece ${color}`
    b.setAttribute('aria-label', NAMES[t])
    b.innerHTML = pieceSvg(t)
    b.onclick = e => {
      e.stopPropagation()
      box.remove()
      done(t)
    }
    box.append(b)
  }
  box.onclick = () => box.remove()
  parent.append(box)
}
