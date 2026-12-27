import type {Color} from 'chess.js'
import {type End, isEnd, replay} from './game'

/** Ходы и всё, о чём договорились: конец партии и предложения ничьей (после скольких ходов) */
export type Table = {
  moves: string[]
  end?: End
  /** Моё предложение, последнее предложение друга и последнее, от которого я отказался */
  offer?: number
  theirs?: number
  declined?: number
}

/** guest: пришёл по ссылке, и адрес страницы хранит его собственный цвет */
export type Saved = Table & {secret: string; color: Color; guest: boolean; at: number}

const PREFIX = 'rune-chess:'

export const load = (secret: string): Saved | null => {
  try {
    const g = JSON.parse(localStorage.getItem(PREFIX + secret) ?? 'null')
    return g && (g.color === 'w' || g.color === 'b') && Array.isArray(g.moves) && replay(g.moves) && (g.end === undefined || isEnd(g.end)) ? g : null
  } catch {
    return null
  }
}

export const save = (g: Omit<Saved, 'at'>) => {
  try {
    localStorage.setItem(PREFIX + g.secret, JSON.stringify({...g, at: Date.now()}))
  } catch {
    // Приватный режим: партия живёт, пока открыта страница.
  }
}

const KEEP = 20

/** Последние партии, новые сверху. Лишние удаляем, чтобы память не росла: сначала нетронутые, потом самые старые. */
export const recent = (): Saved[] => {
  try {
    const all = Object.keys(localStorage)
      .filter(k => k.startsWith(PREFIX))
      .map(k => load(k.slice(PREFIX.length)))
      .filter(g => g !== null)
      .sort((a, b) => b.at - a.at)
    const extra = new Set([...all.filter(g => g.moves.length), ...all.filter(g => !g.moves.length)].slice(KEEP))
    for (const g of extra) localStorage.removeItem(PREFIX + g.secret)
    return all.filter(g => !extra.has(g))
  } catch {
    return []
  }
}

/** Метка этого браузера: по ней отличаем перезагрузку страницы от чужого устройства. */
export const deviceId = (): string => {
  const fresh = crypto.randomUUID()
  try {
    const id = localStorage.getItem('rune-chess-device') ?? fresh
    localStorage.setItem('rune-chess-device', id)
    return id
  } catch {
    return fresh
  }
}
