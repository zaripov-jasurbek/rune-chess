import type {Color} from 'chess.js'

const NAMES = {q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь'} as const

/** Снимки 3D-фигур на прозрачном фоне (tools/poster.html). Каждый загружается, только когда его показывают. */
const SHOTS = import.meta.glob<string>('./menu/fig-*.webp', {eager: true, query: '?url', import: 'default'})
export const figure = (type: 'q' | 'r' | 'b' | 'n' | 'k', color: Color) =>
  `<img class="figure" src="${SHOTS[`./menu/fig-${type}-${color}.webp`]}" alt="" width="252" height="360">`

/** Выбор фигуры при превращении пешки. Касание мимо отменяет ход. */
export const askPromotion = (parent: HTMLElement, color: Color, done: (piece: string) => void) => {
  const box = document.createElement('div')
  box.className = 'promo'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Кем станет пешка')
  box.innerHTML = '<h2>Кем станет пешка</h2><div class="picks"></div>'
  const close = () => {
    document.removeEventListener('keydown', key)
    box.remove()
  }
  const key = (e: KeyboardEvent) => {
    // Экран мог исчезнуть вместе с партией, тогда слушать больше нечего
    if (e.key === 'Escape' || !box.isConnected) close()
  }
  document.addEventListener('keydown', key)
  for (const t of ['q', 'r', 'b', 'n'] as const) {
    const b = document.createElement('button')
    b.className = `slab ${color}`
    b.innerHTML = `<i class="stone"></i><i class="frame"></i>${figure(t, color)}<span>${NAMES[t]}</span>`
    b.onclick = e => {
      e.stopPropagation()
      close()
      done(t)
    }
    box.lastElementChild!.append(b)
  }
  box.onclick = close
  parent.append(box)
  box.querySelector('button')!.focus({preventScroll: true})
}
