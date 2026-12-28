/** Сколько готово, от 0 до 1, и что игра делает сейчас */
export type Progress = (done: number, step: string) => void

/** Даём браузеру нарисовать экран до тяжёлой работы. В скрытой вкладке кадров нет, поэтому ждём не дольше 0,1 с */
export const painted = () => new Promise<void>(done => {
  setTimeout(done, 100)
  requestAnimationFrame(() => requestAnimationFrame(() => done()))
})

/** Экран загрузки поверх доски. Блик на полосе движется, даже когда телефон занят: его ведёт видеочип */
export const showLoading = (slot: HTMLElement, title: string) => {
  const el = document.createElement('div')
  el.id = 'loading'
  el.innerHTML = `<h2>${title}</h2><div class="bar" role="progressbar" aria-label="${title}" aria-valuemin="0" aria-valuemax="100"><i></i><b></b></div><p></p>`
  slot.replaceChildren(el)
  const [bar, line, text] = [el.querySelector('.bar')!, el.querySelector('i')!, el.querySelector('p')!]
  let shown = 0
  const progress: Progress = (done, step) => {
    shown = Math.max(shown, Math.min(1, done)) // назад полоса не идёт
    line.style.transform = `scaleX(${shown})`
    bar.setAttribute('aria-valuenow', String(Math.round(shown * 100)))
    text.textContent = step
  }
  progress(0.04, 'Вхожу в зал')
  return {
    progress,
    /** Кладёт доску под экран загрузки */
    under: (board: HTMLElement) => slot.prepend(board),
    close: () => {
      el.classList.add('done')
      setTimeout(() => el.remove(), 450)
    }
  }
}
