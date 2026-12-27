import type {Color, PieceSymbol} from 'chess.js'
import {WORTH} from './game'
import {pieceSvg} from './pieces'

type Played = readonly {text: string; color: Color; captured?: PieceSymbol}[]

/** Табличка игрока: медальон его короля, чей ход и взятые фигуры */
export const plateHtml = (id: 'foe' | 'mine', color: Color, extra = '') =>
  `<div class="plate" id="${id}"><i class="medal ${color}"></i><div class="who"><b></b><span class="taken"></span></div>${extra}</div>`

/** Фигуры, которые взяла сторона by, от ценных к пешкам, и её перевес */
export const takenHtml = (history: Played, by: Color, balance: number) => {
  const foe = by === 'w' ? 'b' : 'w'
  const taken = history.flatMap(m => (m.color === by && m.captured ? [m.captured] : [])).sort((a, b) => WORTH[b] - WORTH[a] || a.localeCompare(b))
  const lead = by === 'w' ? balance : -balance
  return taken.map((t, i) => `<i class="piece ${foe}${t === taken[i - 1] ? ' same' : ''}">${pieceSvg(t)}</i>`).join('') + (lead > 0 ? `<small>+${lead}</small>` : '')
}

/** Список ходов: номер, ход белых, ход чёрных */
export const movesHtml = (history: Played) => {
  let out = ''
  for (let i = 0; i < history.length; i += 2) {
    const cell = (k: number) => history[k] ? `<span${k === history.length - 1 ? ' class="now" aria-current="true"' : ''}>${history[k].text}</span>` : ''
    out += `<li><small>${i / 2 + 1}.</small>${cell(i)}${cell(i + 1)}</li>`
  }
  return out
}
