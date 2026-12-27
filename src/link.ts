import type {Color} from 'chess.js'
import type {End} from './game'

/**
 * Приглашение: #1.<секрет комнаты>.<цвет получателя>[.<ходы>[.e<чем закончили> или .o<номер хода>]]
 * offer: отправитель предлагает ничью, предложил после стольких ходов
 */
export type Invite = {secret: string; color: Color; moves: string[]; end?: End; offer?: number}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const PROMO = '0qrbn'

const square = (s: string) => (s.charCodeAt(0) - 97) * 8 + Number(s[1]) - 1
const name = (i: number) => String.fromCharCode(97 + (i >> 3)) + ((i & 7) + 1)

/** Ход UCI (e2e4, e7e8q) занимает ровно 3 символа. */
export const packMoves = (moves: readonly string[]) =>
  moves
    .map(m => ABC[square(m.slice(0, 2))]! + ABC[square(m.slice(2, 4))]! + (m[4] ?? '0'))
    .join('')

export const unpackMoves = (packed: string): string[] | null => {
  if (packed.length % 3) return null
  const moves: string[] = []
  for (let i = 0; i < packed.length; i += 3) {
    const from = ABC.indexOf(packed[i]!)
    const to = ABC.indexOf(packed[i + 1]!)
    const promo = packed[i + 2]!
    if (from < 0 || to < 0 || !PROMO.includes(promo)) return null
    moves.push(name(from) + name(to) + (promo === '0' ? '' : promo))
  }
  return moves
}

export const newSecret = () => {
  // 22 символа по 6 бит = 132 бита случайности
  const bytes = crypto.getRandomValues(new Uint8Array(22))
  return Array.from(bytes, b => ABC[b & 63]).join('')
}

export const makeHash = ({secret, color, moves, end, offer}: Invite) => {
  const tail = end ? `.e${end}` : offer !== undefined ? `.o${offer}` : ''
  return `#1.${secret}.${color}` + (moves.length || tail ? `.${packMoves(moves)}` : '') + tail
}

/** Код партии-реванша. Оба игрока получают его из кода нынешней, поэтому сойдутся без новой ссылки. */
export const nextSecret = async (secret: string) => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rune-chess/rematch/${secret}`))
  return Array.from(new Uint8Array(hash, 0, 22), b => ABC[b & 63]).join('')
}

export const parseHash = (hash: string): Invite | null => {
  const m = /^#1\.([\w-]{22})\.([wb])(?:\.([\w-]*)(?:\.(?:e([wbd])|o(\d{1,4})))?)?$/.exec(hash)
  if (!m) return null
  const moves = unpackMoves(m[3] ?? '')
  return moves && {
    secret: m[1]!, color: m[2] as Color, moves,
    ...(m[4] && {end: m[4] as End}), ...(m[5] && {offer: Number(m[5])})
  }
}
