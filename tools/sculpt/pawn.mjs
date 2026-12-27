import * as S from './sdf.mjs'
import {FLOOR, arc, gilding, cloak, fist, pauldron, pedestal, saw} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, max, min, mix, smooth} = S
const other = f => (x, y, z) => f(-x, y, z)

// Воин припал на правое колено: щит перед собой, меч остриём в камень
export const RADIUS = 2.2
const HIP = 2.75

const plateLimb = (a, b, r1, r2, n, k = 0.07) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
  return S.push(S.limb(a, b, r1, r2), (x, y, z) => k * saw(S.clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / q) * n))
}
const cop = (x, y, z) => S.push(S.blend(0.06, S.egg(x, y, z, 0.35, 0.36, 0.33), S.egg(x, y, z + 0.2, 0.1, 0.32, 0.2)), (X, Y) => 0.05 * smooth(0.06, 0.03, abs(abs(Y - y) - 0.2)))
const legs = S.join(
  // левая нога согнута, стопа на камне
  plateLimb([0.42, HIP, -0.15], [0.72, 2.95, 0.95], 0.45, 0.36, 3), cop(0.74, 2.95, 1.06),
  S.push(S.limb([0.74, 2.75, 0.98], [0.78, 1.7, 0.92], 0.32, 0.24), (x, y, z) => 0.05 * smooth(0.07, 0.03, abs(x - 0.76)) * (z > 0.9 ? 1 : 0) + 0.05 * smooth(0.07, 0.045, abs(y - 1.95))),
  S.push(S.blend(0.12, S.limb([0.78, 1.6, 1.0], [0.84, 1.54, 1.5], 0.24, 0.15), S.ball(0.78, 1.65, 0.88, 0.25)), (x, y, z) => 0.06 * saw(z * 5)),
  // правая: колено на земле, голень назад
  plateLimb([-0.42, HIP, -0.2], [-0.72, 1.8, 0.45], 0.46, 0.36, 3), cop(-0.72, 1.76, 0.5),
  plateLimb([-0.72, 1.72, 0.35], [-0.66, 1.68, -0.95], 0.3, 0.24, 3), S.limb([-0.66, 1.68, -0.98], [-0.64, 1.62, -1.35], 0.24, 0.16)
)
const skirt = (x, y, z) => {
  const t = S.clamp((3.45 - y) / 1.0), X = mix(0.66, 0.98, t), Z = mix(0.52, 0.8, t), a = atan2(x, z + 0.15), R = (X + Z) / 2
  const c = (a / (2 * PI)) * 9 + 0.5, u = abs(c - Math.round(c)) * 2 * PI * R / 9, tier = (t * 2) % 1
  const rim = 0.05 * smooth(0.76, 0.86, tier) + 0.05 * smooth(0.13, 0.09, u) - 0.09 * smooth(0.05, 0.015, u)
  return max(((hypot(x / X, (z + 0.15) / Z) - 1) * min(X, Z) - 0.12 * tier - rim) * 0.75, y - 3.5, 2.5 - y)
}
const torso = S.join(
  S.push(S.blend(0.25, S.egg(0, 4.2, -0.05, 0.86, 0.78, 0.62), S.egg(0, 3.55, -0.12, 0.66, 0.55, 0.52), S.mirror(S.egg(0.32, 4.35, 0.22, 0.42, 0.4, 0.36))), (x, y, z) => {
    if (z < 0) return 0
    const X = abs(x), v = y - 3.95 - 0.35 * X
    return 0.06 * smooth(0.09, 0.03, X) + 0.055 * smooth(0.1, 0.06, abs(v)) + (v < -0.12 ? -0.08 * saw(y * 3.6) : 0)
  }),
  S.ring(0, 3.4, -0.13, 0.7, 0.14, 1, 0.85), S.push(S.ring(0, 4.88, -0.02, 0.5, 0.17, 1.05, 0.9), (x, y, z) => 0.05 * abs(cos(atan2(x, z) * 6)))
)

/** Шлем с забралом, гребнем и бармицей */
const HY = 5.42, HZ = 0.1
const helmet = S.near(0, HY, HZ, 1.3, (() => {
  let f = S.blend(0.1, S.egg(0, HY + 0.14, HZ - 0.03, 0.52, 0.56, 0.56), S.egg(0, HY - 0.16, HZ + 0.12, 0.45, 0.4, 0.5))
  f = S.push(f, (x, y, z) => {
    const X = abs(x), v = y - HY, Z = z - HZ, a = atan2(x, Z)
    const brim = 0.09 * smooth(0.1, 0.06, abs(v - 0.2 - 0.1 * X))
    const beak = Z > 0 && v < 0.18 ? 0.13 * smooth(0.3, 0, X) * smooth(-0.55, -0.1, v) : 0
    const slit = Z > 0 ? -0.17 * smooth(0.035, -0.025, max(abs(v - 0.04 - 0.08 * X) - 0.075, X - 0.4, 0.05 - X)) : 0
    const c = X / 0.15 - 0.5, vents = Z > 0 && X > 0.1 && X < 0.42 ? -0.09 * smooth(0.06, 0.03, abs(c - Math.round(c)) * 0.15) * smooth(0.13, 0.09, abs(v + 0.3)) : 0
    const ribs = v > 0.26 ? 0.05 * smooth(0.09, 0.05, abs(sin(a * 2)) * hypot(x, Z) * 0.5) : 0
    const bc = (a / (2 * PI)) * 14, rivet = 0.04 * smooth(0.055, 0.025, hypot((bc - Math.round(bc)) * 0.24, v - 0.2 - 0.1 * X))
    return max(brim, beak, ribs) + rivet + slit + vents
  })
  // гребень из каменных перьев, от лба к затылку
  const plume = (x, y, z) => {
    const q = z - HZ + 0.08, p = y - HY - 0.1, r = hypot(p, q), a = atan2(-q, p)
    const R = 0.86 + 0.07 * abs(cos(a * 5)) - 0.12 * smooth(1.2, 2.3, a)
    const w = 0.2 * Math.sqrt(S.clamp(min((R - r) / 0.3, (a + 0.8) * 1.0, (2.4 - a) * 1.6) + 0.06))
    return max(abs(x) - w + 0.05 * smooth(0.45, 0, abs(cos(a * 5))) + 0.014 * (1 + sin(r * 45 + abs(sin(a * 5)) * 9)), r - R, -0.75 - a, a - 2.35) * 0.75
  }
  const guard = (x, y, z) => { const v = y - HY + 0.42, r = hypot(x, z - HZ + 0.05) - 0.5 + v * 0.6, a = atan2(x, HZ - 0.05 - z); return max((abs(r) - 0.09 - 0.05 * smooth(0.09, 0.05, abs(v + 0.18))) * 0.8, abs(v) - 0.25, abs(a) - 1.9) }
  return S.join(f, plume, guard, S.mirror(S.push(S.egg(0.53, HY + 0.18, HZ, 0.1, 0.16, 0.16), (x, y, z) => 0.03 * smooth(0.05, 0.02, hypot(y - HY - 0.18, z - HZ)))))
})())

/** Щит со звездой, стоит на камне у левого колена */
/** Восьмилучевая звезда: длинные и короткие лучи чередуются. Возвращает [<0 внутри, грань луча 0..1] */
const star = (u, v) => {
  const a = atan2(u, v), s = PI / 4, i = Math.round(a / s), b = abs(a - i * s), r = hypot(u, v), L = i % 2 ? 0.42 : 0.68
  const w = r * sin(b), wide = 0.17
  return [(r * cos(b) / L + w / wide - 1) * 0.15, S.clamp(1 - w / 0.13)]
}
const shield = S.near(0.62, 3.05, 1.6, 1.8, S.at((x, y, z) => {
  const half = 0.82 * Math.sqrt(S.clamp(1 - max(0, -y - 0.05) / 1.35)), X = abs(x), e = max(X - half, y - 0.72 - 0.1 * (1 - X * X), -1.4 - y)
  const [d, ridge] = star(x, y - 0.02)
  const art = 0.07 * smooth(-0.15, -0.1, e) + smooth(0.03, -0.03, d) * (0.08 + 0.09 * ridge) + 0.05 * smooth(1, 0.5, hypot((X - 0.6) / 0.07, (y - 0.5) / 0.07))
  const slash = (px, py, k, l) => smooth(0.035, 0.008, abs((x - px) * k - (y - py)) / hypot(k, 1)) * smooth(l, l - 0.1, hypot(x - px, y - py))
  const scars = 0.05 * max(slash(-0.45, 0.35, 0.8, 0.3), slash(0.35, -0.42, -1.6, 0.32), slash(0.52, 0.18, 0.5, 0.2), slash(-0.25, -0.6, 1.2, 0.22))
  return max((abs(z + x * x * 0.32) + scars - 0.1 - (z > -x * x * 0.32 ? art : 0)) * 0.75, e * 0.75)
}, 0.62, 3.0, 1.62, -0.12, 0.22))

/** Ободок и звезда щита */
const shieldTrim = S.near(0.62, 3.05, 1.6, 1.8, S.at((x, y, z) => {
  const half = 0.82 * Math.sqrt(S.clamp(1 - max(0, -y - 0.05) / 1.35)), X = abs(x), e = max(X - half, y - 0.72 - 0.1 * (1 - X * X), -1.4 - y)
  return z < -x * x * 0.32 ? 1 : min(star(x, y - 0.02)[0], -0.13 - e)
}, 0.62, 3.0, 1.62, -0.12, 0.22))

const E1 = [0.98, 4.5, -0.05], E2 = [1.3, 3.75, 0.1]
const leftArm = S.join(plateLimb(E1, E2, 0.32, 0.27, 3), S.egg(1.32, 3.72, 0.1, 0.31, 0.32, 0.32), plateLimb([1.3, 3.7, 0.2], [0.95, 3.4, 1.25], 0.29, 0.22, 3), S.ball(0.9, 3.38, 1.35, 0.25), pauldron(1.0, 4.62, -0.05, 0.86))
const SX = 1.02, SZ = 1.02
const rightArm = other(S.join(plateLimb(E1, E2, 0.32, 0.27, 3), S.egg(1.32, 3.72, 0.1, 0.31, 0.32, 0.32), plateLimb([1.32, 3.7, 0.2], [SX + 0.08, 3.72, SZ - 0.2], 0.29, 0.22, 3), fist([SX, 3.72, SZ], 0.29, 0.75), pauldron(1.0, 4.62, -0.05, 0.86)))
const sword = other(S.near(SX, 2.8, SZ, 2, S.join(
  S.limb([SX, 3.3, SZ], [SX, 4.15, SZ], 0.1), S.push(S.ball(SX, 4.22, SZ, 0.18), (x, y) => 0.03 * smooth(0.05, 0.02, abs(hypot(x - SX, y - 4.22) - 0.1))),
  S.at(S.join(S.limb([0, 0, 0], [0.42, -0.06, 0], 0.1, 0.12), S.limb([0, 0, 0], [-0.42, -0.06, 0], 0.1, 0.12), S.box(0, 0, 0, 0.17, 0.14, 0.15, 0.05)), SX, 3.3, SZ, 0, 0.5),
  S.at((x, y, z) => { const w = mix(0.13, 0.24, S.clamp((y - 0.3) / 0.6)), X = abs(x); return max((abs(z) - 0.13 * S.clamp((w - X) / (w * 0.6)) + (y > 0.5 ? 0.045 * smooth(0.1, 0.06, X) : 0)) * 0.7, X - w, -y, y - 1.95) }, SX, FLOOR - 0.03, SZ, 0, 0.5)
)))

/** Короткий плащ стелется по камню */
const cape = cloak({
  top: 4.85, bottom: FLOOR + 0.02, folds: 4, thick: 0.1, cz: -0.1,
  rx: t => mix(0.7, 1.0, smooth(0, 0.1, t)) + 0.4 * smooth(0.1, 1, t), rz: t => mix(0.45, 0.65, smooth(0, 0.1, t)) + 0.95 * smooth(0.1, 1, t),
  open: t => mix(1.6, 1.15, smooth(0.05, 0.8, t)),
  sign: {y: 3.15, r: 0.72, art: (u, v) => { const [d, ridge] = star(u * 0.75, v * 0.75); return smooth(0.035, -0.035, d) * (1 + ridge) }}
})

const figure = S.join(S.near(0, 2.3, 0.1, 2, legs), S.near(0, 3, -0.15, 1.3, skirt), S.near(0, 4.1, 0, 1.4, torso), helmet, shield, S.near(0.9, 4.1, 0.4, 1.6, leftArm), S.near(-0.9, 4.1, 0.4, 1.6, rightArm), sword, cape)

export default {
  name: 'p',
  metal: S.join(gilding(RADIUS), cape.gilt, S.both(shield, shieldTrim), S.both(sword, (x, y) => 3.1 - y)),
  arm: {tool: sword, limb: rightArm, from: E1, grow: [0.5, 1.0]},
  clay: S.join(pedestal(RADIUS), S.rough(figure, (x, y, z) => 0.02 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 6.7, 2.7], triangles: 90000, far: 8000,
  glow: {
    gems: [
      {at: [0.67, 3.03, 4], dir: [0, 0, 1], r: 0.19}, {at: [0, 3.15, -4], dir: [0, 0, -1], r: 0.22},
      ...[-1, 1].map(s => ({at: [s * 0.2, HY + 0.06, 3], dir: [0, 0, 1], r: 0.085})) // глаза в прорези шлема
    ],
    strips: [
      {line: t => [-SX, mix(1.75, 2.95, t), 3], dir: () => [0, 0, 1], across: () => [cos(0.5), 0, -sin(0.5)], width: 0.26, arm: 1},
      arc({y: 2.15, from: -1.1, to: 1.1, back: true, cz: -0.1, width: 0.42})
    ]
  }
}
