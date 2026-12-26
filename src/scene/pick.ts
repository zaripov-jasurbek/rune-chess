import type {Square} from 'chess.js'

/** Центр клетки на доске. Белые внизу (+z), одна клетка равна единице. */
export const squareToXZ = (sq: Square): [x: number, z: number] =>
  [sq.charCodeAt(0) - 97 - 3.5, 3.5 - (Number(sq[1]) - 1)]

export const xzToSquare = (x: number, z: number): Square | null => {
  const f = Math.floor(x + 4)
  const r = Math.floor(4 - z)
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : ((String.fromCharCode(97 + f) + (r + 1)) as Square)
}

/**
 * Высокие статуи закрывают клетки за собой, поэтому касание неоднозначно:
 * `floor` это клетка под пальцем, `statue` это клетка фигуры под пальцем.
 */
export const resolveTap = (
  floor: Square | null, statue: Square | null,
  targets: ReadonlySet<Square>, isMine: (s: Square) => boolean
): Square | null => {
  if (statue && targets.has(statue)) return statue // взятие: попали в саму фигуру
  if (floor && targets.has(floor)) return floor
  if (statue && isMine(statue)) return statue
  if (floor && isMine(floor)) return floor
  return floor ?? statue
}
