import tall from './menu/hall-tall.webp'
import wide from './menu/hall-wide.webp'
import kingB from './menu/king-b.webp'
import kingW from './menu/king-w.webp'
import type {Color} from 'chess.js'
import type {Graphics} from './scene/level'

/** Партия в списке: чей цвет и что в ней сейчас */
export type Recent = {color: Color; status: string}

/** Мраморная плита в кованой раме, на ней стоит король своего цвета */
const plate = (c: Color, label: string) => `
  <button class="slab ${c}" data-color="${c}">
    <i class="stone"></i><i class="frame"></i><img src="${c === 'w' ? kingW : kingB}" alt="" width="384" height="480"><span>Играть <b>${label}</b></span>
  </button>`
const flames = [1, 2, 3].map(i => `<i class="flame f${i}"></i>`).join('')

export const graphicsText = (g: Graphics) => `Графика: ${{auto: 'авто', high: 'высокая', lite: 'лёгкая'}[g]}`

/** Главный экран: кадр настоящего зала (снят в tools/poster.html), поверх него живой свет и кнопки. */
export const homeHtml = (games: readonly Recent[], note: string, look: Graphics | null = null) => `
  <section class="home">
    <div class="view" aria-hidden="true" style="--tall:url(${tall});--wide:url(${wide})">
      <div class="shot">
        <picture><source media="(min-aspect-ratio: 1/1)" srcset="${wide}"><img src="${tall}" alt=""></picture>
        <i class="portal"></i><i class="halo"></i>${flames}<i class="veins"></i>
      </div>
      <canvas></canvas>
    </div>
    <header class="brand"><h1>Рунные шахматы</h1><p>Партия на двоих по ссылке, без регистрации</p></header>
    <div class="menu">
      ${note ? `<p class="warn" role="alert">${note}</p>` : ''}
      <div class="sides" role="group" aria-label="Новая партия">
        ${plate('w', 'белыми')}${plate('b', 'чёрными')}
      </div>
      ${games.length ? '<h2>Недавние партии</h2><div class="recent">' : ''}
      ${games.map((g, i) => `<button data-game="${i}"><i class="frame"></i><i class="medal ${g.color}"></i><span>${g.status}</span><small>${g.color === 'w' ? 'за белых' : 'за чёрных'}</small></button>`).join('')}
      ${games.length ? '</div>' : ''}
      ${look ? `<button id="graphics">${graphicsText(look)}</button>` : ''}
    </div>
  </section>`

/** Проявляет картинку, когда она загрузилась, и запускает искры. Всё останавливается само, когда меню убрали. */
export const lightHome = (root: HTMLElement) => {
  const img = root.querySelector<HTMLImageElement>('.view img')!
  const view = root.querySelector<HTMLElement>('.view')!
  const show = () => view.classList.add('ready')
  if (img.complete) show()
  else img.onload = show
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) sparks(root.querySelector('canvas')!)
}

const sparks = (c: HTMLCanvasElement) => {
  const g = c.getContext('2d')
  if (!g) return
  // Одна мягкая точка на цвет, дальше только копируем её
  const dot = ([r, green, b]: readonly [number, number, number]) => {
    const s = document.createElement('canvas')
    s.width = s.height = 32
    const p = s.getContext('2d')!
    const f = p.createRadialGradient(16, 16, 0, 16, 16, 16)
    f.addColorStop(0, `rgba(255,255,255,1)`)
    f.addColorStop(0.25, `rgba(${r},${green},${b},.8)`)
    f.addColorStop(1, `rgba(${r},${green},${b},0)`)
    p.fillStyle = f
    p.fillRect(0, 0, 32, 32)
    return s
  }
  const looks = [dot([255, 160, 60]), dot([255, 190, 100]), dot([80, 170, 255])]
  const born = () => ({x: Math.random(), y: 1.05, v: 0.03 + Math.random() * 0.06, r: 1.5 + Math.random() * 3.5, p: Math.random() * 6.3, look: looks[Math.floor(Math.random() * 3)]!})
  const all = Array.from({length: 38}, () => ({...born(), y: Math.random()}))
  let last = 0
  const frame = (now: number) => {
    if (!c.isConnected) return
    requestAnimationFrame(frame)
    if (now - last < 30) return // 30 кадров хватает, телефон не греется
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const k = Math.min(devicePixelRatio, 1.5)
    const [w, h] = [Math.round(c.clientWidth * k), Math.round(c.clientHeight * k)]
    if (c.width !== w || c.height !== h) Object.assign(c, {width: w, height: h})
    g.clearRect(0, 0, w, h)
    g.globalCompositeOperation = 'lighter'
    for (const s of all) {
      s.y -= s.v * dt
      if (s.y < -0.05) Object.assign(s, born())
      g.globalAlpha = Math.max(0, Math.min(1, s.y * 2.2, (1.05 - s.y) * 5)) * (0.55 + 0.45 * Math.sin(now / 400 + s.p * 5))
      const r = s.r * k * 2.2
      g.drawImage(s.look, (s.x + Math.sin(now / 2600 + s.p) * 0.03) * w - r, s.y * h - r, r * 2, r * 2)
    }
  }
  requestAnimationFrame(frame)
}
