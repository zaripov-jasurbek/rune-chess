import type {Color} from 'chess.js'
import QRCode from 'qrcode'
import {Board} from './board'
import {Game, other, replay} from './game'
import {makeHash, newSecret, parseHash} from './link'
import {Net} from './net'
import {load, recent, save, type Saved} from './store'

const app = document.querySelector<HTMLElement>('#app')!
const relayOnly = new URLSearchParams(location.search).has('relay')
const page = location.origin + location.pathname + (relayOnly ? '?relay' : '')
let current: {net: Net; stop: AbortController} | null = null

const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!

/** Не трогаем DOM без изменений: статус обновляется каждые 4 секунды. */
const setText = (s: string, text: string) => {
  const el = $(s)
  if (el.textContent !== text) el.textContent = text
}

const leave = () => {
  current?.stop.abort()
  void current?.net.close()
  current = null
}

const describe = ({color, moves}: Saved) =>
  `${color === 'w' ? 'Белые' : 'Чёрные'}. ` +
  (new Game(moves).result() ?? (moves.length ? `Ход ${Math.floor(moves.length / 2) + 1}` : 'Ещё не начата'))

function home(note = '') {
  leave()
  history.replaceState(null, '', page)
  const games = recent().slice(0, 3)
  app.innerHTML = `
    <section class="home">
      <h1>Рунные шахматы</h1>
      <p>Создай игру и отправь ссылку другу. Регистрация не нужна.</p>
      ${note ? `<p class="warn" role="alert">${note}</p>` : ''}
      <button class="primary" data-color="w">Создать, играю белыми</button>
      <button data-color="b">Создать, играю чёрными</button>
      ${games.length ? '<h2>Недавние партии</h2>' : ''}
      ${games.map((g, i) => `<button data-game="${i}">${describe(g)}</button>`).join('')}
    </section>`
  app.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(b => {
    b.onclick = () => {
      const secret = newSecret()
      const color = b.dataset.color as Color
      play(secret, color, [], false)
    }
  })
  app.querySelectorAll<HTMLButtonElement>('[data-game]').forEach(b => {
    const g = games[Number(b.dataset.game)]!
    b.onclick = () => play(g.secret, g.color, g.moves, g.guest)
  })
}

/** Открыта ссылка. Свой цвет берём из сохранения, иначе из ссылки. */
function openLink() {
  const invite = parseHash(location.hash)
  if (!invite) return home(location.hash.length > 1 ? 'Ссылка повреждена. Попроси друга отправить её ещё раз.' : '')
  if (!replay(invite.moves)) return home('В ссылке есть ход не по правилам.')
  const saved = load(invite.secret)
  const game = new Game(saved?.moves ?? [])
  const conflict = game.merge(invite.moves) === 'conflict'
  play(invite.secret, saved?.color ?? invite.color, [...game.moves], saved?.guest ?? true, conflict)
}

function play(secret: string, me: Color, moves: string[], guest: boolean, conflict = false) {
  leave()
  const game = new Game(moves)
  const stop = new AbortController()
  const {signal} = stop
  const persist = () => save({secret, color: me, moves: [...game.moves], guest})
  persist()
  // В адресе остаётся ссылка с цветом соперника: её безопасно переслать.
  // У гостя адрес свой, чтобы «Открыть в Safari» из Telegram сохранило место.
  history.replaceState(null, '', page + makeHash({secret, color: guest ? me : other(me), moves: []}))

  const invite = () => page + makeHash({secret, color: other(me), moves: [...game.moves]})

  app.innerHTML = `
    <section class="game">
      <header><button id="back" aria-label="В меню">‹ Меню</button><div id="link" role="status"></div></header>
      <div id="turn" role="status"></div>
      <div id="slot"></div>
      <div id="note" role="alert"></div>
      <div id="invite">
        <canvas id="qr" aria-label="QR-код приглашения"></canvas>
        <p id="hint"></p>
        <div class="row"><button class="primary" id="share">Отправить ссылку</button><button id="copy">Копировать</button></div>
      </div>
    </section>`

  let drawnFor = ''
  const net = new Net({
    secret, color: me, relayOnly,
    moves: () => game.moves,
    onHello: h => {
      if (h.color === me && h.moves.length <= game.moves.length) return
      const r = game.merge(h.moves)
      if (r === 'updated') {
        conflict = false
        persist()
        update()
      } else if (r === 'conflict' || r === 'illegal') conflict = true
      else conflict = false
    },
    onChange: () => status()
  })
  const canMove = () => !game.over && game.turn === me && !net.seatTaken && !conflict
  const board = new Board(game, me, canMove, uci => {
    if (!game.move(uci)) return
    persist()
    net.push()
    update()
  })
  $('#slot').append(board.el)

  function status() {
    if (signal.aborted) return
    const link = net.link
    const el = $('#link')
    el.className = link
    setText('#link', {direct: 'Напрямую', relay: 'Через сервис', offline: 'Друг не на связи'}[link])
    setText('#turn', game.result() ??
      (game.turn === me ? 'Твой ход' : 'Ход соперника') + (game.check ? '. Шах!' : ''))
    setText('#note', net.seatTaken
      ? 'За твой цвет уже играют на другом устройстве. Здесь можно только смотреть. Если это был ты, закрой игру там и подожди полминуты.'
      : conflict
        ? 'Партии на двух телефонах разошлись. Начните новую игру.'
        : '')
    // После мата ссылку показываем тому, кто его поставил: друг мог не увидеть ход.
    const waiting = link === 'offline' && !net.seatTaken && !conflict && (!game.over || game.turn !== me)
    $('#invite').hidden = !waiting
    if (!waiting) return
    setText('#hint', !game.moves.length
      ? 'Друг сканирует QR или открывает ссылку.'
      : game.turn === me
        ? 'Партия сохранена. Можно ходить, друг увидит ход, когда вернётся.'
        : 'Друг не на связи. Можно отправить ему ход ссылкой.')
    setText('#share', game.moves.length ? 'Отправить ход' : 'Отправить ссылку')
    const url = invite()
    if (url !== drawnFor) {
      drawnFor = url
      void QRCode.toCanvas($<HTMLCanvasElement>('#qr'), url, {margin: 3, width: 440, errorCorrectionLevel: 'L'})
        .then(() => { $('#qr').removeAttribute('style'); $('#qr').hidden = false })
        .catch(() => { $('#qr').hidden = true }) // очень длинная партия не влезает в QR
    }
  }
  function update() {
    board.render()
    status()
  }

  $('#back').onclick = () => home()
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(invite())
      $('#copy').textContent = 'Скопировано'
    } catch {
      prompt('Скопируй ссылку:', invite())
    }
    setTimeout(() => { if (!signal.aborted) $('#copy').textContent = 'Копировать' }, 1500)
  }
  $('#share').onclick = async () => {
    if (!navigator.share) return $('#copy').click()
    try {
      await navigator.share({title: 'Рунные шахматы', url: invite()})
    } catch (e) {
      // AbortError: меню просто закрыли. Иначе даём запасной способ.
      if ((e as Error).name !== 'AbortError') $('#copy').click()
    }
  }

  // iPhone замораживает страницу в фоне, поэтому после возврата соединяемся заново.
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > 5000) void net.restart()
  }, {signal})
  window.addEventListener('pageshow', e => { if (e.persisted) void net.restart() }, {signal})
  window.addEventListener('online', () => void net.restart(), {signal})
  window.addEventListener('pagehide', () => net.goodbye(), {signal})

  current = {net, stop}
  update()
}

window.addEventListener('hashchange', openLink)
openLink()
