export type Deal = {
  /** Что можно с ничьей: предложить, принять чужое предложение или пока нельзя (тогда почему) */
  draw: 'offer' | 'accept' | {wait: string}
  onDraw: () => void
  onResign: () => void
  onClose: () => void
}

/** Окно «Закончить партию»: ничья или сдача. Сдача спрашивает ещё раз, чтобы не нажать случайно. */
export const showDeal = (parent: HTMLElement, o: Deal) => {
  const box = document.createElement('div')
  box.className = 'deal'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-labelledby', 'deal-title')
  const before = document.activeElement as HTMLElement | null
  const close = () => {
    document.removeEventListener('keydown', key)
    box.remove()
    if (before?.isConnected) before.focus({preventScroll: true})
    o.onClose()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || !box.isConnected) return close()
    if (e.key !== 'Tab') return
    // Клавиатура не уходит под окно
    const all = [...box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]!.focus()
  }
  const page = (title: string, text: string, buttons: [label: string, act: (() => void) | null, main?: boolean][]) => {
    box.innerHTML = `<div class="more"><h2 id="deal-title">${title}</h2><p>${text}</p></div>`
    for (const [label, act, main] of buttons) {
      const b = document.createElement('button')
      b.textContent = label
      if (main) b.className = 'primary'
      if (act) b.onclick = act
      else b.disabled = true
      box.firstElementChild!.append(b)
    }
    box.querySelector<HTMLButtonElement>('.primary')!.focus({preventScroll: true})
  }
  const then = (act: () => void) => () => { close(); act() }
  const wait = typeof o.draw === 'object' ? o.draw.wait : ''
  // Кнопки двух окон стоят почти на одном месте: полсекунды не слушаем «Да», чтобы двойное касание не сдало партию
  const sure = () => {
    const at = performance.now()
    page('Сдаться?', 'Победа достанется другу.', [
      ['Играть дальше', close, true],
      ['Да, сдаться', () => { if (performance.now() - at > 500) then(o.onResign)() }]
    ])
  }
  parent.append(box)
  page('Закончить партию', wait, [
    [o.draw === 'accept' ? 'Принять ничью' : 'Предложить ничью', wait ? null : then(o.onDraw)],
    ['Сдаться', sure],
    ['Играть дальше', close, true]
  ])
  box.onclick = e => { if (e.target === box) close() }
  document.addEventListener('keydown', key)
  return {close}
}
