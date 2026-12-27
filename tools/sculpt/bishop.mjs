import * as S from './sdf.mjs'
import {FLOOR, circle, gilding, braid, cloak, curl, face, fist, palm, pedestal, sleeve, whiskers} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, max, min, mix, smooth} = S

const HY = 7.3
const other = f => (x, y, z) => f(-x, y, z)

/** Знак: язык пламени в двойном круге, радиус 1 */
const flame = (u, v) => {
  const r = hypot(u, v), on = d => smooth(0.05, -0.04, d)
  // язык: круглый низ, вытянутый изогнутый верх
  const drop = (x, y, w, h) => { const c = x - 0.35 * w * sin(max(0, y) / h * 4); return y < 0 ? hypot(c, y) - w : max(abs(c) - w * max(0, 1 - y / h) ** 0.8, y - h) }
  const big = drop(u, v + 0.24, 0.29, 0.86), hole = drop(u, v + 0.3, 0.1, 0.34)
  const side = drop(abs(u) - 0.43, v + 0.2, 0.11, 0.42)
  return max(on(max(big, -hole)), on(side), smooth(0.07, 0.04, abs(r - 0.92)), smooth(0.045, 0.02, abs(r - 0.77)))
}

/** Ряса: крупные мягкие складки */
const robe = (x, y, z) => {
  const t = S.clamp((6.9 - y) / (6.9 - FLOOR))
  const X = mix(0.7, 1.1, t ** 1.2), Z = mix(0.52, 0.98, t ** 1.2), a = atan2(x, z)
  const p = a * 6 + 0.4 * sin(y * 0.7 + a * 2)
  const amp = 0.02 + 0.2 * smooth(0.25, 0.95, t)
  const fold = amp * (1 - (1 - abs(cos(p))) ** 1.6 - 0.6) + 0.05 * S.noise(a * 9, y * 1.2, 2) * t
  const hem = 0.04 * smooth(1.82, 1.76, y) + 0.04 * smooth(0.06, 0.03, abs(y - 1.98))
  return max(((hypot(x / X, z / Z) - 1) * min(X, Z) - fold - hem - 0.12 * smooth(1.75, 1.4, y)) * 0.72, y - 6.9, FLOOR - 0.03 - y)
}
/** Две ленты столы, по ним идут светящиеся руны */
const stole = (x, y, z) => {
  const t = S.clamp((6.6 - y) / 4.4), X = abs(x), mid = 0.36 + 0.12 * t, u = X - mid
  const front = mix(0.7, 1.02, t ** 1.2) + 0.1 - X * X * mix(0.35, 0.12, t)
  const low = 2.25
  const edge = max(abs(u) - 0.21, low - y)
  const trim = 0.045 * smooth(-0.07, -0.045, edge) + 0.05 * smooth(0.05, 0.03, abs(y - 2.66))
  const fringe = y < 2.6 ? 0.04 * sin(u * 42) : 0
  return max((abs(z - front + 0.15) - 0.22 - trim - fringe) * 0.75, edge * 0.9, y - 6.12)
}
const rope = S.join(
  S.push(S.ring(0, 4.95, 0.02, 0.98, 0.11, 1.0, 0.86), (x, y, z) => 0.035 * sin(atan2(x, z) * 22 + (y - 4.95) * 16)),
  S.push(S.limb([0, 4.95, 0.96], [0.03, 3.5, 1.1], 0.085), (x, y) => 0.03 * sin(y * 20 + x * 16)), S.ball(0, 4.95, 0.98, 0.17), S.ball(0.03, 3.42, 1.12, 0.14),
  S.push(S.limb([0.03, 3.36, 1.13], [0.03, 3.02, 1.17], 0.1, 0.17), (x, y, z) => 0.03 * sin(atan2(x, z - 1.15) * 7))
)

/** Плащ узкий и прямой: слон стоит столбиком, а не колоколом */
const capeZ = t => mix(0.5, 0.76, smooth(0, 0.08, t)) + 0.5 * smooth(0.05, 1, t)
const cope = cloak({
  top: 6.75, bottom: FLOOR + 0.02, folds: 5, thick: 0.1,
  rx: t => mix(0.85, 1.14, smooth(0, 0.08, t)) + 0.22 * smooth(0.3, 0.95, t), rz: capeZ,
  open: t => mix(1.6, 1.05, smooth(0.05, 0.8, t)), cz: -0.05, sign: {y: 3.75, r: 0.85, art: flame}
})
const cowlHem = s => 5.98 - 0.55 * smooth(0.9, 0, abs(s)) + 0.14 * smooth(1.6, 0.6, PI - abs(s))
/** Капюшон, откинутый на плечи: мягкие валики вокруг шеи и острый угол на спине */
const cowl = S.near(0, 6.6, -0.1, 1.9, (x, y, z) => {
  const s = atan2(x, -0.05 - z), a = PI - abs(s)
  const t = S.clamp((6.95 - y) / 1.1)
  const X = mix(0.6, 1.3, t ** 0.6), Z = mix(0.5, 1.06, t ** 0.6)
  const hem = cowlHem(s)
  const e = y - hem
  const fold = 0.035 * sin(abs(s) * 6 + y * 1.5) * smooth(0.25, 0.6, e)
  const trim = 0.05 * smooth(0.3, 0.27, e) + braid(s * 1.35, e - 0.155, 0.07, 0.05) + 0.035 * smooth(0.05, 0.03, e)
  const d = abs((hypot(x / X, (z + 0.05) / Z) - 1) * min(X, Z)) - 0.11 - fold - trim
  return -S.smin(-max(d * 0.65, y - 6.95), -max(-e * 0.7, (0.25 + 0.25 * t - a) * 0.6), 0.08)
})
const roll = S.near(0, 6.95, 0, 1.1, S.push(S.ring(0, 6.93, -0.04, 0.55, 0.2, 1.08, 0.92), (x, y, z) => 0.05 * sin(atan2(x, z) * 5 + y * 13)))

const head = S.near(0, HY, 0, 1.1, S.cut(S.join(face(HY, 0.12, 0.95, 1, 1), whiskers(HY + 0.02, 0.1, 0.35)), S.egg(0, HY - 0.36, 0.9, 0.12, 0.022, 0.1), 0.02))
const hair = S.near(0, 7.2, -0.2, 1.3, S.cut(S.push(S.blend(0.15, S.egg(0, HY + 0.16, -0.12, 0.56, 0.52, 0.56), S.mirror(S.limb([0.46, HY + 0.1, -0.08], [0.6, HY - 0.6, -0.12], 0.15, 0.2)), S.limb([0, HY, -0.4], [0, HY - 0.6, -0.45], 0.36, 0.36)),
  (x, y, z) => 0.045 * (1.3 - 2.2 * abs(sin(atan2(x, z) * 8 + 0.9 * sin(y * 2.6))) ** 0.8)), S.egg(0, HY - 0.15, 0.64, 0.49, 0.84, 0.58), 0.08))

/** Митра: два острых лепестка с расщелиной, посередине полоса с камнями */
const M0 = HY + 0.36
const mitre1 = S.near(0, 8.4, 0, 1.3, (x, y, z) => {
  const v = (y - M0) / 1.78, Z = z + 0.02, X = abs(x)
  const w = v < 0.42 ? mix(0.56, 0.7, smooth(-0.05, 0.42, v)) : 0.7 * max(0, 1 - ((v - 0.42) / 0.58) ** 1.7)
  const edge = (w - X) * (v > 0.42 ? 0.72 : 1)
  const gapW = 0.36 * smooth(0.36, 1, v) + 0.02
  const band = smooth(0.17, 0.15, v)
  const gem = (V, r) => { const q = hypot(x, y - V); return 0.1 * smooth(r, r * 0.55, q) + 0.05 * smooth(0.035, 0.02, abs(q - r - 0.03)) }
  const strip = smooth(0.15, 0.13, X)
  const art = v < 0.2
    ? 0.05 * band + braid(atan2(x, Z) * 0.9, y - M0 - 0.15, 0.07, 0.045)
    : 0.05 * strip + gem(M0 + 0.62, 0.085) + gem(M0 + 1.0, 0.07) + gem(M0 + 1.34, 0.05) + 0.055 * smooth(0.13, 0.1, edge) + curl(X - 0.36, y - M0 - 0.62, 0.17, 0.05, 0.11) + curl(X - 0.29, y - M0 - 0.98, 0.12, 0.05, 0.1, -1)
  const D = mix(0.62, 0.5, S.clamp(v)), W = v < 0.42 ? w : 0.72
  const q = (((X / W) ** 2.3 + (abs(Z) / D) ** 2.3) ** (1 / 2.3) - 1) * D
  const body = max((q - art) * 0.65, (X - w) * 0.55, M0 - 0.02 - y, y - M0 - 1.76)
  return min(-S.smin(-body, max(abs(Z) - gapW, M0 + 0.62 - y), 0.04), hypot(x, y - M0 - 1.78, abs(Z) - 0.42) - 0.085)
})
/** Митра крупная и высокая: главный признак слона издали */
const mitre = (x, y, z) => mitre1(x / 1.28, M0 + (y - M0) / 1.42, z / 1.2) * 1.2
/** Кайма, полоса и обод митры */
const mitreTrim = (x, y, z) => {
  const X = abs(x) / 1.28, v = (y - M0) / 1.42 / 1.78
  if (v < -0.05 || v > 1.1) return 1
  const w = v < 0.42 ? mix(0.56, 0.7, smooth(-0.05, 0.42, v)) : 0.7 * max(0, 1 - ((v - 0.42) / 0.58) ** 1.7)
  return max(min((v - 0.16) * 2, X - 0.13, v > 0.16 ? (w - X) * (v > 0.42 ? 0.72 : 1) - 0.12 : 1), mitre(x, y, z) - 0.02)
}
/** Ленты митры, спадают на спину */
const lappets = S.near(0, 6.6, -1, 1.6, (x, y, z) => {
  const X = abs(x), t = S.clamp((7.75 - y) / 2.4)
  const u = X - 0.17 - 0.12 * t, back = -(0.27 + mix(0.5, 1.06, S.clamp((6.95 - y) / 1.1) ** 0.6) - 0.1 * smooth(7.1, 7.6, y))
  const edge = max(abs(u) - 0.115 - 0.03 * t, 5.4 - y)
  const art = 0.04 * smooth(-0.05, -0.03, edge) + (y < 5.65 ? 0.03 * sin(u * 50) : 0.04 * smooth(0.055, 0.025, abs(u) + abs(((y * 3) % 1) - 0.5) * 0.2))
  return max((abs(z - back) - 0.055 - art) * 0.65, edge * 0.8, y - 7.75)
})

const SX = 1.32, SZ = 0.98 // посох
const E1 = [1.0, 6.4, 0], E2 = [1.42, 5.45, 0.05], E3 = [SX, 5.4, SZ - 0.2]
const F2 = [1.3, 5.4, 0.25], F3 = [0.72, 5.2, 1.12]
const armStaff = other(S.join(S.limb(E1, E2, 0.34, 0.3), sleeve(E2, E3, {drop: 1.2, r0: 0.33, r1: 0.3}), fist([SX, 5.45, SZ], 0.25, 0.75)))
const armBook = S.join(S.limb(E1, F2, 0.34, 0.3), sleeve(F2, F3, {drop: 1.3, r0: 0.33, r1: 0.29}), palm(0.56, 5.06, 1.3, 0.95, 0.1, -0.5, 0.05))
/** Книга в переплёте с уголками и застёжкой */
const book = S.at((x, y, z) => {
  const cover = S.box(0, 0, 0, 0.42, 0.54, 0.17, 0.04)(x, y, z), pages = S.box(0.03, 0, 0, 0.4, 0.49, 0.11, 0.02)(x, y, z)
  const groove = max(cover, -max(abs(z) - 0.1, -0.33 - x))
  const X = abs(x), Y = abs(y)
  const art = z > 0 ? 0.045 * smooth(0.02, -0.02, 0.74 - X - Y) + 0.05 * smooth(0.05, 0.03, abs(hypot(x, y) - 0.2)) + 0.06 * smooth(0.1, 0.05, hypot(x, y)) + 0.035 * smooth(0.05, 0.03, abs(max(X + 0.12, Y) - 0.44)) : 0
  return min(groove - art, pages, S.box(0.4, 0.2, 0, 0.05, 0.06, 0.19, 0.02)(x, y, z), S.box(0.4, -0.2, 0, 0.05, 0.06, 0.19, 0.02)(x, y, z)) * 0.9
}, 0.55, 5.62, 1.16, -0.2, 0.2, -0.12)

/** Посох с завитком и камнем внутри */
const staff = (() => {
  const cx = -SX + 0.02, cy = 8.35, pts = []
  for (let i = 0; i <= 20; i++) { const k = i / 20, a = PI * 1.12 - k * PI * 3.1, r = mix(0.5, 0.2, k); pts.push([cx + 0.1 + cos(a) * r, cy + sin(a) * r, SZ, mix(0.115, 0.07, k)]) }
  const spiral = []
  for (let i = 0; i < 20; i++) spiral.push(S.limb(pts[i].slice(0, 3), pts[i + 1].slice(0, 3), pts[i][3], pts[i + 1][3]))
  const x0 = -SX, knob = (y, r) => S.push(S.egg(x0, y, SZ, r, r * 0.8, r), (x, _, z) => 0.03 * abs(cos(atan2(x - x0, z - SZ) * 3)))
  const buds = [0.1, 0.3, 0.5, 0.7, 0.9].map(k => { const a = PI * 1.12 - k * 0.45 * PI * 3.1, r = mix(0.5, 0.2, k * 0.45) + 0.13; return S.ball(cx + 0.1 + cos(a) * r, cy + sin(a) * r, SZ, 0.085) })
  return S.join(
    S.near(x0, 8.3, SZ, 0.9, S.join(S.blend(0.03, ...spiral), ...buds, S.ball(cx + 0.1, cy, SZ, 0.13))),
    S.push(S.limb([x0, FLOOR + 0.05, SZ], [x0, 8.0, SZ], 0.105), (x, y, z) => 0.02 * sin(atan2(x - x0, z - SZ) * 2 + y * 9)),
    knob(7.75, 0.21), knob(7.5, 0.15), knob(6.3, 0.16), knob(FLOOR + 0.12, 0.17)
  )
})()

const figure = S.join(
  robe, S.near(0, 4.4, 0.9, 2.6, stole), S.near(0, 4.3, 0.4, 1.7, rope), cope, cowl, roll,
  S.near(-1.1, 5.4, 0.3, 1.9, armStaff), S.near(0.9, 5.4, 0.5, 1.9, armBook), S.near(0.55, 5.62, 1.16, 0.8, book), staff, head, hair, mitre, lappets
)

export default {
  name: 'b',
  metal: S.join(gilding(), cope.gilt, mitreTrim, staff, S.both(cowl, (x, y, z) => y - cowlHem(atan2(x, -0.05 - z)) - 0.27)),
  arm: {tool: staff, limb: armStaff, from: E1, grow: [0.3, 1.1]},
  clay: S.join(pedestal(), S.rough(figure, (x, y, z) => 0.018 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 10.6, 2.7], triangles: 240000, far: 24000,
  glow: {
    gems: [
      ...[-1, 1].flatMap(s => [[0.62, 0.17], [1.0, 0.14], [1.34, 0.11]].map(([v, r]) => ({at: [0, M0 + v * 1.42, s * 2], dir: [0, 0, s], r}))),
      {at: [-SX + 0.12, 8.35, SZ], r: 0.24, arm: 1}, {at: [0.55, 5.62, 3], dir: [0, 0, 1], r: 0.13}, {at: [0, 3.6, -4], dir: [0, 0, -1], r: 0.2}
    ],
    strips: [
      ...[-1, 1].map(s => ({line: t => { const y = mix(2.75, 4.7, t); return [s * (0.36 + 0.12 * S.clamp((6.6 - y) / 4.4)), y, 4] }, dir: () => [0, 0, 1], across: () => [1, 0, 0], width: 0.36, shift: s * 3})),
      circle({y: 3.75, r: 1.0, width: 0.36})
    ]
  }
}
