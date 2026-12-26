import {Chess} from 'chess.js'
import {describe, expect, it} from 'vitest'
import {Game, replay} from '../src/game'
import {makeHash, newSecret, packMoves, parseHash, unpackMoves} from '../src/link'
import {makeCipher} from '../src/relay'
import {resolveTap, squareToXZ, xzToSquare} from '../src/scene/pick'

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
})
