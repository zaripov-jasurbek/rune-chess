import * as S from './sdf.mjs'
import {FLOOR, arc, gilding, pedestal} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, floor, max, min, mix, smooth} = S

const TOP = 6.55 // пол площадки
const R0 = y => 1.4 + 0.42 * S.clamp((3.2 - y) / 1.8) ** 1.6 // стена расширяется к подножию
const rnd = (a, b) => { const n = sin(a * 127.1 + b * 311.7) * 43758.5453; return n - floor(n) }

/** Кладка: ряды камней со сдвигом, каждый камень своей высоты, местами выбоины */
const masonry = (a, y, R, h = 0.37, n = 13) => {
  const row = floor(y / h), v = y / h - row
  const c = (a / (2 * PI)) * n + (row % 2) * 0.5 + rnd(row, 3) * 0.25, i = floor(c), u = c - i
  const id = ((i % n) + n) % n
  const e = min(min(u, 1 - u) * ((2 * PI * R) / n), min(v, 1 - v) * h)
  return -0.075 * smooth(0.075, 0.01, e) + 0.07 * (rnd(id, row) - 0.5) - (rnd(id + 9, row) > 0.9 ? 0.06 : 0) - 0.05 * smooth(0.1, 0.3, S.noise(a * 7, y * 5, id)) * smooth(0.13, 0.04, e) + 0.03 * S.noise(a * 14, y * 9, 2)
}

const wall = (x, y, z) => {
  const a = atan2(x, z), R = R0(y)
  const belt = 0.09 * smooth(0.11, 0.07, abs(y - 3.55)) // тяга между ярусами
  const m = masonry(a, y - 0.02, R) * (1 - smooth(0.16, 0.12, abs(y - 3.55)))
  return max((hypot(x, z) - R - m - belt - 0.05 * smooth(0.075, 0.055, abs(y - 3.55)) * smooth(0.25, 0.4, abs(sin(a * 14)))) * 0.8, y - 5.9, FLOOR - 0.05 - y)
}

/** Контрфорсы наискосок: два уступа со скатами */
const buttress = (x, y, z) => {
  const X = abs(x), Z = abs(z), u = (X - Z) * 0.7071, r = (X + Z) * 0.7071
  const out = y < 3.0 ? 2.12 : y < 3.3 ? mix(2.12, 1.78, (y - 3.0) / 0.3) : y < 4.7 ? 1.78 : mix(1.78, 1.3, S.clamp((y - 4.7) / 0.45))
  const row = floor(y / 0.42), e = abs(y / 0.42 - row - 0.5) * 0.42
  const g = 0.05 * smooth(0.15, 0.2, e) - 0.04 * (rnd(row, X > 0 && x > 0 ? 1 : 2) - 0.5)
  return max((abs(u) - 0.27 + g) * 0.8, (r - out + g) * 0.75, 0.9 - r, FLOOR - 0.05 - y, y - 5.2)
}

/** Навесной пояс: кронштейны, между ними арки */
const N = 16
const corbels = (x, y, z) => {
  const a = atan2(x, z), r = hypot(x, z), st = (2 * PI) / N
  const b = a - Math.round(a / st) * st, w = st * 1.75
  const u = abs(b) * 1.75 // 0 на оси кронштейна
  const arch = min(hypot(w / 2 - u, max(0, y - 5.72)) - 0.2, 0) // <0 внутри проёма арки
  const reach = 1.35 + 0.55 * smooth(5.05, 5.75, y) - 0.05 * smooth(0.05, 0.02, abs(((y * 3.4) % 1) - 0.5) * 0.29)
  return max((r - reach) * 0.65, 1.2 - r, -arch * 0.9 + (arch < 0 ? 0 : -1), 5.0 - y, y - 6.05)
}
const parapet = (x, y, z) => {
  const a = atan2(x, z), r = hypot(x, z)
  const rim = 0.07 * smooth(0.1, 0.06, abs(y - 6.08)) + 0.06 * smooth(0.08, 0.05, abs(y - 6.78))
  const M = 8, st = (2 * PI) / M, k = Math.round(a / st), b = abs(a - k * st) * 1.8
  const worn = 0.09 * rnd(k + 20, 4) // зубцы чуть разной высоты
  const cap = smooth(0.17, 0.13, abs(y - 7.5 + worn)) * 0.05
  const m = masonry(a, y + 0.1, 1.95, 0.37, 16) * smooth(6.16, 6.24, y) * (1 - cap * 18)
  const slope = (abs(r - 1.76)) * 0.35
  const merlon = max(b - 0.46 - cap, y - 7.62 + worn + slope)
  const body = max((abs(r - 1.76) - 0.2 - rim - m * 0.7 - cap) * 0.85, 5.95 - y, min(y - 6.72, merlon * 0.9))
  const slit = max(b - 0.055, abs(y - 7.14) - 0.2)
  return -S.smin(-body, slit, 0.03)
}
/** Верхняя площадка: плиты и люк с кольцом */
const deck = S.join(
  S.push(S.cyl(0, 0, 5.6, TOP, 1.75, 0.03), (x, y, z) => {
    const g = 0.42, i = floor(x / g + 0.5), u = abs(x / g + 0.5 - i - 0.5) * g, v = z / g + (i % 2) * 0.5, j = floor(v), w = abs(v - j - 0.5) * g
    return y > TOP - 0.2 ? -0.06 * smooth(0.15, 0.2, max(u, w)) + 0.05 * (rnd(i, j) - 0.5) : 0
  }),
  S.push(S.box(0, TOP, 0, 0.52, 0.12, 0.52, 0.04), (x, y, z) => -0.05 * smooth(0.05, 0.02, abs(((x * 4 + 0.5) % 1 + 1) % 1 - 0.5) * 0.25) + 0.05 * smooth(0.09, 0.06, abs(abs(z) - 0.3))),
  S.at(S.ring(0, 0, 0, 0.13, 0.045), 0, TOP + 0.16, 0.1, 0.25)
)

/** Арка в плоскости: <0 внутри проёма шириной 2w, от y0, пята арки y1 */
const arch = (u, y, w, y0, y1) => max(y > y1 ? hypot(u, (y - y1) * 0.85) - w : abs(u) - w, y0 - y)

/** Ворота: ступени, тёсаный портал, опускная решётка */
const gate = S.near(0, 2.8, 1.6, 1.9, (() => {
  const w = 0.56, y0 = FLOOR + 0.25, y1 = 2.75
  const portal = (x, y, z) => {
    const d = arch(x, y, w, y0 - 2, y1)
    const a = y > y1 ? atan2(x, y - y1) * 0.8 : 0, seam = y > y1 ? abs(((a * 3.6 + 0.5) % 1 + 1) % 1 - 0.5) * 0.28 : abs((((y - y1) / 0.36) % 1 + 1) % 1 - 0.5) * 0.36
    const g = 0.05 * smooth(0.05, 0.02, y > y1 ? 0.14 - seam : 0.18 - seam)
    const key = max(abs(x) - 0.13 - (y - 3.4) * 0.12, abs(y - 3.55) - 0.24, z - 2.06)
    return min(max((abs(d - 0.15) - 0.15) * 0.9, z - 1.92 + g, 1.1 - z, FLOOR - 0.05 - y, d - 0.3 + g), key)
  }
  const bars = (x, y, z) => {
    const u = abs((((x + 0.14) / 0.28) % 1 + 1) % 1 - 0.5) * 0.28, v = abs(((y / 0.32) % 1 + 1) % 1 - 0.5) * 0.32
    const rod = min(hypot(0.14 - u, z - 1.56) - 0.05, hypot(0.16 - v, z - 1.52) - 0.05)
    const nail = hypot(0.14 - u, 0.16 - v, z - 1.6) - 0.068
    return max(min(rod, nail) * 0.9, arch(x, y, w + 0.05, y0 + 0.12, y1))
  }
  const steps = S.join(S.box(0, FLOOR + 0.05, 1.9, 0.78, 0.09, 0.4, 0.04), S.box(0, FLOOR + 0.17, 1.72, 0.66, 0.1, 0.36, 0.04))
  const door = S.push(S.box(0, 2.4, 1.33, 0.6, 1.2, 0.08, 0.02), (x, y) => -0.05 * smooth(0.035, 0.01, abs(((x * 4.4 + 0.5) % 1 + 1) % 1 - 0.5) / 4.4) + 0.012 * sin(x * 60 + 2 * sin(y * 4)) + 0.05 * smooth(0.08, 0.06, min(abs(y - 2.05), abs(y - 2.85))))
  const torch = S.mirror(S.join(S.limb([0.98, 2.75, 1.35], [0.98, 2.95, 1.62], 0.05), S.push(S.limb([0.98, 2.7, 1.62], [0.98, 3.2, 1.66], 0.055, 0.12), (x, y) => 0.025 * smooth(0.04, 0.02, abs(y - 3.12)) + 0.02 * smooth(0.04, 0.02, abs(y - 2.9))),
    S.push(S.blend(0.05, S.egg(0.98, 3.36, 1.67, 0.12, 0.17, 0.12), S.limb([0.98, 3.42, 1.67], [1.02, 3.72, 1.66], 0.08, 0.015)), (x, y, z) => 0.025 * sin(atan2(x - 0.98, z - 1.67) * 5 + y * 9))))
  return S.join(portal, bars, steps, door, torch)
})())
const gateHole = (x, y, z) => max(arch(x, y, 0.56, FLOOR + 0.2, 2.75), 1.25 - z, z - 2.3)
/** Щит с башней над воротами */
const shield = S.near(0, 4.55, 1.45, 0.9, S.push((x, y, z) => {
  const v = y - 4.55, half = 0.44 * Math.sqrt(S.clamp(1 - max(0, -v - 0.05) / 0.62))
  return max((abs(x) - half) * 0.7, v - 0.42, -0.68 - v, abs(z - 1.42 + x * x * 0.3) - 0.14)
}, (x, y, z) => {
  const v = y - 4.55, X = abs(x), half = 0.44 * Math.sqrt(S.clamp(1 - max(0, -v - 0.05) / 0.62))
  const edge = max(X - half, v - 0.42)
  const tower = max(X - 0.15 - 0.05 * (v > 0.1 ? 1 : 0), v - 0.24, -0.3 - v), notch = max(abs(X - 0.075) - 0.028, 0.14 - v)
  return 0.05 * smooth(-0.1, -0.07, edge) + 0.055 * smooth(0.02, -0.02, max(tower, -notch, -max(X - 0.05, v + 0.12)))
}))

/** Окно сзади: ниша с каймой, решётка из двух арочек, подоконник на кронштейнах */
const backWindow = S.near(0, 4.6, -1.4, 1.1, (x, y, z) => {
  const d = arch(x, y, 0.36, 4.0, 4.8), Z = -z
  const g = 0.04 * smooth(0.05, 0.02, abs(((y * 3) % 1) - 0.5) * 0.33)
  const frame = max((abs(d - 0.12) - 0.12) * 0.9, Z - 1.6 + g, 1.0 - Z, 3.95 - y)
  const mull = max(min(abs(x) - 0.055, abs(hypot(abs(x) - 0.18, y - 4.78) - 0.18) - 0.045, abs(hypot(x, y - 5.0) - 0.1) - 0.04), abs(Z - 1.38) - 0.09, d)
  const lattice = max(abs(Z - 1.24) - 0.05, d)
  const sill = min(S.box(0, 3.93, -1.5, 0.6, 0.09, 0.22, 0.04)(x, y, z), S.mirror(S.limb([0.4, 3.85, -1.5], [0.4, 3.62, -1.35], 0.11, 0.07))(x, y, z))
  return min(frame, mull, lattice, sill)
})
const backHole = (x, y, z) => max(arch(x, y, 0.36, 4.0, 4.8), 1.0 + z)

/** Знамя под окном: ткань с ключом, внизу бахрома */
const banner = S.near(0, 2.7, -1.7, 1.4, (x, y, z) => {
  const t = S.clamp((3.62 - y) / 1.75), back = R0(y) + 0.16 + 0.07 * cos(x * 7 + t) * t
  const X = abs(x), low = 1.95 + (0.42 - X) * -0.55 + 0.18
  const edge = max(X - 0.44, low - y)
  const v = y - 2.95, key = min(abs(hypot(x, v - 0.22) - 0.13) - 0.045, max(X - 0.05, abs(v + 0.15) - 0.28), max(abs(x - 0.09) - 0.1, abs(abs(v + 0.32) - 0.075) - 0.035))
  const art = 0.06 * smooth(0.025, -0.02, key) + 0.045 * smooth(-0.12, -0.08, edge) + 0.04 * smooth(0.03, 0.01, abs(edge + 0.17))
  const cloth = max((abs(hypot(x * 0.9, z) - back) - 0.055 - art) * 0.75, edge * 0.85, y - 3.62, z)
  return min(cloth, S.limb([-0.55, 3.62, -1.6], [0.55, 3.62, -1.6], 0.07)(x, y, z), S.mirror(S.ball(0.58, 3.62, -1.6, 0.105))(x, y, z))
})

/** Бойницы по бокам в крестовых рамках */
const loops = [1, -1].map(s => ({
  frame: (x, y, z) => max(max(abs(z) - 0.24, abs(y - 4.55) - 0.55, abs(z) + abs(y - 4.55) - 0.68), s * x - 1.56, 1.2 - s * x),
  hole: (x, y, z) => max(min(max(abs(z) - 0.075, abs(y - 4.55) - 0.4), max(abs(z) - 0.16, abs(y - 4.62) - 0.07)), 1.1 - s * x)
}))
/** Плющ: стебли ползут по стене, вдоль них листья */
const ivy = (seed, a0, y1, sway) => (x, y, z) => {
  if (y < FLOOR - 0.1 || y > y1 + 0.3) return 0.5
  const a = atan2(x, z), r = hypot(x, z), R = R0(y) + 0.05
  const path = a0 + sway * sin(y * 1.7 + seed) + 0.1 * sin(y * 4.1 + seed * 2)
  let da = a - path; da -= Math.round(da / (2 * PI)) * 2 * PI
  const u = da * R, w = r - R
  const stem = max(hypot(u, w) - 0.06, y - y1)
  // листья в шахматном порядке по обе стороны стебля
  let leaf = 1
  for (const side of [-1, 1]) {
    const c = y / 0.34 + (side > 0 ? 0.5 : 0) + seed, i = Math.round(c), v = (c - i) * 0.34, size = 0.2 + 0.06 * rnd(i, seed)
    if ((i - seed) * 0.34 > y1) continue
    const p = u * side - 0.17, h = hypot(p, v)
    const lobes = size * (0.75 + 0.25 * cos(atan2(v, p) * 3))
    leaf = min(leaf, max((h - lobes) * 0.7, abs(w - 0.06 - (size - h) * 0.25) - 0.045))
  }
  return min(stem, leaf) * 0.8
}

const holes = S.join(gateHole, backHole, loops[0].hole, loops[1].hole)
const figure = S.join(
  S.cut(S.join(wall, S.near(0, 3.3, 0, 3, buttress)), holes, 0.03), gate, shield, S.near(0, 5.6, 0, 2.1, corbels), S.near(0, 6.7, 0, 2.3, parapet), deck,
  backWindow, banner, ...loops.map(l => S.cut(l.frame, l.hole, 0.03)),
  ivy(1, 1.15, 4.9, 0.16), ivy(4, -1.95, 5.3, 0.14), ivy(7, 2.45, 3.4, 0.1)
)

/** Пояса башни, верх зубцов, решётка ворот, щит и светильники */
const bands = (x, y, z) => min(abs(y - 6.08) - 0.09, abs(y - 6.78) - 0.07, abs(y - 3.55) - 0.1, max(7.37 - y, abs(hypot(x, z) - 1.76) - 0.4))
const grille = (x, y, z) => max(abs(x) - 0.5, 1.45 - z, z - 1.72, y - 3.25, 1.7 - y)
const lamps = S.mirror(S.limb([0.98, 2.7, 1.62], [0.98, 3.2, 1.66], 0.08, 0.15))

export default {
  name: 'r',
  metal: S.join(gilding(), S.both(bands, (x, y, z) => 1.36 - hypot(x, z)), grille, shield, lamps),
  clay: S.join(pedestal(), S.rough(figure, (x, y, z) => 0.03 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 7.9, 2.7], triangles: 160000,
  glow: {
    gems: [...[-1, 1].map(s => ({at: [s * 0.98, 3.42, 1.67], r: 0.17})), {at: [0, 3.55, 4], dir: [0, 0, 1], r: 0.13}], // факелы и замковый камень
    strips: [arc({y: 6.44, from: 0, to: 2 * PI, width: 0.46})],
    // свет изнутри: окно сзади, ворота, бойницы
    panes: [
      {c: [0, 4.6, -1.31], u: [0.38, 0, 0], v: [0, 0.6, 0], lit: 0.75}, {c: [0, 2.5, 1.44], u: [-0.58, 0, 0], v: [0, 0.9, 0], lit: 0.4},
      ...[-1, 1].map(s => ({c: [s * 1.2, 4.55, 0], u: [0, 0, s * 0.17], v: [0, 0.42, 0], lit: 0.9}))
    ]
  }
}
