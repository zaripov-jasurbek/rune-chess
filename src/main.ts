import type {Color} from 'chess.js'
import QRCode from 'qrcode'
import {Board, type BoardOptions, type BoardView} from './board'
import {showDeal} from './deal'
import {type EndScreen, showEnd} from './end'
import {type End, Game, offerStands, other, replay} from './game'
import {movesHtml, plateHtml, takenHtml} from './hud'
import {graphicsText, homeHtml, lightHome, type Recent} from './home'
import {painted, showLoading} from './loading'
import {makeHash, newSecret, nextSecret, parseHash} from './link'
import {Net, type Talk} from './net'
import {sound} from './sound'
import {graphics, probing, setGraphics} from './scene/level'
import {load, recent, save, type Saved, type Table} from './store'

const app = document.querySelector<HTMLElement>('#app')!
const query = new URLSearchParams(location.search)
const relayOnly = query.has('relay')
const flat = query.has('flat')
const page = location.origin + location.pathname + (relayOnly ? '?relay' : flat ? '?flat' : '')

/** Адрес у себя помнит и счётчик кадров, в приглашение он не попадает */
const meter = query.has('fps')
const here = page + (meter ? (page.includes('?') ? '&fps' : '?fps') : '')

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

const describe = ({color, moves, end}: Saved): Recent => ({
  color, status: new Game(moves, end).result() ?? (moves.length ? `Ход ${Math.floor(moves.length / 2) + 1}` : 'Ещё не начата')
})

function home(note = '') {
  leave()
  history.replaceState(null, '', here)
  // Нетронутую партию показываем одну, последнюю: остальные это случайные нажатия, они вытесняли бы настоящие
  const games = recent().filter((g, i, all) => g.moves.length || i === all.findIndex(x => !x.moves.length)).slice(0, 3)
  app.innerHTML = homeHtml(games.map(describe), note, flat ? null : graphics())
  lightHome(app)
  // Пока игрок смотрит на меню, тихо готовим зал: партия откроется быстрее
  if (!flat) setTimeout(() => void import('./scene/board3d').catch(() => {}), 1200)
  const look = app.querySelector<HTMLButtonElement>('#graphics')
  if (look) look.onclick = () => {
    setGraphics(({auto: 'high', high: 'lite', lite: 'auto'} as const)[graphics()])
    look.textContent = graphicsText(graphics())
  }
  app.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(b => {
    b.onclick = () => {
      const secret = newSecret()
      const color = b.dataset.color as Color
      play(secret, color, {moves: []}, false)
    }
  })
  app.querySelectorAll<HTMLButtonElement>('[data-game]').forEach(b => {
    const g = games[Number(b.dataset.game)]!
    b.onclick = () => play(g.secret, g.color, g, g.guest)
  })
}

/** Открыта ссылка. Свой цвет берём из сохранения, иначе из ссылки. */
function openLink() {
  const invite = parseHash(location.hash)
  if (!invite) return home(location.hash.length > 1 ? 'Ссылка повреждена. Попроси друга отправить её ещё раз.' : '')
  if (!replay(invite.moves)) return home('В ссылке есть ход не по правилам.')
  const saved = load(invite.secret)
  const game = new Game(saved?.moves ?? [], saved?.end)
  const conflict = game.merge(invite.moves, invite.end) === 'conflict'
  const me = saved?.color ?? invite.color
  // Свою же ссылку игрок тоже может открыть, тогда предложение в ней не от друга
  const theirs = Math.max(saved?.theirs ?? -1, me === invite.color && !conflict ? invite.offer ?? -1 : -1)
  play(invite.secret, me, {...saved, moves: [...game.moves], end: game.end, theirs}, saved?.guest ?? true, conflict)
}

function play(secret: string, me: Color, table: Table, guest: boolean, conflict = false, rematch = false) {
  leave()
  const game = new Game(table.moves, table.end)
  let {offer, theirs, declined} = table
  const stop = new AbortController()
  const {signal} = stop
  const persist = () => save({secret, color: me, moves: [...game.moves], end: game.end, offer, theirs, declined, guest})
  persist()
  // В адресе остаётся ссылка с цветом соперника: её безопасно переслать.
  // У гостя адрес свой, чтобы «Открыть в Safari» из Telegram сохранило место.
  history.replaceState(null, '', here + makeHash({secret, color: guest ? me : other(me), moves: []}))

  /** Моё предложение ничьей ждёт ответа */
  const offered = () => !game.over && offerStands(offer, me, game.moves.length)
  /** Друг предложил ничью, и я ещё не ответил */
  const asked = () => !game.over && theirs !== undefined && theirs > (declined ?? -1) && offerStands(theirs, other(me), game.moves.length)

  const invite = () => page + makeHash({secret, color: other(me), moves: [...game.moves], end: game.end, offer: offered() ? offer : undefined})

  app.innerHTML = `
    <section class="game${flat ? '' : ' full'}">
      <div id="top">
        <header><button id="back" aria-label="В меню">Меню</button><div id="state"><div id="link" role="status"></div><button id="deal" aria-label="Ничья или сдача" title="Ничья или сдача" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V3.5"/><path class="body" d="M6 4.5c4-2.6 7 2.4 12.5 0v8.6c-5.5 2.4-8.5-2.6-12.5 0z"/></svg></button><button id="sound" aria-label="Звук"></button></div></header>
        ${plateHtml('foe', other(me))}
        <div id="turn" role="status"></div>
      </div>
      <div id="slot"></div>
      <div id="bottom">
        <div id="note" role="alert"></div>
        <div id="say" role="status"></div>
        <div id="offer" hidden>
          <p role="alert"></p>
          <div class="more"><button class="primary" id="agree">Принять</button><button id="refuse">Отказаться</button></div>
        </div>
        <button class="primary" id="rematch" hidden>Реванш</button>
        <div id="invite" hidden>
          <canvas id="qr" aria-label="QR-код приглашения"></canvas>
          <div class="side">
            <p id="hint"></p>
            <button class="primary" id="share">Отправить ссылку</button>
            <button id="copy">Копировать</button>
          </div>
        </div>
        ${plateHtml('mine', me, '<button id="call" aria-expanded="false" aria-controls="invite" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.2 4.2 0 0 0 6 0l3.2-3.2a4.2 4.2 0 0 0-6-6L12 6M14 10a4.2 4.2 0 0 0-6 0l-3.2 3.2a4.2 4.2 0 0 0 6 6L12 18"/></svg><span></span></button>')}
        <ol id="moves" aria-label="Ходы партии" tabindex="0" hidden></ol>
      </div>
    </section>`

  let drawnFor = ''
  /** Приглашение открыто? Пока не нажали кнопку, решаем сами: в новой партии друга ещё надо позвать */
  let opened: boolean | null = null
  let listed = ''
  const net = new Net({
    secret, color: me, relayOnly,
    moves: () => game.moves,
    talk: () => ({end: game.end, offer: offered() ? offer : undefined, declined}),
    onHello: h => {
      if (h.color === me && h.moves.length <= game.moves.length && !h.end) return
      const r = game.merge(h.moves, h.end)
      if (r === 'updated') {
        conflict = false
        persist()
        update()
        // Итог уже показали, а в пути был ход, который его изменил, например мат
        if (screen && game.ending()?.reason !== told) {
          screen.close()
          screen = null
          openEnd()
        }
      } else if (r === 'conflict' || r === 'illegal') conflict = true
      else conflict = false
      if (h.color !== me && !conflict) hear(h)
    },
    onChange: () => status(),
    onAgain: () => {
      called = true
      if (ended && !screen) openEnd()
      screen?.invited()
      status()
    }
  })

  // ---------- сдача и ничья ----------
  let refusedAt = -1 // после скольких ходов друг отказался от ничьей: в той же позиции не переспрашиваем
  let sheet: ReturnType<typeof showDeal> | null = null
  const finish = (end: End) => {
    if (!canMoveOn() || !game.finish(end)) return
    persist()
    net.push()
    update()
  }
  /** Партию закончил я (о ничьей по соглашению знает каждый из нас, поэтому ссылка не помешает обоим) */
  const last = () => game.end ? game.end !== other(me) : game.turn !== me
  /** Партию ещё можно играть и заканчивать с этого телефона */
  const canMoveOn = () => !game.over && !net.seatTaken && !conflict
  /** Что друг говорит о ничьей */
  const hear = (h: Talk) => {
    if (h.offer !== undefined && h.offer <= game.moves.length && h.offer > (theirs ?? -1)) {
      theirs = h.offer
      persist()
    }
    if (offered() && h.declined !== undefined && h.declined >= offer!) {
      dropOffer()
    }
    // Оба предложили ничью: значит, согласны
    if (offered() && asked()) finish('d')
  }
  const dropOffer = () => {
    offer = undefined
    refusedAt = game.moves.length
    persist()
  }
  const refuse = () => {
    declined = theirs
    persist()
    net.push()
    status()
  }
  const propose = () => {
    if (!canMoveOn()) return
    if (asked()) return finish('d')
    offer = game.moves.length
    persist()
    net.push()
    status()
  }
  const openDeal = () => {
    if (sheet || !canMoveOn()) return
    sheet = showDeal($('.game'), {
      draw: asked() ? 'accept'
        : offered() ? {wait: 'Ничья уже предложена, ждём ответа.'}
        : refusedAt === game.moves.length ? {wait: 'Друг отказался от ничьей. Снова предложить можно после следующего хода.'}
        : 'offer',
      onDraw: propose, onResign: () => finish(me), onClose: () => { sheet = null }
    })
  }
  signal.addEventListener('abort', () => sheet?.close())

  // ---------- конец партии ----------
  const already = game.over // открыли уже законченную партию
  let ended = false
  let called = false // друг зовёт на реванш
  let screen: EndScreen | null = null
  let told = '' // какой итог на экране
  const again = async () => {
    net.again = true // друг увидит приглашение
    const next = await nextSecret(secret)
    if (signal.aborted) return
    const saved = load(next)
    play(next, saved?.color ?? other(me), saved ?? {moves: []}, saved?.guest ?? guest, false, true)
  }
  const openEnd = () => {
    const end = game.ending()
    if (signal.aborted || screen || !end) return
    told = end.reason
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
    setTimeout(openEnd, already ? 0 : game.ending()?.winner && !flat ? 500 : 1100)
  }
  signal.addEventListener('abort', () => screen?.close())
  const canMove = () => canMoveOn() && game.turn === me
  const onMove = (uci: string) => {
    if (!game.move(uci)) return
    persist()
    net.push()
    update()
  }
  const session: NonNullable<typeof current> = {net, stop, board: null}
  let panels: ResizeObserver | null = null
  signal.addEventListener('abort', () => panels?.disconnect())
  const openBoard = async (intro: boolean, title: string, loading = showLoading($('#slot'), title), again = false): Promise<void> => {
    await painted()
    // Пока телефон не проверен, полоса идёт не до конца: доску, возможно, придётся открыть ещё раз
    const from = again ? 0.6 : 0
    const part = !again && probing() ? 0.6 : 1 - from
    const board = await makeBoard({
      game, me, canMove, onMove, onEnd, intro, meter, onSlow: relight,
      progress: (done, step) => loading.progress(from + part * done, again ? 'Навожу красоту' : step)
    })
    if (signal.aborted) return board.dispose()
    session.board = board
    loading.under(board.el)
    $('.game').classList.toggle('full', !!board.setInsets)
    if (import.meta.env.DEV) Object.assign(window, {board, game})
    // Доска занимает весь экран и держится между панелями интерфейса.
    panels?.disconnect()
    panels = new ResizeObserver(() => board.setInsets?.($('#top').offsetHeight, $('#bottom').offsetHeight))
    panels.observe($('#top'))
    panels.observe($('#bottom'))
    update()
    const redo = await board.ready?.()
    if (signal.aborted) return
    if (redo) {
      session.board = null
      board.dispose()
      board.el.remove()
      return openBoard(intro, title, loading, true)
    }
    loading.close()
    if (board.setInsets) sound.enter()
  }
  /** Телефон не успевает: открываем ту же партию с лёгкой графикой */
  const relight = () => {
    session.board?.dispose()
    session.board = null
    void openBoard(false, 'Настраиваю графику')
  }
  void openBoard(!game.over, 'Открываю храм')

  /** Таблички игроков, взятые фигуры и список ходов */
  function plates() {
    const theirs = !game.over && game.turn !== me
    $('#foe').classList.toggle('active', theirs)
    $('#mine').classList.toggle('active', !game.over && !theirs)
    setText('#foe b', theirs ? 'Ход соперника' : 'Соперник')
    setText('#mine b', !game.over && !theirs ? 'Твой ход' : 'Ты')
    const key = game.moves.join()
    if (key === listed) return
    listed = key
    const history = game.history()
    $('#foe .taken').innerHTML = takenHtml(history, other(me), game.balance())
    $('#mine .taken').innerHTML = takenHtml(history, me, game.balance())
    const list = $('#moves')
    list.hidden = !history.length
    list.innerHTML = movesHtml(history)
    list.scrollTo({left: list.scrollWidth, top: list.scrollHeight})
  }

  function status() {
    if (signal.aborted) return
    plates()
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
    // Чей ход, видно по табличкам. Крупно пишем только важное, остальное слышит экранный диктор
    $('#turn').classList.toggle('quiet', !game.over && !game.check)
    // После конца партии ссылку показываем тому, кто её закончил: друг мог этого не увидеть.
    const waiting = link === 'offline' && !net.seatTaken && !conflict && !called && (!game.over || last())
    screen?.hint(called ? 'Друг зовёт на реванш и уже ждёт'
      : waiting && !already ? 'Друг не на связи. Закрой этот экран, чтобы отправить ему итог' : '')
    $('#rematch').hidden = !ended || !!screen || !game.over
    setText('#rematch', called ? 'Принять реванш' : 'Реванш')
    const live = canMoveOn()
    if (!live) sheet?.close()
    $('#deal').hidden = !live || !game.moves.length
    const question = live && asked()
    $('#offer').hidden = !question
    setText('#offer p', question ? 'Друг предлагает ничью' : '')
    setText('#say', !live ? '' : offered() ? 'Ничья предложена, ждём ответа' : refusedAt === game.moves.length ? 'Друг отказался от ничьей' : '')
    // Сначала ответ на ничью, потом ссылка: согласие попадёт в неё
    const open = opened ?? !game.moves.length
    $('#call').hidden = !waiting || question
    $('#call').setAttribute('aria-expanded', String(open))
    setText('#call span', open ? 'Свернуть' : !game.moves.length ? 'Позвать' : game.over ? 'Итог другу' : game.turn === me ? 'Ссылка' : 'Отправить ход')
    $('#invite').hidden = !waiting || question || !open
    if (!waiting || question || !open) return
    setText('#hint', !game.moves.length
      ? rematch
        ? `Реванш: теперь ты играешь ${me === 'w' ? 'белыми' : 'чёрными'}. Ждём друга, ему пришло приглашение. Если он уже вышел, отправь ссылку.`
        : 'Друг сканирует QR или открывает ссылку.'
      : game.over ? 'Друг не на связи. Отправь ему ссылку, чтобы он увидел итог.'
      : offered() ? 'Друг не на связи. Отправь ссылку, в ней твоё предложение ничьей.'
      : game.turn === me
        ? 'Партия сохранена. Можно ходить, друг увидит ход, когда вернётся.'
        : 'Друг не на связи. Можно отправить ему ход ссылкой.')
    setText('#share', game.over ? 'Отправить итог' : game.moves.length && !offered() ? 'Отправить ход' : 'Отправить ссылку')
    const url = invite()
    if (url !== drawnFor) {
      drawnFor = url
      void QRCode.toCanvas($<HTMLCanvasElement>('#qr'), url, {margin: 3, width: 440, errorCorrectionLevel: 'L'})
        .then(() => { $('#qr').removeAttribute('style'); $('#qr').hidden = false })
        .catch(() => { $('#qr').hidden = true }) // очень длинная партия не влезает в QR
    }
  }
  function update() {
    // Друг сходил вместо ответа: это отказ
    if (offer !== undefined && !game.over && !offered()) dropOffer()
    session.board?.render()
    status()
  }

  $('#call').onclick = () => { opened = $('#invite').hidden !== false; status() }
  $('#back').onclick = () => home()
  $('#rematch').onclick = () => { $<HTMLButtonElement>('#rematch').disabled = true; void again() }
  const speaker = () => {
    const b = $('#sound')
    b.setAttribute('aria-pressed', String(sound.on))
    b.title = sound.on ? 'Выключить звук' : 'Включить звук'
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="body" d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5z"/>${
      sound.on ? '<path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.6 6.8a7.4 7.4 0 0 1 0 10.4"/>' : '<path d="m15.6 9.6 4.8 4.8m0-4.8-4.8 4.8"/>'}</svg>`
  }
  $('#deal').onclick = openDeal
  $('#agree').onclick = () => finish('d')
  $('#refuse').onclick = refuse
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
