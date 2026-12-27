import {Chess, type Color, type Move, type Square} from 'chess.js'

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

/** Проигрывает ходы с начала. null, если хотя бы один ход не по правилам. */
export const replay = (moves: readonly string[]): Chess | null => {
  const chess = new Chess()
  try {
    for (const m of moves) {
      if (chess.isGameOver()) return null
      chess.move({from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4]})
    }
    return chess
  } catch {
    return null
  }
}

export type Merge = 'same' | 'updated' | 'behind' | 'conflict' | 'illegal'

/** Партия: список ходов, из которого однозначно следует позиция. */
export class Game {
  #chess = new Chess()
  #moves: string[] = []

  constructor(moves: readonly string[] = []) {
    const chess = replay(moves)
    if (!chess) throw new Error('Недопустимая последовательность ходов')
    this.#chess = chess
    this.#moves = [...moves]
  }

  get moves(): readonly string[] {
    return this.#moves
  }
  get turn() {
    return this.#chess.turn()
  }
  get over() {
    return this.#chess.isGameOver()
  }
  get check() {
    return this.#chess.isCheck()
  }

  get lastMove(): Move | undefined {
    return this.#chess.history({verbose: true}).at(-1)
  }

  pieces() {
    return this.#chess.board().flat().filter(p => p !== null)
  }
  piece(square: Square) {
    return this.#chess.get(square)
  }
  targets(square: Square): Move[] {
    return this.#chess.moves({square, verbose: true})
  }

  move(uci: string): boolean {
    if (this.over) return false
    try {
      this.#chess.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4]})
    } catch {
      return false
    }
    this.#moves.push(uci)
    return true
  }

  /**
   * Сверка с ходами соперника. Принимаем только законное продолжение своей
   * партии, поэтому повторы и сообщения не по порядку безопасны.
   */
  merge(remote: readonly string[]): Merge {
    const common = Math.min(remote.length, this.#moves.length)
    for (let i = 0; i < common; i++) if (remote[i] !== this.#moves[i]) return 'conflict'
    if (remote.length === common)
      return this.#moves.length === common ? 'same' : 'behind'
    const chess = replay(remote)
    if (!chess) return 'illegal'
    this.#chess = chess
    this.#moves = [...remote]
    return 'updated'
  }

  /** Чем кончилась партия: кто победил (null это ничья) и почему */
  ending(): {winner: Color | null; reason: string} | null {
    const c = this.#chess
    if (c.isCheckmate()) return {winner: other(c.turn()), reason: `Мат на ${Math.ceil(this.#moves.length / 2)}-м ходу`}
    if (!c.isGameOver()) return null
    const reason = c.isStalemate() ? 'Пат: ходить нечем, но шаха нет'
      : c.isInsufficientMaterial() ? 'Не хватает фигур для мата'
      : c.isThreefoldRepetition() ? 'Позиция повторилась три раза'
      : '50 ходов без взятий и ходов пешками'
    return {winner: null, reason}
  }

  result(): string | null {
    const c = this.#chess
    if (c.isCheckmate()) return c.turn() === 'w' ? 'Мат. Победили чёрные' : 'Мат. Победили белые'
    if (c.isStalemate()) return 'Пат. Ничья'
    if (c.isInsufficientMaterial()) return 'Ничья: не хватает фигур для мата'
    if (c.isThreefoldRepetition()) return 'Ничья: троекратное повторение'
    if (c.isDraw()) return 'Ничья: 50 ходов без взятий'
    return null
  }
}
