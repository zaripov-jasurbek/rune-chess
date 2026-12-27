import {Chess, type Color, type Move, type PieceSymbol, type Square} from 'chess.js'

const LETTER: Record<string, string> = {K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К'}
export const WORTH: Record<PieceSymbol, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0}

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

/** Партию закончили сами: w или b значит, что эта сторона сдалась, d это ничья по соглашению */
export type End = 'w' | 'b' | 'd'
export const isEnd = (e: unknown): e is End => e === 'w' || e === 'b' || e === 'd'

/**
 * Ничью предложила сторона by, когда было сделано offer ходов. Предложение живёт,
 * пока соперник не ответит своим ходом: ход вместо ответа это отказ.
 */
export const offerStands = (offer: number | undefined, by: Color, moves: number) => {
  if (offer === undefined || offer > moves) return false
  const reply = offer % 2 === (by === 'w' ? 1 : 0) ? offer : offer + 1 // номер ответного хода соперника
  return moves <= reply
}

export type Merge = 'same' | 'updated' | 'behind' | 'conflict' | 'illegal'

/** Партия: список ходов, из которого однозначно следует позиция. */
export class Game {
  #chess = new Chess()
  #moves: string[] = []
  #end: End | undefined

  constructor(moves: readonly string[] = [], end?: End) {
    const chess = replay(moves)
    if (!chess) throw new Error('Недопустимая последовательность ходов')
    this.#chess = chess
    this.#moves = [...moves]
    this.#end = end
  }

  get moves(): readonly string[] {
    return this.#moves
  }
  get turn() {
    return this.#chess.turn()
  }
  get over() {
    return !!this.#end || this.#chess.isGameOver()
  }
  get end() {
    return this.#end
  }

  /** Сдача или ничья по соглашению */
  finish(end: End): boolean {
    if (this.over) return false
    this.#end = end
    return true
  }
  get check() {
    return this.#chess.isCheck()
  }

  get lastMove(): Move | undefined {
    return this.#chess.history({verbose: true}).at(-1)
  }

  /** Ходы для списка: русская запись и кого взяли */
  history(): {text: string; color: Color; captured?: PieceSymbol}[] {
    return this.#chess.history({verbose: true}).map(m => ({text: m.san.replace(/[KQRBN]/g, p => LETTER[p]!), color: m.color, captured: m.captured}))
  }
  /** Перевес в пешках: больше нуля у белых */
  balance() {
    return this.pieces().reduce((sum, p) => sum + WORTH[p.type] * (p.color === 'w' ? 1 : -1), 0)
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
   * Ход, сделанный в тот же миг, когда друг сдался, тоже принимаем: иначе позиции разойдутся.
   */
  merge(remote: readonly string[], end?: End): Merge {
    const r = this.#mergeMoves(remote)
    if (!end || r === 'conflict' || r === 'illegal') return r
    // Закончили одновременно и по-разному: оба телефона выбирают одно и то же, ничья главнее
    if (this.#end && 'wbd'.indexOf(this.#end) >= 'wbd'.indexOf(end)) return r
    this.#end = end
    return 'updated'
  }
  #mergeMoves(remote: readonly string[]): Merge {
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
    if (!c.isGameOver()) {
      if (this.#end === 'd') return {winner: null, reason: 'По соглашению'}
      return this.#end ? {winner: other(this.#end), reason: this.#end === 'w' ? 'Белые сдались' : 'Чёрные сдались'} : null
    }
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
    if (this.#end === 'd') return 'Ничья по соглашению'
    if (this.#end) return this.#end === 'w' ? 'Белые сдались' : 'Чёрные сдались'
    return null
  }
}
