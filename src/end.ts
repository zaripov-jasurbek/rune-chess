import type {Color} from 'chess.js'
import {figure} from './promo'

export type Ending = {
  how: 'won' | 'lost' | 'draw'
  /** Почему закончилось: «Мат на 24-м ходу» */
  reason: string
  me: Color
  onAgain: () => void
  onHome: () => void
  /** Экран закрыли, чтобы рассмотреть доску */
  onLook: () => void
}
const TITLE = {won: 'Победа', lost: 'Поражение', draw: 'Ничья'}

// Придуманные руны: стойка и косые черты, как на постаментах фигур
const RUNES = ['M0-5V5M0-5L4-1', 'M0-5V5M0-2L4-5M0 2L4-1', 'M-2-5V5M3-5V5M-2 0L3-2', 'M0-5V5M0-5L4-2L0 1', 'M-3-5L3 5M3-5L-3 5', 'M0-5V5M-4-2L0-5L4-2', 'M0-5V5M0 0L4 4M0 0L4-4']
const ring = `<svg class="ring" viewBox="-60 -60 120 120" aria-hidden="true"><circle r="58"/><circle r="43"/>${
  Array.from({length: 18}, (_, i) => `<path d="${RUNES[(i * 5) % RUNES.length]}" transform="rotate(${i * 20}) translate(0 -50.5)"/>`).join('')}</svg>`

/** Крупный итог партии поверх доски */
export const showEnd = (parent: HTMLElement, o: Ending) => {
  const el = document.createElement('div')
  el.className = `end ${o.how}`
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-labelledby', 'end-title')
  el.setAttribute('aria-describedby', 'end-reason')
  el.innerHTML = `
    <div class="card">
      <div class="crest">${ring}${figure('k', o.me)}</div>
      <h2 id="end-title">${TITLE[o.how]}</h2>
      <p id="end-reason">${o.reason}</p>
      <p class="hint" role="status"></p>
      <button class="slab ${o.me} again"><i class="stone"></i><i class="frame"></i><span>Реванш</span></button>
      <div class="more"><button class="look">К доске</button><button class="exit">В меню</button></div>
    </div>`
  const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!
  const close = () => {
    document.removeEventListener('keydown', key)
    el.remove()
  }
  const look = () => {
    close()
    o.onLook()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') look()
    if (e.key !== 'Tab') return
    // Клавиатура не уходит под экран
    const all = [...el.querySelectorAll('button')]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]!.focus()
  }
  document.addEventListener('keydown', key)
  $('.again').onclick = () => {
    $<HTMLButtonElement>('.again').disabled = true
    o.onAgain()
  }
  $('.look').onclick = look
  $('.exit').onclick = o.onHome
  parent.append(el)
  $('.again').focus({preventScroll: true})
  return {
    close,
    hint(text: string) {
      if ($('.hint').textContent !== text) $('.hint').textContent = text
    },
    /** Друг уже нажал «Реванш» */
    invited() {
      el.classList.add('invited')
      $('.again span').textContent = 'Принять реванш'
    }
  }
}
export type EndScreen = ReturnType<typeof showEnd>
