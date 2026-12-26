import type {PieceSymbol} from 'chess.js'

// Собственные силуэты. Символы Юникода iPhone может показать как эмодзи.
const BASE = 'M11 40h26l2 5H9z'
const SHAPES: Record<PieceSymbol, string> = {
  p: `M24 11a7 7 0 0 1 4.6 12.300l-1.600 1.700h3v3h-3c.5 5 2.500 8.500 6 11H15c3.500-2.500 5.500-6 6-11h-3v-3h3l-1.600-1.700A7 7 0 0 1 24 11z`,
  r: `M12 7h6v4h3V7h6v4h3V7h6v10l-4 4v14l3 4H13l3-4V21l-4-4z`,
  n: `M20 5l4 5c9 1 14 9 13 29H15c0-7 9-10 9-17-4 1-6 5-11 6l-4-4 1-4c4-4 5-9 8-10z`,
  b: `M24 3a3 3 0 0 1 2 5c5 4 8 8 8 13 0 4-2 7-5 8l3 10H16l3-10c-3-1-5-4-5-8 0-5 3-9 8-13a3 3 0 0 1 2-5zm-1.500 10v4h-4v3h4v5h3v-5h4v-3h-4v-4z`,
  q: `M24 4l4 13 7-10-1 13 7-6-6 17 1 8H12l1-8L7 14l7 6-1-13 7 10z`,
  k: `M22.500 2h3v4h4v3h-4v4c8-3 14 0 14 7 0 6-5 10-6 19h-19c-1-9-6-13-6-19 0-7 6-10 14-7V9h-4V6h4z`
}

export const pieceSvg = (type: PieceSymbol) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill-rule="evenodd" d="${SHAPES[type]}"/><path d="${BASE}"/></svg>`
