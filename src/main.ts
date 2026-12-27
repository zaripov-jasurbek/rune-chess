import type {Color} from 'chess.js'
import QRCode from 'qrcode'
import {Board, type BoardOptions, type BoardView} from './board'
import {type EndScreen, showEnd} from './end'
import {Game, other, replay} from './game'
import {makeHash, newSecret, nextSecret, parseHash} from './link'
import {Net} from './net'
import {sound} from './sound'
import {load, recent, save, type Saved} from './store'

const app = document.querySelector<HTMLElement>('#app')!
const query = new URLSearchParams(location.search)
const relayOnly = query.has('relay')
const flat = query.has('flat')
const page = location.origin + location.pathname + (relayOnly ? '?relay' : flat ? '?flat' : '')

/** 3D загружаем отдельно, чтобы меню открывалось сразу. */
const makeBoard = async (o: BoardOptions): Promise<BoardView> => {
  if (!flat)
    try {
      const {Board3D} = await import('./scene/board3d')
      return await Board3D.open(o)
    } catch (e) {
      console.warn('3D недоступно, показываю плоскую доску', e)
    }
  return new Board(o)
}
let current: {net: Net; stop: AbortController; board: BoardView | null} | null = null

const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!

/** Не трогаем DOM без изменений: статус обновляется каждые 4 секунды. */
const setText = (s: string, text: string) => {
  const el = $(s)
  if (el.textContent !== text) el.textContent = text
}

const leave = () => {
  current?.stop.abort()
  void current?.net.close()
  current?.board?.dispose()
  current = null
  sound.leave()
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

function play(secret: string, me: Color, moves: string[], guest: boolean, conflict = false, rematch = false) {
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
      <div id="top">
        <header><button id="back" aria-label="В меню">‹ Меню</button><div id="state"><div id="link" role="status"></div><button id="sound" aria-label="Звук"></button></div></header>
        <div id="turn" role="status"></div>
      </div>
      <div id="slot"><p id="loading">Открываю храм…</p></div>
      <div id="bottom">
        <div id="note" role="alert"></div>
        <button class="primary" id="rematch" hidden>Реванш</button>
        <div id="invite">
          <canvas id="qr" aria-label="QR-код приглашения"></canvas>
          <div class="side">
            <p id="hint"></p>
            <button class="primary" id="share">Отправить ссылку</button>
            <button id="copy">Копировать</button>
          </div>
        </div>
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
    onChange: () => status(),
    onAgain: () => {
      called = true
      if (ended && !screen) openEnd()
      screen?.invited()
      status()
    }
  })

  // ---------- конец партии ----------
  const already = game.over // открыли уже законченную партию
  let ended = false
  let called = false // друг зовёт на реванш
  let screen: EndScreen | null = null
  const again = async () => {
    net.again = true // друг увидит приглашение
    const next = await nextSecret(secret)
    if (signal.aborted) return
    const saved = load(next)
    play(next, saved?.color ?? other(me), saved?.moves ?? [], saved?.guest ?? guest, false, true)
  }
  const openEnd = () => {
    const end = game.ending()
    if (signal.aborted || screen || !end) return
    screen = showEnd($('.game'), {
      how: !end.winner ? 'draw' : end.winner === me ? 'won' : 'lost', reason: end.reason, me,
      onAgain: again, onHome: () => home(),
      onLook: () => { screen = null; status() }
    })
    if (called) screen.invited()
    status()
  }
  /** Даём рассмотреть последний удар, потом показываем итог */
  const onEnd = () => {
    if (ended || conflict || net.seatTaken) return
    ended = true
    setTimeout(openEnd, already ? 0 : 1100)
  }
  signal.addEventListener('abort', () => screen?.close())
  const canMove = () => !game.over && game.turn === me && !net.seatTaken && !conflict
  const onMove = (uci: string) => {
    if (!game.move(uci)) return
    persist()
    net.push()
    update()
  }
  const session: NonNullable<typeof current> = {net, stop, board: null}
  void makeBoard({game, me, canMove, onMove, onEnd}).then(board => {
    if (signal.aborted) return board.dispose()
    session.board = board
    $('#slot').replaceChildren(board.el)
    $('.game').classList.toggle('full', !!board.setInsets)
    if (board.setInsets) sound.enter()
    if (import.meta.env.DEV) Object.assign(window, {board, game})
    // Доска занимает весь экран и держится между панелями интерфейса.
    const panels = new ResizeObserver(() => board.setInsets?.($('#top').offsetHeight, $('#bottom').offsetHeight))
    panels.observe($('#top'))
    panels.observe($('#bottom'))
    signal.addEventListener('abort', () => panels.disconnect())
    update()
  })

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
    const waiting = link === 'offline' && !net.seatTaken && !conflict && !called && (!game.over || game.turn !== me)
    screen?.hint(called ? 'Друг зовёт на реванш и уже ждёт'
      : waiting && !already ? 'Друг не на связи. Закрой этот экран, чтобы отправить ему последний ход' : '')
    $('#rematch').hidden = !ended || !!screen || !game.over
    setText('#rematch', called ? 'Принять реванш' : 'Реванш')
    $('#invite').hidden = !waiting
    if (!waiting) return
    setText('#hint', !game.moves.length
      ? rematch
        ? `Реванш: теперь ты играешь ${me === 'w' ? 'белыми' : 'чёрными'}. Ждём друга, ему пришло приглашение. Если он уже вышел, отправь ссылку.`
        : 'Друг сканирует QR или открывает ссылку.'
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
    session.board?.render()
    status()
  }

  $('#back').onclick = () => home()
  $('#rematch').onclick = () => { $<HTMLButtonElement>('#rematch').disabled = true; void again() }
  const speaker = () => {
    const b = $('#sound')
    b.setAttribute('aria-pressed', String(sound.on))
    b.title = sound.on ? 'Выключить звук' : 'Включить звук'
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="body" d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5z"/>${
      sound.on ? '<path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.6 6.8a7.4 7.4 0 0 1 0 10.4"/>' : '<path d="m15.6 9.6 4.8 4.8m0-4.8-4.8 4.8"/>'}</svg>`
  }
  speaker()
  $('#sound').onclick = () => { sound.toggle(); speaker() }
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

  current = session
  update()
}

sound.listen()
window.addEventListener('hashchange', openLink)
openLink()
