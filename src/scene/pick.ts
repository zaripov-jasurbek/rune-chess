import type {Square} from 'chess.js'
import * as THREE from 'three'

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

/** Что можно тронуть: фигура и её рост или пустая клетка, куда можно пойти (рост 0) */
export type Standing = {sq: Square; x: number; z: number; height: number}

/** Крест, лучи короны и верх митры не считаем: они закрывают пешку впереди */
const TOP = 1.45
/** Дальше этой доли клетки от фигуры касание к ней не относится */
const REACH = 0.6

/**
 * Фигура, чья видимая часть ближе всего к пальцу. То, что закрыто передними фигурами, не считается,
 * поэтому пешку можно взять за выглядывающую голову. x, y и size в пикселях от левого верхнего угла.
 */
export const nearestStatue = (
  camera: THREE.Camera, size: {w: number; h: number}, x: number, y: number, all: readonly Standing[]
): Square | null => {
  camera.updateMatrixWorld()
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld)
  const screen = (px: number, py: number, pz: number) => {
    const v = new THREE.Vector3(px, py, pz).project(camera)
    return [((v.x + 1) / 2) * size.w, ((1 - v.y) / 2) * size.h] as const
  }
  // Вместо точной формы два столбика: широкий низ и узкий верх
  const boxes = all.map(({x, z, height}) => !height ? [] : ([[0.34, 0, 0.28], [0.17, 0.28, Math.min(height, TOP)]] as const).map(([r, y0, y1]) =>
    new THREE.Box3(new THREE.Vector3(x - r, y0, z - r), new THREE.Vector3(x + r, y1, z + r))))
  const ray = new THREE.Ray(eye)
  const hit = new THREE.Vector3()
  const hidden = (p: THREE.Vector3, own: number) => {
    const far = p.distanceTo(eye)
    ray.direction.copy(p).sub(eye).normalize()
    return all.some((o, i) => i !== own && Math.hypot(o.x - p.x, o.z - p.z) < 2.5 &&
      boxes[i]!.some(b => ray.intersectBox(b, hit) && hit.distanceTo(eye) < far))
  }
  let best: Square | null = null
  let near = REACH
  all.forEach((s, i) => {
    const [l, r] = [screen(s.x - 0.5, 0, s.z), screen(s.x + 0.5, 0, s.z)]
    const cell = Math.hypot(r[0] - l[0], r[1] - l[1]) // клетка на экране: дальние мельче
    const h = Math.min(s.height, TOP)
    for (let k = 0; k <= (h ? 10 : 0); k++) {
      const up = h ? 0.05 + (h - 0.05) * (k / 10) : 0
      const [px, py] = screen(s.x, up, s.z)
      const d = Math.hypot(px - x, py - y) / cell
      if (d >= near || hidden(new THREE.Vector3(s.x, up, s.z), i)) continue
      near = d
      best = s.sq
    }
  })
  return best
}
