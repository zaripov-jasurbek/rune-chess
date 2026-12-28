import {Chess} from 'chess.js'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {Game, offerStands, replay} from '../src/game'
import {movesHtml, takenHtml} from '../src/hud'
import {makeHash, newSecret, nextSecret, packMoves, parseHash, unpackMoves} from '../src/link'
import {makeCipher} from '../src/relay'
import {attack, fall, FALL, fallWay, turnTo, walk} from '../src/scene/acts'
import index from '../src/sound.json'
import * as THREE from 'three'
import {Ladder, markSlow, Pace, plan, RUNGS, setGraphics, settle} from '../src/scene/level'
import {nearestStatue, resolveTap, squareToXZ, xzToSquare} from '../src/scene/pick'

const MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4']

describe('ссылка', () => {
  it('сохраняет случайные партии без потерь', () => {
    for (let n = 0; n < 15; n++) {
      const c = new Chess()
      const moves: string[] = []
      while (!c.isGameOver() && moves.length < 120) {
        const all = c.moves({verbose: true})
        const m = all[Math.floor(Math.random() * all.length)]!
        c.move(m)
        moves.push(m.from + m.to + (m.promotion ?? ''))
      }
      const secret = newSecret()
      expect(parseHash(makeHash({secret, color: 'b', moves}))).toEqual({secret, color: 'b', moves})
      expect(replay(moves)!.fen()).toBe(c.fen())
    }
  })
  it('сохраняет превращения', () => {
    const m = ['a7a8q', 'h2h1n', 'b7a8r', 'c2c1b']
    expect(unpackMoves(packMoves(m))).toEqual(m)
  })
  it('отвергает мусор', () => {
    const s = newSecret()
    for (const h of ['', '#', '#1.abc.w', `#1.${s}.x`, `#1.${s}.w.AA`, `#1.${s}.w.AAz`, `#2.${s}.w`])
      expect(parseHash(h)).toBeNull()
  })
})

describe('партия', () => {
  it('сливает продолжение, повтор и отставание', () => {
    const g = new Game(['e2e4'])
    expect(g.merge(['e2e4'])).toBe('same')
    expect(g.merge([])).toBe('behind')
    expect(g.merge(['e2e4', 'e7e5'])).toBe('updated')
    expect(g.merge(['e2e4'])).toBe('behind')
    expect(g.moves).toEqual(['e2e4', 'e7e5'])
  })
  it('не принимает ход не по правилам и расхождение', () => {
    const g = new Game(['e2e4'])
    expect(g.merge(['e2e4', 'e7e2'])).toBe('illegal')
    expect(g.merge(['d2d4', 'd7d5'])).toBe('conflict')
    expect(g.moves).toEqual(['e2e4'])
    expect(g.move('e4e5')).toBe(false)
  })
  it('мат завершает партию', () => {
    const g = new Game(MATE)
    expect(g.result()).toBe('Мат. Победили чёрные')
    expect(g.move('a2a3')).toBe(false)
    expect(g.merge([...MATE, 'a2a3'])).toBe('illegal')
  })
  it('мат, пат и шах различаются', () => {
    const play = (s: string) => new Game(s.split(' '))
    const mate = play('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7')
    expect([mate.over, mate.check, mate.result()]).toEqual([true, true, 'Мат. Победили белые'])
    // Самый короткий пат: ходов нет, но короля не бьют
    const stale = play('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6')
    expect([stale.over, stale.check, stale.result()]).toEqual([true, false, 'Пат. Ничья'])
    const check = play('e2e4 f7f6 d1h5')
    expect([check.over, check.check, check.result()]).toEqual([false, true, null])
  })
  it('рокировка и взятие на проходе', () => {
    const g = new Game(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6', 'a6a5', 'g1f3', 'a5a4', 'f1e2', 'a4a3', 'e1g1'])
    expect(g.piece('d5')).toBeUndefined()
    expect(g.piece('f1')?.type).toBe('r')
  })
})

describe('шифрование', () => {
  it('читает только владелец секрета', async () => {
    const s = newSecret()
    const a = await makeCipher(s)
    const text = await a.seal({moves: MATE})
    expect(await (await makeCipher(s)).open(text)).toEqual({moves: MATE})
    expect(await (await makeCipher(newSecret())).open(text)).toBeNull()
    expect(await a.open('мусор')).toBeNull()
  })
})

describe('касание', () => {
  it('клетка и координаты совпадают в обе стороны', () => {
    for (const f of 'abcdefgh') for (let r = 1; r <= 8; r++) {
      const sq = `${f}${r}` as 'a1'
      expect(xzToSquare(...squareToXZ(sq))).toBe(sq)
    }
    expect(xzToSquare(4.2, 0)).toBeNull()
  })
  it('выбирает разумную клетку, когда статуя закрывает соседнюю', () => {
    const mine = (s: string) => s === 'e1' || s === 'e2'
    const none = new Set<'a1'>()
    expect(resolveTap('e2', 'e1', none, mine)).toBe('e1')
    expect(resolveTap('e3', 'e2', new Set(['e3'] as const), mine)).toBe('e3')
    expect(resolveTap('d8', 'd7', new Set(['d7'] as const), mine)).toBe('d7')
    expect(resolveTap('a5', null, none, mine)).toBe('a5')
  })
  it('берёт пешку второго ряда за видимую часть, а задний ряд не теряется', () => {
    const size = {w: 412, h: 760}
    const camera = new THREE.PerspectiveCamera(30, size.w / size.h, 1, 80)
    camera.position.set(0, Math.sin(1.134), Math.cos(1.134)).multiplyScalar(33)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const heights = {p: 0.9, r: 1.1, n: 1.25, b: 1.45, q: 1.7, k: 2}
    const all = [...'abcdefgh'].flatMap((f, i) => {
      const [x, z] = squareToXZ((f + '1') as 'a1')
      return [{sq: (f + '1') as 'a1', x, z, height: heights['rnbqkbnr'[i] as 'r']}, {sq: (f + '2') as 'a1', x, z: z - 1, height: heights.p}]
    })
    const tap = (x: number, y: number, z: number, dx = 0) => {
      const v = new THREE.Vector3(x, y, z).project(camera)
      return nearestStatue(camera, size, ((v.x + 1) / 2) * size.w + dx, ((1 - v.y) / 2) * size.h, all)
    }
    for (const s of all) for (const dx of [-8, 0, 8]) // палец чуть мимо
      for (const y of s.sq[1] === '2' ? [0.6, 0.8] : [0.1, 0.5, 0.8]) expect(tap(s.x, y, s.z, dx), `${s.sq} ${y} ${dx}`).toBe(s.sq)
    expect(tap(0, 0, -2)).toBe(null)
    // Ферзь на d5 под боем, а пойти хотят на пустую d6 за ним
    const [x, z] = squareToXZ('d5')
    all.push({sq: 'd5' as 'a1', x, z, height: 1.7}, {sq: 'd6' as 'a1', x, z: z - 1, height: 0})
    expect(tap(x, 0, z - 1)).toBe('d6')
    expect(tap(x, 0.7, z)).toBe('d5')
  })
})

describe('выбор графики', () => {
  const judge = (gaps: number[]) => { const p = new Pace(); return gaps.map(g => p.add(g)).filter(v => v !== null) }
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v)})
    setGraphics('auto')
    return () => vi.unstubAllGlobals()
  })
  /** Партия на телефоне, где кадр ступени r занимает cost(r) мс */
  const play = (l: Ladder, cost: (r: number) => number, moves = 60) => {
    let now = l.rung
    for (let i = 0; i < moves; i++) {
      l.moved()
      if (l.ready) l.climb(r => { now = r }, () => cost(now))
      expect(now).toBe(l.rung) // на экране всегда та ступень, что записана
    }
    return l.rung
  }
  it('незнакомый телефон начинает с лёгкой, высокая только после двух быстрых замеров', () => {
    expect(plan()).toBe('probe')
    expect(settle(35)).toBe(false) // слабый: остаёмся
    expect(plan()).toBe('lite')
    setGraphics('auto')
    expect(settle(3)).toBe(true) // быстрый: примеряем высокую
    expect(plan()).toBe('high')
    expect(settle(9)).toBe(false)
    expect(plan()).toBe('high')
    setGraphics('auto')
    settle(6)
    expect(settle(22)).toBe(true) // высокая не потянула: назад к лёгкой
    expect(plan()).toBe('lite')
  })
  it('поднимается по одной ступени за два хода и останавливается у предела', () => {
    settle(18)
    const l = new Ladder()
    l.begin(18)
    expect(l.rung).toBe(1)
    expect(play(l, r => 12 + r * 2, 1)).toBe(1)
    expect(play(l, r => 12 + r * 2, 1)).toBe(2)
    expect(play(l, r => 12 + r * 2)).toBe(4) // пятая ступень заняла бы 22 мс
    expect(new Ladder().rung).toBe(4) // следующая партия начинается отсюда
  })
  it('спускается, когда тормозит, и после двух неудач ступень больше не пробует', () => {
    settle(18)
    let l = new Ladder()
    l.begin(18)
    play(l, () => 10, 4)
    expect(l.rung).toBe(3)
    l.drop()
    expect(play(l, () => 10)).toBe(2) // в этой партии выше не лезет
    l = new Ladder()
    expect(play(l, () => 10, 2)).toBe(3) // в новой пробует ещё раз
    l.drop()
    expect(play(new Ladder(), () => 10)).toBe(2)
  })
  it('с нижней ступени можно подняться в другой партии', () => {
    settle(40)
    new Ladder().begin(40)
    for (let i = 0; i < 3; i++) new Ladder().drop()
    expect(play(new Ladder(), () => 10, 2)).toBe(1)
  })
  it('с вершины лесенки снова примеряет высокую, но не после тормозов в партии', () => {
    settle(9)
    let l = new Ladder()
    l.begin(9)
    expect(play(l, () => 5)).toBe(RUNGS.length - 1)
    expect(plan()).toBe('probe')
    setGraphics('auto')
    markSlow()
    l = new Ladder()
    play(l, () => 5)
    expect(plan()).toBe('lite')
  })
  it('выбор игрока главнее замера', () => {
    setGraphics('lite')
    expect(play(new Ladder(), () => 1)).toBe(3)
    expect(plan()).toBe('lite')
    setGraphics('high')
    expect(plan()).toBe('high')
  })
  it('замечает телефон, где долгие все кадры, и прощает одну запинку', () => {
    expect(judge(Array(10).fill(250))).toContain(true) // 4 кадра в секунду, как на Galaxy A51
    expect(judge([800, ...Array(200).fill(16)])).not.toContain(true)
    expect(judge(Array(200).fill(33))).not.toContain(true)
  })
})

describe('сцены ходов', () => {
  const types = ['p', 'n', 'b', 'r', 'q', 'k'] as const
  const ways = [[0, 1], [0, -1], [1, 0], [2, 2], [-7, 7], [1, -2], [0, 7]] as const
  const rest = Math.PI + 1.15
  const start = [0.5, -0.5] as const

  it('фигура начинает со своей клетки и ровно встаёт на новую', () => {
    for (const type of types) for (const [dx, dz] of ways) {
      const to = [start[0] + dx, start[1] + dz] as const
      const way = {type, from: start, to, y0: 0.16, face: Math.PI, rest}
      for (const act of [walk(way), walk({...way, bow: 0.8}), attack({...way, at: to})]) {
        const a = act.pose(0)
        expect([a.x, a.y, a.z]).toEqual([start[0], expect.closeTo(0.16, 1), start[1]])
        const b = act.pose(act.time)
        for (const [key, want] of Object.entries({x: to[0], y: 0, z: to[1], pitch: 0, roll: 0, lean: 0, twist: 0, arm: 0, glow: 1}))
          expect(b[key as 'x'], `${type} ${dx},${dz} ${key}`).toBeCloseTo(want, 1)
        expect(turnTo(rest, b.yaw)).toBeCloseTo(0, 5)
      }
    }
  })
  it('враг раскалывается один раз, до того как на клетку встали', () => {
    for (const type of types) for (const [dx, dz] of ways) {
      const at = [start[0] + dx, start[1] + dz] as const
      const act = attack({type, from: start, to: at, at, y0: 0, rest})
      const hits = act.cues.filter(c => c.cue === 'hit')
      expect(hits).toHaveLength(1)
      const p = act.pose(hits[0]!.at)
      expect(Math.hypot(p.x - at[0], p.z - at[1]) + p.y, type).toBeGreaterThan(0.5)
      expect(act.time).toBeLessThan(3.6)
      expect(act.cues.map(c => c.at)).toEqual(act.cues.map(c => c.at).sort((a, b) => a - b))
    }
  })
})

describe('конец партии', () => {
  const play = (s: string) => new Game(s.split(' '))
  it('называет победителя и причину', () => {
    expect(new Game(MATE).ending()).toEqual({winner: 'b', reason: 'Мат на 2-м ходу'})
    expect(play('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7').ending()).toEqual({winner: 'w', reason: 'Мат на 4-м ходу'})
    expect(play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').ending()).toEqual({winner: null, reason: 'Позиция повторилась три раза'})
    expect(play('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6').ending()?.winner).toBeNull()
    expect(play('e2e4 f7f6 d1h5').ending()).toBeNull()
  })
  it('сдача и ничья заканчивают партию', () => {
    const g = new Game(['e2e4'])
    expect(g.finish('b')).toBe(true)
    expect(g.ending()).toEqual({winner: 'w', reason: 'Чёрные сдались'})
    expect(g.move('e7e5')).toBe(false)
    expect(g.finish('w')).toBe(false)
    expect(new Game(['e2e4'], 'd').ending()?.winner).toBeNull()
    expect(new Game(MATE).finish('b')).toBe(false)
  })
  it('оба телефона видят один итог, в каком бы порядке ни шли сообщения', () => {
    const ends = [undefined, 'w', 'b', 'd'] as const
    for (const x of ends) for (const y of ends) {
      const a = new Game(['e2e4'], x)
      const b = new Game(['e2e4', 'e7e5'], y)
      const [am, ae] = [[...a.moves], a.end]
      a.merge(b.moves, b.end)
      b.merge(am, ae)
      expect([a.moves, a.end]).toEqual([b.moves, b.end])
      expect(a.merge(b.moves, b.end)).toBe('same')
    }
    // Мат, который был в пути, главнее сдачи; чужую партию не заканчиваем
    const g = new Game(MATE.slice(0, 3), 'b')
    g.merge(MATE)
    expect(g.ending()?.winner).toBe('b')
    const other = new Game(['e2e4'])
    expect(other.merge(['d2d4'], 'w')).toBe('conflict')
    expect(other.over).toBe(false)
  })
  it('предложение ничьей живёт до ответного хода', () => {
    expect([1, 2, 3].map(n => offerStands(1, 'w', n))).toEqual([true, false, false]) // белые, ход чёрных
    expect([2, 3, 4].map(n => offerStands(2, 'w', n))).toEqual([true, true, false]) // белые перед своим ходом
    expect([1, 2, 3].map(n => offerStands(1, 'b', n))).toEqual([true, true, false])
    expect(offerStands(undefined, 'w', 1)).toBe(false)
    expect(offerStands(5, 'w', 1)).toBe(false)
  })
  it('итог и предложение ничьей помещаются в ссылку', () => {
    const secret = newSecret()
    for (const extra of [{end: 'w'}, {end: 'd'}, {offer: 0}, {offer: 12}] as const)
      for (const moves of [[], ['e2e4']]) {
        const invite = {secret, color: 'b' as const, moves, ...extra}
        expect(parseHash(makeHash(invite))).toEqual(invite)
      }
    for (const tail of ['.ex', '.o', '.o1x', '.ew.o1']) expect(parseHash(`#1.${secret}.w.${tail}`)).toBeNull()
  })
  it('реванш у обоих ведёт в одну новую партию', async () => {
    const secret = newSecret()
    const next = await nextSecret(secret)
    expect(await nextSecret(secret)).toBe(next)
    expect(next).not.toBe(secret)
    expect(await nextSecret(next)).not.toBe(secret)
    expect(parseHash(makeHash({secret: next, color: 'b', moves: []}))?.secret).toBe(next)
  })
})

describe('гибель короля', () => {
  it('падает на свободные клетки, а если тесно, не падает', () => {
    const busy = (...cells: string[]) => (x: number, z: number) => cells.includes(`${x},${z}`)
    expect(fallWay([0.5, 0.5], busy('1.5,0.5'))).toEqual([-1, 0])
    expect(fallWay([0.5, 0.5], busy('1.5,0.5', '-0.5,0.5', '0.5,2.5'))).toEqual([0, -1])
    expect(fallWay([3.5, 0.5], () => false)).toEqual([-1, 0]) // с доски падать не хочет
    expect(fallWay([0.5, 0.5], () => true)).toBeNull()
  })
  it('ложится набок в нужную сторону', () => {
    for (const way of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const yaw of [0, Math.PI]) {
      const {pose} = fall([0.5, 0.5], way, yaw)
      expect(pose(0)).toMatchObject({x: 0.5, z: 0.5, roll: expect.closeTo(0)})
      const p = pose(FALL.time)
      expect(Math.abs(p.roll)).toBeCloseTo(1.64)
      // Правый бок статуи при угле yaw смотрит в (cos, -sin)
      const s = Math.sign(p.roll)
      expect([s * Math.cos(p.yaw), -s * Math.sin(p.yaw)]).toEqual([expect.closeTo(way[0]), expect.closeTo(way[1])])
    }
  })
})

describe('экран партии', () => {
  it('показывает ходы по-русски, взятые фигуры и перевес', () => {
    const g = new Game('e2e4 d7d5 e4d5 d8d5 b1c3 d5e5'.split(' '))
    const h = g.history()
    expect(h.map(m => m.text)).toEqual(['e4', 'd5', 'exd5', 'Фxd5', 'Кc3', 'Фe5+'])
    expect(g.balance()).toBe(0)
    expect(takenHtml(h, 'w', 0)).toContain('piece b')
    expect(takenHtml(h, 'b', -2)).toContain('+2')
    expect(takenHtml(h, 'w', -2)).not.toContain('+')
    expect(movesHtml(h).match(/<li>/g)).toHaveLength(3)
  })
})

describe('звуки', () => {
  it('куски в общей записи не заходят друг на друга и на метку', () => {
    let end = index.mark + 0.2
    for (const [name, takes] of Object.entries(index.sounds)) {
      expect(takes.length, name).toBeGreaterThan(0)
      for (const [start, length] of takes as [number, number][]) {
        expect(start, name).toBeGreaterThan(end)
        expect(length, name).toBeGreaterThan(0.2)
        end = start + length
      }
    }
  })
})
