import * as S from './sdf.mjs'
import {FLOOR, arc, gilding, braid, cloak, crown, curl, flower, maiden, palm, pedestal, plait, saw, sleeve} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, max, min, mix, smooth} = S

const WAIST = 5.45
const HY = 7.78

/** Платье: складки растут книзу, спереди гладкое полотнище с вышивкой */
const gown = (x, y, z) => {
  const t = S.clamp((WAIST - y) / (WAIST - FLOOR))
  const X = 0.6 + 0.3 * smooth(0, 0.2, t) + 0.62 * t ** 1.3, Z = 0.5 + 0.24 * smooth(0, 0.2, t) + 0.68 * t ** 1.3
  const a = atan2(x, z), u = a * X * 0.95, half = 0.2 + 0.22 * t
  const panel = smooth(half + 0.1, half, abs(u))
  const p = a * 9 + 0.5 * sin(y * 0.8 + a * 3)
  const main = 1 - (1 - abs(cos(p))) ** 1.6, small = 1 - abs(sin(p * 2 + 0.6))
  const fold = ((0.05 + 0.2 * smooth(0.05, 0.9, t)) * (main - 0.6) - 0.07 * small * small * smooth(0.3, 1, t)) * (1 - panel)
  // гладкое полотнище между двумя плетёными каймами, на нём светится надпись
  const art = panel * (0.05
    + braid(y, abs(u) - half + 0.03, 0.05, 0.05))
  const hem = smooth(1.93, 1.88, y) * (0.03 + braid(u * 0.9, y - 1.68, 0.09, 0.05)) + 0.03 * smooth(0.05, 0.03, abs(y - 1.9))
  const spread = 0.12 * smooth(1.75, 1.4, y)
  const d = (hypot(x / X, z / Z) - 1) * min(X, Z) - fold - art - hem - spread
  return max(d * 0.72, y - WAIST - 0.15, FLOOR - 0.03 - y)
}

const bodice = S.join(
  S.push(S.blend(0.22,
    S.egg(0, 6.35, 0.02, 0.82, 0.72, 0.56), S.egg(0, 5.6, 0, 0.6, 0.6, 0.48),
    S.limb([-0.62, 6.72, 0], [0.62, 6.72, 0], 0.3), S.egg(0, 6.35, 0.28, 0.58, 0.36, 0.34)
  ), (x, y, z) => {
    if (z < 0) return 0
    const X = abs(x), v = y - 5.62 - 0.55 * X
    return 0.045 * smooth(0.07, 0.045, abs(X - 0.1 - (y - 5.4) * 0.22)) + (X < 0.08 + (y - 5.4) * 0.2 ? 0.035 * smooth(0.05, 0.02, abs(((y * 4 + X * 2) % 1) - 0.5) * 0.25) : 0)
      + curl(X - 0.45, y - 6.42, 0.17, 0.045, 0.105) + curl(X - 0.38, y - 6.0, 0.13, 0.045, 0.095, -1) + 0.03 * smooth(0.05, 0.03, abs(v))
  }),
  // высокий ворот с каймой
  S.push(S.limb([0, 6.7, -0.02], [0, 7.3, 0.03], 0.42, 0.27), (x, y, z) => 0.045 * smooth(0.05, 0.03, abs(y - 7.18)) + 0.03 * abs(cos(atan2(x, z) * 9)) * smooth(0.12, 0.08, abs(y - 7.0))),
  S.push(S.ring(0, 6.86, 0.02, 0.56, 0.1, 1.05, 0.85), (x, y, z) => 0.04 * abs(cos(atan2(x, z) * 9))),
  // подвеска
  S.egg(0, 6.55, 0.68, 0.15, 0.19, 0.1), S.push(S.egg(0, 6.55, 0.66, 0.21, 0.25, 0.07), (x, y) => 0.03 * abs(sin(atan2(x, y - 6.55) * 5)))
)

/** Пояс: два плетёных жгута, сзади под плащом не виден, спереди спускается конец с кистью */
const girdle = S.join(
  S.push(S.ring(0, 5.4, 0.02, 0.62, 0.13, 1.05, 0.88), (x, y, z) => braid(atan2(x, z) * 1.3, y - 5.4, 0.06, 0.04)),
  S.push(S.ring(0, 5.18, 0.05, 0.72, 0.09, 1.05, 0.9), (x, y, z) => 0.025 * sin(atan2(x, z) * 26 + y * 22)),
  S.push(S.box(0, 5.32, 0.72, 0.2, 0.2, 0.09, 0.06), (x, y) => 0.04 * smooth(0.13, 0.08, abs(x) + abs(y - 5.32)))
)

const E1 = [0.98, 6.62, 0], E2 = [1.28, 5.62, 0.22], E3 = [0.34, 5.02, 1.12]
const wide = sleeve(E2, E3)
const arms = S.mirror(S.join(
  S.push(S.limb(E1, E2, 0.31, 0.27), (x, y, z) => 0.04 * saw(y * 3.2 + x)),
  // пышное плечо с прорезями
  S.push(S.egg(1.0, 6.62, 0, 0.42, 0.42, 0.44), (x, y, z) => 0.07 * (abs(cos(atan2(z, x - 1.0) * 4)) - 0.5) * smooth(0.05, 0.25, hypot(x - 1, z))),
  S.push(S.ring(1.1, 6.22, 0.06, 0.29, 0.075), (x, y, z) => 0.02 * abs(cos(atan2(z, x - 1.1) * 7))),
  S.push(S.limb([0.8, 5.35, 0.66], E3, 0.17, 0.15), (x, y, z) => 0.02 * sin(x * 38)),
  wide
))
const hands = S.join(palm(0.2, 5.08, 1.3, 0.92, 0, -0.35, 0.12), S.mirror(palm(0.2, 4.98, 1.14, 0.92, 0, -0.35, 0.1)))

const head = maiden(HY, 0.08, 0.94)
/** Волосы убраны назад: пряди сходятся к косе на затылке */
const hair = S.near(0, 7.8, -0.1, 1.1, S.cut(S.push(S.blend(0.14,
  S.egg(0, HY + 0.2, -0.08, 0.55, 0.54, 0.58),
  S.mirror(S.egg(0.36, HY + 0.02, -0.04, 0.2, 0.36, 0.34)),
  S.egg(0, HY - 0.22, -0.42, 0.3, 0.34, 0.26)
), (x, y, z) => {
  const p = atan2(y - HY + 0.5, z + 0.62) * 15 + 0.6 * sin(abs(x) * 7)
  return smooth(0.12, 0.4, hypot(y - HY + 0.5, z + 0.62)) * smooth(0.02, 0.2, abs(x)) * (0.05 * (abs(cos(p)) - 0.55) + 0.014 * sin(p * 5.3))
}), S.egg(0, HY - 0.06, 0.6, 0.38, 0.52, 0.56), 0.05))

/** Плащ затянут в талии и расходится книзу: силуэт песочных часов виден и со спины */
const capeZ = t => mix(0.45, 0.66, smooth(0, 0.08, t)) + 1.05 * smooth(0.24, 0.98, t)
const cape = cloak({
  top: 7.0, bottom: FLOOR + 0.02, folds: 7, thick: 0.085,
  rx: t => mix(0.8, 1.05, smooth(0, 0.06, t)) - 0.27 * smooth(0.08, 0.27, t) + 1.25 * smooth(0.27, 0.95, t), rz: capeZ,
  open: t => mix(1.75, 1.0, smooth(0.05, 0.8, t)), cz: -0.05, sign: {y: 3.55, r: 0.72, art: flower}
})
/** Оплечье из каменных перьев в три ряда */
const plumage = S.near(0, 6.7, 0, 1.7, (x, y, z) => {
  const s = atan2(x, -0.05 - z), a = PI - abs(s)
  const t = S.clamp((7.08 - y) / 1.05)
  const X = mix(0.6, 1.4, t ** 0.6), Z = mix(0.5, 0.98, t ** 0.6)
  const row = (ph, k) => { // k: сколько рядов ниже, у нижних перья длиннее
    const c = s * 4.2 + ph, u = (c - Math.round(c)) / 4.2 * X
    return [u, 6.72 - k * 0.27 - 0.27 * Math.sqrt(max(0, 1 - (u / 0.19) ** 2))]
  }
  let top = -9
  for (let k = 0; k < 3; k++) {
    const [u, tip] = row(k % 2 ? 0.5 : 0, k)
    const h = y - tip
    if (h < 0) continue
    top = max(top, 0.13 - 0.045 * k + 0.05 * smooth(0.12, 0.04, h) + 0.03 * smooth(0.03, 0.012, abs(u)) * smooth(0.05, 0.12, h) - 0.016 * (1 + sin(h * 62 - abs(u) * 60)) * smooth(0.015, 0.04, abs(u)) * smooth(0.03, 0.06, h))
    break
  }
  const low = 6.72 - 0.54 - 0.27 * Math.sqrt(max(0, 1 - (row(0, 2)[0] / 0.19) ** 2))
  const d = abs((hypot(x / X, (z + 0.05) / Z) - 1) * min(X, Z)) - max(top, 0.04)
  return -S.smin(-max(d * 0.65, y - 7.08), -max((low - y) * 0.7, (0.75 + 0.35 * t - a) * 0.6), 0.06)
})
const clasp = S.mirror(S.join(S.egg(0.62, 6.72, 0.62, 0.17, 0.17, 0.12), S.ball(0.62, 6.72, 0.75, 0.08)))
const bun = S.push(S.egg(0, HY - 0.12, -0.6, 0.31, 0.3, 0.2), (x, y) => {
  const u = x, v = y - HY + 0.12, r = hypot(u, v)
  return 0.05 * (1 - 1.8 * abs(sin(r * 14 - atan2(v, u)))) * smooth(0.02, 0.1, r)
})
const TAIL = -0.24 - capeZ((7 - 4.92) / 5.6) // кисть косы лежит на плаще
const tail = S.near(0, 6.3, -1.1, 2.1, S.join(
  bun,
  plait({top: HY - 0.25, bottom: 4.95, turns: 3.2, r: t => mix(0.23, 0.13, t), path: y => [0, -0.05 - capeZ(S.clamp((7 - y) / 5.6)) - 0.16 + 0.35 * smooth(6.9, 7.5, y)]}),
  S.push(S.ball(0, 4.92, TAIL, 0.17), (x, y) => 0.02 * sin(y * 50)),
  S.push(S.limb([0, 4.85, TAIL - 0.02], [0, 4.55, TAIL - 0.14], 0.09, 0.15), (x, y, z) => 0.02 * sin(atan2(x, z - TAIL + 0.07) * 8))
))

const earring = S.mirror(S.join(S.ball(0.5, HY - 0.28, 0.1, 0.045), S.egg(0.5, HY - 0.42, 0.1, 0.06, 0.1, 0.06)))

/** Лучи короны расходятся наружу: сверху ферзь похож на звезду */
const CY = 8.28, RAYS = 8
const rays = S.near(0, CY + 0.9, 0, 1.9, (x, y, z) => {
  const Z = z + 0.02, step = (2 * PI) / RAYS, a = atan2(x, Z), b = a - Math.round(a / step) * step, r = hypot(x, Z)
  const u = sin(b) * r, v = cos(b) * r
  return min(S.limb([0, CY + 0.05, 0.6], [0, CY + 1.4, 1.12], 0.17, 0.07)(u, y, v), S.ball(0, CY + 1.5, 1.16, 0.17)(u, y, v)) * 0.85
})

const diadem = crown({CY, R: 0.56, N: 8, h: 0.7, low: 0.7})

const figure = S.join(
  earring,
  gown, S.near(0, 6.2, 0, 1.6, bodice), S.near(0, 5.3, 0, 1.1, girdle), S.near(0, 5.6, 0.4, 2.2, arms), hands,
  cape, plumage, clasp, tail, head, hair, diadem, rays
)

export default {
  name: 'q',
  metal: S.join(gilding(), cape.gilt, diadem, rays, S.near(0, 5.3, 0, 1.1, girdle), clasp, earring, S.both(gown, (x, y) => y - 1.93)),
  arm: {tool: hands, limb: arms, from: E1, grow: [0.45, 1.3]},
  clay: S.join(pedestal(), S.rough(figure, (x, y, z) => 0.016 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 10.3, 2.7], triangles: 240000, far: 24000,
  glow: {
    gems: [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * PI / 4; return {at: [sin(a) * 1.16, CY + 1.5, cos(a) * 1.16 - 0.02], r: 0.23} }), // на концах лучей
      {at: [0, 6.55, 2], dir: [0, 0, 1], r: 0.17}, {at: [0, 5.32, 2], dir: [0, 0, 1], r: 0.13}, {at: [0, 3.55, -4], dir: [0, 0, -1], r: 0.22},
      ...[-1, 1].map(s => ({at: [s * 0.62, 6.72, 2], dir: [0, 0, 1], r: 0.13}))
    ],
    strips: [
      {line: t => [0, mix(2.2, 4.55, t), 4], dir: () => [0, 0, 1], across: () => [1, 0, 0], width: 0.42},
      arc({y: 2.24, from: -1.75, to: 1.75, back: true, width: 0.5})
    ]
  }
}
