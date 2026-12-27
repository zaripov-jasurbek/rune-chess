import * as S from './sdf.mjs'
import {FLOOR, arc, gilding, braid, cloak, curl, fist, flower, pauldron, pedestal, saw} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, max, min, mix, smooth} = S
const other = f => (x, y, z) => f(-x, y, z)
const path = (pts, k = 0.08) => S.blend(k, ...pts.slice(1).map((p, i) => S.limb(pts[i].slice(0, 3), p.slice(0, 3), pts[i][3], p[3])))

// ---- конь ----
const hemOf = a => 2.12 + 0.17 * abs(sin(a * 6)) + 0.6 * smooth(0.62, 0.1, abs(a)) // спереди вырез, видно ноги
/** Попона: тяжёлая ткань до колен, фестоны по краю, цветок на боку */
const caparison = (x, y, z) => {
  const t = S.clamp((4.7 - y) / 2.5), cz = -0.12
  const X = mix(0.86, 1.18, t ** 0.8), Z = mix(1.6, 1.88, t ** 0.8)
  const a = atan2(x / X, (z - cz) / Z), k = hypot(x / X, (z - cz) / Z)
  const q = k < 0.05 ? -X : (k * (k - 1)) / hypot(x / X / X, (z - cz) / Z / Z)
  // цветок на крупе и плечах: ткань под ним натянута
  const front = z > 0.9 && abs(a) < 0.7, side = front || abs(x) > 0.5, u = front ? x : z + 1.0, v = y - (front ? 3.62 : 3.25), size = front ? 0.44 : 0.52
  const calm = side ? smooth(size * 1.5, size, hypot(u, v)) : 0
  const p = a * 8 + 0.4 * sin(y * 1.1 + a * 3)
  const fold = (0.04 + 0.2 * smooth(0.15, 1, t)) * (1 - (1 - abs(cos(p))) ** 1.6 - 0.6) * (1 - calm)
  const hem = hemOf(a)
  const e = y - hem
  const trim = 0.05 * smooth(0.13, 0.09, e) + 0.05 * smooth(0.06, 0.035, abs(e - 0.3)) + 0.05 * smooth(0.09, 0.05, hypot(((((a * 6) / PI) % 1 + 1) % 1 - 0.5) * 0.7, e - 0.5))
  const mark = side && calm > 0 ? 0.075 * flower(u / size, v / size) : 0
  const spine = 4.72 + 0.16 * smooth(-0.5, -1.2, z) - 0.55 * smooth(-1.35, -2.0, z) - 0.3 * x * x - 0.5 * smooth(0.95, 1.8, z)
  return max(-S.smin(-(q - fold - trim - mark) * 0.8, -(y - spine) * 0.85, 0.22), hem - y)
}
const hoof = (x, y, z, r = 0.24) => S.join(
  (X, Y, Z) => max((hypot(X - x, Z - z - (y + 0.3 - Y) * 0.25) - r - (y + 0.3 - Y) * 0.28 + 0.03 * smooth(0.04, 0.02, abs(Y - y - 0.2))) * 0.8, y - Y, Y - y - 0.3),
  // щётка над копытом
  S.push(S.egg(x, y + 0.42, z - 0.04, r * 1.05, 0.2, r * 1.08), (X, Y, Z) => 0.05 * sin(atan2(X - x, Z - z) * 8)))
const plates = (n, k = 0.05) => (x, y) => k * saw(y * n)
const legs = S.join(
  S.push(path([[0.5, 2.9, 1.0, 0.36], [0.5, 2.25, 1.12, 0.24], [0.5, 1.75, 1.08, 0.17]]), plates(4)), S.egg(0.5, 2.28, 1.26, 0.2, 0.22, 0.16), hoof(0.5, FLOOR, 1.12),
  // правая передняя поднята
  S.push(path([[-0.5, 2.9, 1.1, 0.36], [-0.5, 2.62, 1.78, 0.25], [-0.5, 2.05, 1.62, 0.16]]), plates(4)), S.egg(-0.5, 2.7, 1.92, 0.2, 0.22, 0.17),
  S.at(hoof(0, 0, 0, 0.22), -0.5, 1.62, 1.42, -0.55),
  S.mirror(S.join(S.push(path([[0.52, 3.0, -1.0, 0.45], [0.52, 2.3, -1.4, 0.25], [0.52, 1.75, -1.2, 0.17]]), plates(4)), hoof(0.52, FLOOR, -1.12)))
)
const tail = S.near(0, 3, -2, 1.8, S.push(path([[0, 4.3, -1.7, 0.17], [0, 4.0, -2.06, 0.2], [0, 3.05, -2.1, 0.38], [0.08, 2.2, -2.05, 0.38], [0.2, 1.55, -2.18, 0.1]], 0.2),
  (x, y, z) => 0.03 - 0.11 * smooth(0.5, 0, abs(sin(atan2(x - 0.03, -z - 2.05) * 4.5 + 0.7 * sin(y * 2.2)))) + (abs(y - 3.7) < 0.12 ? 0.05 : 0)))

/** Шея в находящих пластинах, спереди кайма попоны */
const neckLine = [[0, 4.1, 0.72, 0.66], [0, 5.0, 0.95, 0.47], [0, 5.85, 1.12, 0.37]]
const neck = S.near(0, 4.9, 1, 1.7, S.push(path(neckLine, 0.3), (x, y, z) => {
  const s = y * 0.93 + (z - 1) * -0.45
  return 0.085 * saw(s * 2.7) + 0.05 * smooth(1, 0.5, hypot((((atan2(x, z - 0.9) * 2.2) % 1 + 1) % 1 - 0.5) * 0.5 / 0.055, (((s * 2.7) % 1 + 1) % 1 - 0.62) * 0.37 / 0.055))
}))
const yoke = S.at(S.push(S.ring(0, 0, 0, 0.55, 0.13, 1, 1), (x, y, z) => braid(atan2(x, z) * 1.1, y, 0.055, 0.045)), 0, 4.72, 0.92, 0.36)
const mane = S.near(0, 5.5, 0.6, 1.6, S.push(S.blend(0.1,
  path([[0, 6.55, 1.12, 0.13], [0, 6.25, 0.76, 0.16], [0, 5.55, 0.52, 0.17], [0, 4.95, 0.3, 0.12]], 0.15),
  path([[0.08, 6.4, 0.9, 0.13], [0.4, 6.0, 0.95, 0.12], [0.46, 5.62, 0.9, 0.03]]), path([[0.08, 6.0, 0.72, 0.14], [0.45, 5.5, 0.8, 0.13], [0.54, 5.1, 0.72, 0.03]]), path([[0.08, 5.55, 0.58, 0.14], [0.5, 5.05, 0.6, 0.13], [0.62, 4.68, 0.5, 0.03]])),
  (x, y, z) => 0.045 * (1 - 2 * abs(sin(y * 7 - z * 5 + x * 6))) + 0.015 * sin(y * 24 - z * 17 + x * 20)))

/** Голова: начало у затылка, +z к ноздрям, +y ко лбу */
const horseHead = S.near(0, 5.5, 1.75, 1.5, S.at(((f, k) => (x, y, z) => f(x / k, y / k, z / k) * k)((() => {
  const m = S.mirror
  let f = S.blend(0.12, S.limb([0, 0, 0], [0, -0.02, 1.2], 0.34, 0.21), S.egg(0, -0.26, 0.32, 0.25, 0.34, 0.4), S.egg(0, -0.03, 1.26, 0.23, 0.21, 0.24), S.egg(0, -0.17, 1.16, 0.16, 0.13, 0.24), m(S.egg(0.21, 0.04, 0.45, 0.12, 0.13, 0.2)))
  f = S.cut(f, m(S.ball(0.15, 0.06, 1.46, 0.07)), 0.05)
  f = S.cut(f, m(S.limb([0.3, -0.13, 1.06], [0.02, -0.12, 1.56], 0.035)), 0.03)
  // налобник с кантом и ребром, ремни уздечки
  f = S.push(f, (x, y, z) => {
    const X = abs(x), wide = 0.2 + 0.05 * cos(z * 6), e = max(X - wide, z - 1.08, 0.02 - z)
    const plate = y > 0 ? 0.05 * smooth(0.03, -0.01, e) + 0.045 * smooth(0.05, 0.03, abs(e + 0.05)) + 0.05 * smooth(0.06, 0.02, X) * smooth(0, -0.05, e) : 0
    const strap = 0.05 * max(smooth(0.075, 0.055, abs(z - 0.93)), smooth(0.075, 0.055, abs(z - 0.12 - y * 0.2)), y < 0.1 ? smooth(0.06, 0.045, abs(y + 0.05 + (z - 0.5) * 0.08)) * smooth(0, 0.05, z - 0.1) * smooth(1, 0.95, z) : 0)
    const stud = strap > 0.03 ? 0.035 * smooth(0.04, 0.02, abs(((z * 5.5 + y * 5.5) % 1 + 1) % 1 - 0.5) * 0.18) : 0
    const lip = -0.02 * smooth(0.03, 0.01, abs(((z * 9) % 1) - 0.5) / 9) * smooth(1.12, 1.18, z) * smooth(-0.02, -0.07, y)
    return max(plate, y > 0.12 ? 0 : strap + stud) + lip
  })
  const eye = S.join(m(S.ball(0.265, 0.07, 0.47, 0.085)), m(S.limb([0.24, 0.165, 0.34], [0.255, 0.145, 0.62], 0.045, 0.03)), m(S.limb([0.265, -0.005, 0.38], [0.265, 0.0, 0.58], 0.028, 0.022)))
  const ear = m(S.cut(S.blend(0.05, S.limb([0.17, 0.26, 0.0], [0.23, 0.52, -0.02], 0.12, 0.1), S.limb([0.23, 0.52, -0.02], [0.2, 0.8, 0.03], 0.1, 0.02)), S.limb([0.2, 0.38, 0.13], [0.22, 0.66, 0.11], 0.07, 0.03), 0.03))
  const bit = m(S.push(S.egg(0.27, -0.1, 0.97, 0.07, 0.12, 0.12), (x, y, z) => 0.02 * smooth(0.03, 0.015, abs(hypot(y + 0.1, z - 0.97) - 0.07))))
  const spike = S.join(S.push(S.egg(0, 0.35, 0.42, 0.14, 0.07, 0.14), (x, y, z) => 0.03 * abs(cos(atan2(x, z - 0.42) * 4))), S.push(S.limb([0, 0.34, 0.42], [0, 0.82, 0.62], 0.085, 0.02), (x, y) => 0.012 * sin(y * 40)))
  return S.join(f, eye, ear, bit, spike)
})(), 1.12), 0, 6.12, 1.16, 0.9))
const reins = S.mirror(path([[0.3, 5.28, 1.72, 0.055], [0.62, 4.98, 1.25, 0.055], [0.42, 5.0, 0.55, 0.055]], 0.05))

// ---- всадник ----
const RZ = -0.42, HY = 7.12
const saddle = S.join(
  S.blend(0.12, S.egg(0, 4.72, RZ, 0.72, 0.24, 0.75), S.egg(0, 4.95, RZ - 0.72, 0.55, 0.42, 0.13)),
  S.push(S.egg(0, 4.98, 0.3, 0.4, 0.36, 0.13), (x, y) => curl(abs(x) - 0.17, y - 5.05, 0.13, 0.04, 0.1)))
const torso = S.join(
  S.push(S.blend(0.2, S.egg(0, 5.8, RZ, 0.66, 0.62, 0.47), S.egg(0, 5.2, RZ, 0.52, 0.5, 0.42), S.mirror(S.egg(0.24, 5.92, RZ + 0.2, 0.33, 0.3, 0.28))), (x, y, z) => {
    if (z < RZ) return 0
    const X = abs(x), v = y - 5.55 - 0.3 * X
    return 0.045 * smooth(0.07, 0.03, X) + 0.045 * smooth(0.07, 0.045, abs(v)) + (v < -0.1 ? -0.06 * saw(y * 4.5) : 0) + curl(X - 0.3, y - 5.95, 0.15, 0.045, 0.105)
  }),
  S.push(S.ring(0, 4.98, RZ, 0.55, 0.11, 1, 0.86), (x, y, z) => braid(atan2(x, z - RZ), y - 4.98, 0.05, 0.035)),
  S.ring(0, 6.42, RZ, 0.36, 0.12), S.limb([0, 6.2, RZ], [0, 6.7, RZ], 0.28)
)
const leg = S.join(
  S.push(S.limb([0.42, 4.85, RZ + 0.1], [1.0, 4.3, 0.12], 0.33, 0.27), (x) => 0.07 * saw(x * 4.5)),
  S.push(S.limb([1.08, 4.2, 0.18], [1.16, 3.15, 0.0], 0.24, 0.17), (x, y, z) => 0.04 * smooth(0.05, 0.02, abs(z - 0.1 - (y - 3.6) * 0.15)) * (x > 1.1 ? 1 : 0) + 0.04 * smooth(0.06, 0.04, abs(y - 3.32)) + 0.04 * smooth(0.06, 0.04, abs(y - 3.95))),
  S.blend(0.04, S.egg(1.07, 4.3, 0.2, 0.25, 0.25, 0.25), S.limb([1.2, 4.3, 0.28], [1.38, 4.34, 0.42], 0.1, 0.03)),
  S.push(S.blend(0.08, S.limb([1.17, 3.02, 0.0], [1.2, 2.93, 0.42], 0.17, 0.1), S.ball(1.16, 3.1, -0.04, 0.17)), (x, y, z) => 0.05 * saw(z * 6)),
  // стремя
  S.box(1.18, 2.8, 0.2, 0.2, 0.05, 0.15, 0.03), S.limb([1.18, 3.0, -0.16], [1.18, 2.8, 0.05], 0.05), S.limb([1.3, 2.82, 0.2], [1.3, 3.2, 0.12], 0.045)
)
/** Глухой шлем: прорезь для глаз, дыхала, гребень, назатыльник, рога */
const helmet = S.near(0, 7.4, RZ, 1.6, (() => {
  const p = (x, y, z) => [x, HY + y, RZ + z]
  let f = S.blend(0.08, S.egg(...p(0, 0.12, 0), 0.41, 0.48, 0.45), S.egg(...p(0, -0.16, 0.08), 0.36, 0.36, 0.4))
  f = S.push(f, (x, y, z) => {
    const X = abs(x), v = y - HY, Z = z - RZ, a = atan2(x, Z)
    const brow = 0.06 * smooth(0.08, 0.05, abs(v - 0.17 - 0.12 * X)) * (Z > -0.1 ? 1 : 0.7)
    const nose = Z > 0 && v < 0.2 && v > -0.42 ? 0.07 * smooth(0.075, 0.045, X) : 0
    const slit = Z > 0 ? -0.13 * smooth(0.02, -0.01, max(abs(v - 0.03 - 0.1 * X) - 0.062, X - 0.3, 0.07 - X)) : 0
    const holes = Z > 0 && v < -0.08 ? -0.06 * smooth(1, 0.5, hypot((((X * 7.5) % 1) - 0.5) / 7.5 / 0.035, ((((v * 7) % 1) + 1) % 1 - 0.5) / 7 / 0.035)) * smooth(0.12, 0.15, X) * smooth(0.36, 0.3, X) : 0
    const band = v > 0.2 ? 0.05 * smooth(0.07, 0.05, abs(sin(a)) * hypot(x, Z)) * (Z < 0 ? 1 : 0) : 0
    return max(brow, nose, band) + slit + holes
  })
  const crest = (x, y, z) => { const r = hypot(y - HY - 0.1, z - RZ); return max(abs(x) - 0.055 - 0.04 * smooth(0.62, 0.5, r), r - 0.62 - 0.05 * cos(atan2(z - RZ, y - HY) * 11), HY + 0.12 - y) * 0.8 }
  const guard = (x, y, z) => { const v = y - HY + 0.35, r = hypot(x, (z - RZ) * 0.95) - 0.38 + v * 0.75; return max((abs(r) - 0.07 - 0.03 * smooth(0.06, 0.03, v + 0.2)) * 0.75, abs(v) - 0.22, z - RZ - 0.18) }
  const horn = S.mirror(S.push(path([[...p(0.36, 0.26, 0), 0.19], [...p(0.72, 0.3, 0.02), 0.17], [...p(0.98, 0.62, 0.08), 0.125], [...p(0.98, 1.0, 0.16), 0.075], [...p(0.86, 1.28, 0.22), 0.03]], 0.12),
    (x, y, z) => smooth(HY + 1.15, HY + 0.7, y) * 0.022 * sin(atan2(y - HY - 0.75, x - 0.3) * 17) + 0.01 * sin(y * 50 + z * 60 + x * 30)))
  const socket = S.mirror(S.at(S.ring(0, 0, 0, 0.17, 0.06), 0.42, HY + 0.27, RZ, 0, 0, PI / 2))
  return S.join(f, crest, guard, horn, socket)
})())

const cape = cloak({
  top: 6.45, bottom: 4.0, folds: 5, thick: 0.08, cz: RZ,
  rx: t => mix(0.45, 0.82, smooth(0, 0.1, t)) + 0.42 * smooth(0.1, 0.85, t), rz: t => mix(0.3, 0.5, smooth(0, 0.1, t)) + 0.9 * smooth(0.15, 0.85, t),
  open: t => mix(1.7, 1.25, smooth(0.1, 0.8, t)),
  // подкова
  sign: {y: 5.1, r: 0.52, art: (u, v) => {
    const r = hypot(u, v), shoe = max(abs(hypot(u, v * 0.9) - 0.42) - 0.13, -v - 0.42), nail = hypot((((atan2(u, v) * 1.6) % 1 + 1) % 1 - 0.5) / 1.6 * 0.42, r - 0.42) - 0.05
    return max(smooth(0.04, -0.03, shoe) * (1 - 0.6 * smooth(0.02, -0.02, nail)), smooth(0.08, 0.04, abs(r - 0.9)))
  }}
})
const collar = S.near(0, 6.3, RZ, 1.2, S.push(S.ring(0, 6.3, RZ - 0.03, 0.55, 0.17, 1.08, 0.85), (x, y, z) => { const a = atan2(x, z - RZ); return 0.05 * (abs(cos(a * 9 + 0.8 * sin(y * 6))) - 0.6) + 0.014 * sin(a * 50 + 3 * sin(y * 8)) }))

const AX = 1.12, AZ = 0.5
const lame = (k, n) => (x, y, z) => k * saw((y - z) * n)
const rightArm = other(S.join(
  S.push(S.limb([0.8, 6.02, RZ], [1.12, 5.4, RZ + 0.1], 0.24, 0.2), lame(0.05, 4)), S.egg(1.14, 5.38, RZ + 0.08, 0.23, 0.24, 0.24),
  S.push(S.limb([1.14, 5.36, RZ + 0.1], [AX, 5.42, AZ - 0.15], 0.21, 0.16), (x, y, z) => 0.05 * saw(z * 5)), fist([AX, 5.45, AZ], 0.2, 0.85),
  pauldron(0.8, 6.14, RZ, 0.6)))
const leftArm = S.join(
  S.push(S.limb([0.8, 6.02, RZ], [1.12, 5.4, RZ], 0.24, 0.2), lame(0.05, 4)), S.egg(1.12, 5.38, RZ, 0.23, 0.24, 0.24),
  S.push(S.limb([1.1, 5.36, RZ], [0.62, 5.22, 0.35], 0.21, 0.16), (x, y, z) => 0.05 * saw(z * 5)), S.at(fist([0, 0, 0], 0.19, 0.5), 0.5, 5.25, 0.42, 0.3),
  pauldron(0.8, 6.14, RZ, 0.6))
/** Секира */
const axe = other(S.near(AX, 6.2, AZ + 0.2, 2.2, (() => {
  const Y = 7.35, s = (x, y, z) => {
    const u = z - AZ - 0.05, v = abs(y - Y), half = 0.14 + 0.95 * max(0, u) ** 1.7
    const e = max(hypot(u + 0.12, (y - Y) * 0.9) - 0.82, v - half, -u)
    return max((abs(x - AX) - 0.05 - 0.05 * smooth(-0.1, -0.2, e) - 0.03 * smooth(0.03, 0.015, abs(e + 0.24)) - curl(u - 0.3, y - Y, 0.15, 0.035, 0.09)) * 0.8, e * 0.7)
  }
  return S.join(s,
    S.push(S.limb([AX, 4.35, AZ], [AX, 7.72, AZ], 0.085), (x, y, z) => (y < 6.6 ? 0.018 * sin(y * 24 + atan2(x - AX, z - AZ) * 2) : 0)),
    S.box(AX, Y, AZ, 0.13, 0.22, 0.14, 0.04), S.limb([AX, Y, AZ - 0.1], [AX, Y - 0.04, AZ - 0.55], 0.11, 0.025), S.limb([AX, 7.7, AZ], [AX, 8.0, AZ], 0.09, 0.02), S.ball(AX, 4.32, AZ, 0.14))
})()))
/** Щит у левого бока: три завитка */
const shield = S.near(1.45, 4.75, -0.1, 1.2, S.at((z0, y, x0) => {
  // местные оси: z0 вдоль щита, x0 наружу
  const half = 0.5 * Math.sqrt(S.clamp(1 - max(0, -y) / 0.95)), X = abs(z0), e = max(X - half, y - 0.5 - 0.1 * cos(X * 4), -0.95 - y)
  const art = 0.05 * smooth(-0.12, -0.08, e) + curl(X - 0.21, y - 0.2, 0.18, 0.06, 0.12, 1) + curl(z0, y + 0.24, 0.18, 0.06, 0.12)
  return max((abs(x0 + z0 * z0 * 0.5) - 0.07 - art) * 0.75, e * 0.7)
}, 1.5, 4.85, -0.2, 0, PI / 2 , 0))

const figure = S.join(
  S.near(0, 3.4, -0.1, 2.6, caparison), S.near(0, 2.1, 0, 2.4, legs), tail, neck, S.near(0, 4.7, 0.98, 1, yoke), mane, horseHead, S.near(0, 5.1, 1.1, 1.1, reins),
  S.near(0, 4.9, -0.3, 1.1, saddle), S.near(0, 5.7, RZ, 1.2, torso), S.near(0, 3.9, 0, 1.9, S.mirror(leg)), helmet, cape, collar,
  S.near(-0.9, 5.7, 0, 1.2, rightArm), S.near(0.9, 5.7, 0, 1.2, leftArm), axe, shield
)

/** Кайма попоны */
const hemTrim = (x, y, z) => {
  const t = S.clamp((4.7 - y) / 2.5)
  return max(y - hemOf(atan2(x / mix(0.86, 1.18, t ** 0.8), (z + 0.12) / mix(1.6, 1.88, t ** 0.8))) - 0.31, caparison(x, y, z) - 0.02)
}
const shoulders = S.mirror(pauldron(0.8, 6.14, RZ, 0.6))
const horns = S.both(helmet, (x, y, z) => max(HY + 0.1 - y, 0.4 - abs(x)))

export default {
  name: 'n',
  metal: S.join(gilding(), cape.gilt, S.near(0, 4.7, 0.98, 1, yoke), S.both(axe, (x, y) => 6.7 - y), shield, shoulders, horns, S.near(0, 2.4, 0, 2.6, hemTrim)),
  arm: {tool: axe, limb: rightArm, from: [0.8, 6.02, RZ], grow: [0.35, 0.75]},
  clay: S.join(pedestal(), S.rough(figure, (x, y, z) => 0.016 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 8.7, 2.7], triangles: 240000, far: 24000,
  glow: {
    gems: [
      // глаза коня: место в голове переведено в общие оси
      ...[-1, 1].map(s => { const y = 0.07 * 1.12, z = 0.47 * 1.12; return {at: [s * 0.32, 6.12 + y * cos(0.9) - z * sin(0.9), 1.16 + y * sin(0.9) + z * cos(0.9)], r: 0.1} }),
      ...[-1, 1].map(s => ({at: [-AX + s, 7.35, AZ + 0.05], dir: [s, 0, 0], r: 0.17, arm: 1})),
      ...[-1, 1].map(s => ({at: [s * 4, 3.25, -1], dir: [s, 0, 0], r: 0.17})),
      {at: [0, 3.62, 4], dir: [0, 0, 1], r: 0.16}, {at: [0, 5.1, -4], dir: [0, 0, -1], r: 0.2}
    ],
    strips: [-1, 1].map(s => arc({y: 2.72, from: s * 0.75, to: s * 2.75, cz: -0.12, width: 0.42}))
  }
}
