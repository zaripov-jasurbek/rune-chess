import * as S from './sdf.mjs'
import {FLOOR, arc, gilding, braid, cloak, crown as crownOf, curl, face, fist, mantle, pauldron, pedestal, saw, whiskers} from './parts.mjs'
const {abs, sin, cos, PI, hypot, atan2, max, min, mix, smooth} = S

const HZ = 1.28 // насколько меч вынесен вперёд

const legs = S.mirror(S.join(
  // латный сапог из находящих пластин
  S.push(S.blend(0.15, S.limb([0.58, 1.62, 0.1], [0.7, 1.56, 0.82], 0.27, 0.16), S.egg(0.58, 1.82, 0.05, 0.3, 0.42, 0.34)),
    (x, y, z) => (z > 0.15 ? -0.05 * saw(z * 6.5) : 0)),
  // поножи с ребром, каймой и заклёпками
  S.push(S.limb([0.57, 1.95, 0.05], [0.55, 3.1, 0.12], 0.28, 0.37), (x, y, z) =>
    (z > 0.1 ? 0.05 * smooth(0.06, 0, abs(x - 0.57)) + curl(x - 0.76, y - 2.78, 0.13, 0.03, 0.09) + curl(x - 0.38, y - 2.78, 0.13, 0.03, 0.09, -1) : 0) + 0.04 * smooth(0.05, 0.03, abs(y - 2.12)) + 0.04 * smooth(0.05, 0.03, abs(y - 3.0))),
  // наколенник с крылом
  S.push(S.blend(0.05, S.egg(0.55, 3.3, 0.32, 0.33, 0.3, 0.26), S.egg(0.55, 3.3, 0.5, 0.09, 0.27, 0.14), S.egg(0.9, 3.3, 0.2, 0.08, 0.24, 0.24)),
    (x, y) => 0.025 * smooth(0.04, 0.02, abs(abs(y - 3.3) - 0.19))),
  S.push(S.limb([0.55, 3.4, 0.1], [0.5, 4.9, 0.02], 0.38, 0.5), (x, y) => -0.05 * saw(y * 4))
))

/** Юбка из пластин: четыре яруса, у каждой пластины кайма и заклёпка */
const tassets = (x, y, z) => {
  const t = S.clamp((5.05 - y) / 1.75)
  const X = mix(0.9, 1.3, t), Z = mix(0.68, 0.98, t)
  const a = atan2(x, z), R = (X + Z) / 2
  const c = (a / (2 * PI)) * 12 + 0.5, u = ((c - Math.round(c)) * 2 * PI * R) / 12 // 0 на шве
  const half = (PI * R) / 12
  const n = t * 4, tier = n % 1
  const q = (hypot(x / X, z / Z) - 1) * min(X, Z)
  const rim = 0.03 * max(smooth(0.8, 0.86, tier), smooth(0.09, 0.07, abs(u)))
  const rivet = 0.045 * smooth(1, 0.5, hypot((half - abs(u)) / 0.05, ((tier - 0.42) * 0.44) / 0.05))
  const hem = 3.28 + 0.2 * abs(sin(a * 6))
  return max((q - 0.09 * tier - rim - rivet + 0.09 * smooth(0.035, 0.01, abs(u))) * 0.75, y - 5.1, hem - y)
}

const torso = S.join(
  S.push(S.blend(0.3,
    S.egg(0, 6.35, 0, 1.12, 1.05, 0.76),
    S.egg(0, 5.4, 0, 0.84, 0.75, 0.62),
    S.mirror(S.egg(0.42, 6.55, 0.34, 0.55, 0.52, 0.44))
  ), (x, y, z) => {
    if (z < 0) return 0
    const X = abs(x), v = y - 5.85 - 0.35 * X
    return 0.05 * smooth(0.06, 0.02, X) * (v < 0 ? 1 : 0.4) // ребро
      + 0.045 * smooth(0.075, 0.055, abs(v)) // кайма под грудью
      + 0.03 * smooth(0.03, 0.015, abs(((X * 9) % 1) - 0.5) * 0.11) * smooth(0.055, 0.03, abs(v))
      + (v < -0.12 ? -0.055 * saw(y * 4.2) : 0) // пластины живота
      + curl(X - 0.6, y - 6.5, 0.2, 0.045, 0.115) + curl(X - 0.26, y - 6.3, 0.17, 0.045, 0.11, -1)
  }),
  // пояс с плетёнкой
  S.push(S.ring(0, 5.05, 0, 0.88, 0.17, 1.02, 0.78), (x, y, z) => braid(atan2(x, z) * 1.6, y - 5.05, 0.07, 0.035)),
  S.push(S.blend(0.03, S.box(0, 5.05, 0.76, 0.27, 0.23, 0.1, 0.06), S.ball(0, 5.05, 0.84, 0.12)), (x, y) => 0.03 * smooth(0.03, 0.015, abs(hypot(x, y - 5.05) - 0.17))),
  // горжет закрывает шею
  S.blend(0.08, S.ring(0, 7.35, 0.02, 0.52, 0.14), S.ring(0, 7.18, 0.02, 0.72, 0.13, 1.05, 0.85), S.limb([0, 7, 0], [0, 7.8, 0], 0.42))
)

/** Поперечные пластины и рёбра вдоль руки от a к b */
const lames = (a, b, n, k) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
  return (x, y, z) => { const t = S.clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / q) * n; return k * saw(t) }
}
const A = [1.3, 6.85, 0], B = [1.62, 5.65, 0.34], C = [1.58, 5.55, 0.42], D = [0.56, 5.34, HZ - 0.16]
const arms = S.mirror(S.join(
  S.push(S.limb(A, B, 0.37, 0.32), lames(A, B, 6, 0.06)),
  S.push(S.limb(C, D, 0.35, 0.25), lames(C, D, 5, 0.075)),
  // налокотник: чаша, шип и веер
  S.push(S.blend(0.04, S.egg(1.66, 5.6, 0.3, 0.36, 0.38, 0.38), S.limb([1.9, 5.58, 0.2], [2.1, 5.56, 0.13], 0.14, 0.05)), (x, y, z) => 0.03 * (abs(cos(atan2(y - 5.6, z - 0.3) * 5)) - 0.5) * smooth(0.12, 0.25, hypot(y - 5.6, z - 0.3))),
  pauldron(1.32, 7.05, 0, 1.12)
))

const hands = S.join(fist([0.1, 5.56, HZ], 0.27, 0.35), S.mirror(fist([0.1, 5.08, HZ], 0.27, 0.35)))

const sword = S.join(
  S.push(S.limb([0, 4.8, HZ], [0, 5.9, HZ], 0.1), (x, y, z) => 0.015 * sin(y * 45 + atan2(x, z - HZ))),
  S.push(S.egg(0, 6.06, HZ, 0.21, 0.21, 0.14), (x, y) => 0.035 * smooth(0.04, 0.02, abs(hypot(x, y - 6.06) - 0.14))),
  S.ball(0, 6.06, HZ + 0.12, 0.07), S.ball(0, 6.29, HZ, 0.06),
  // гарда: концы загнуты вниз и разделены на лепестки
  S.blend(0.05, S.mirror(S.limb([0, 4.64, HZ], [0.62, 4.6, HZ], 0.11, 0.085)), S.mirror(S.limb([0.62, 4.6, HZ], [0.88, 4.46, HZ], 0.085, 0.1)), S.mirror(S.ball(0.93, 4.6, HZ, 0.075)), S.box(0, 4.64, HZ, 0.22, 0.19, 0.16, 0.05)),
  S.both(S.box(0, 4.64, HZ + 0.17, 0.13, 0.11, 0.04, 0.03), (x, y) => (abs(x) + abs(y - 4.64) - 0.14) * 0.7),
  (x, y, z) => {
    const w = mix(0.2, 0.3, S.clamp((y - 1.5) / 3)) * S.clamp((y - FLOOR) / 0.55, 0.1, 1)
    const X = abs(x)
    // клинок: широкий дол под светящуюся надпись и сведённые к кромке грани
    const thick = 0.12 * S.clamp((w - X) / (w * 0.55), 0, 1) - (y > 2.2 ? 0.045 * smooth(0.13, 0.1, X) : 0)
    return max((abs(z - HZ) - thick) * 0.7, X - w, FLOOR - 0.05 - y, y - 4.6)
  }
)

const HY = 8.3
const head = face(HY, 0.12, 1, 1)
const beard = whiskers(HY, 0.12)
const mouthGap = S.egg(0, 7.93, 0.92, 0.12, 0.022, 0.1)
const hair = S.near(0, 8.0, -0.15, 1.5, S.push(S.blend(0.15,
  S.egg(0, 8.5, -0.12, 0.6, 0.56, 0.6),
  S.mirror(S.limb([0.5, 8.45, -0.1], [0.66, 7.5, -0.18], 0.17, 0.24)),
  S.limb([0, 8.3, -0.42], [0, 7.4, -0.5], 0.4, 0.42)
), (x, y, z) => 0.045 * smooth(9.0, 8.7, y) * (1.4 - 2.4 * abs(sin(atan2(x, z) * 11 + 0.9 * sin(y * 2.6))) ** 0.7) + 0.015 * sin(atan2(x, z) * 47 + y * 2)))

const crown = crownOf({CY: 8.78, R: 0.66})

/** Бархатная шапка внутри короны: дольки и пуговица, хорошо видна сверху */
const cap = S.join(S.push(S.egg(0, 8.86, -0.02, 0.62, 0.5, 0.62), (x, y, z) => 0.075 * (abs(cos(atan2(x, z + 0.02) * 4)) ** 0.6 - 0.6) * smooth(0.03, 0.25, hypot(x, z + 0.02))), S.ball(0, 9.38, -0.02, 0.1))
/** Дуги над короной и крупный крест: по ним короля узнают с любого расстояния */
const arch = (u, y, w) => max((hypot(hypot(u / 0.76, (y - 9.0) / 0.8) * 0.78 - 0.78, w) - 0.1) * 0.8, 8.95 - y)
const cross = S.near(0, 10.4, 0, 1.7, S.join(
  (x, y, z) => min(arch(x, y, z + 0.02), arch(z + 0.02, y, x)),
  S.egg(0, 9.86, -0.02, 0.24, 0.17, 0.24),
  S.push(S.join(
    S.limb([0, 9.9, -0.02], [0, 10.75, -0.02], 0.2, 0.17), S.limb([0, 10.8, -0.02], [0, 11.5, -0.02], 0.17, 0.29),
    S.mirror(S.limb([0, 10.8, -0.02], [0.72, 10.8, -0.02], 0.17, 0.29)), S.ball(0, 10.8, -0.02, 0.28)
  ), (x, y) => 0.03 * smooth(0.05, 0.02, abs(hypot(x, y - 10.8) - 0.18)))
))
const cape = cloak({
  top: 7.4, bottom: FLOOR + 0.02, folds: 6, thick: 0.09,
  rx: t => mix(1.12, 1.45, smooth(0, 0.07, t)) + 0.55 * smooth(0.05, 0.9, t), rz: t => mix(0.5, 0.8, smooth(0, 0.07, t)) + 0.8 * smooth(0.05, 1, t),
  open: t => mix(1.75, 1.12, smooth(0.05, 0.8, t)), cz: -0.05, sign: {y: 4.75, r: 0.85}
})
const ermine = S.near(0, 7.1, 0, 1.9, mantle({top: 7.5, drop: 1.15, rx: [0.8, 1.45], rz: [0.64, 1.12], open: t => 0.42 + 0.5 * t, cz: -0.05}))
/** Меховой валик вокруг шеи */
const collar = S.near(0, 7.45, 0, 1.4, S.push(S.ring(0, 7.46, -0.04, 0.72, 0.19, 1.1, 0.86), (x, y, z) => {
  const a = atan2(x, z + 0.04)
  return 0.045 * (1 - 2 * abs(sin(a * 13 + 1.2 * sin(y * 7 + a * 4))) ** 0.8) * (0.55 + 0.45 * sin(y * 13 + a * 9)) - 0.2 * smooth(0.42, 0.2, abs(a))
}))
const clasp = S.mirror(S.join(S.egg(0.52, 7.0, 0.98, 0.16, 0.16, 0.08), S.ball(0.52, 7.0, 1.06, 0.07)))
const chain = (x, y, z) => S.limb([-0.5, 6.98, 1.0], [0.5, 6.98, 1.0], 0.04)(x, y + 0.3 * (1 - (x * 2) ** 2), z) * 0.8 - 0.015 * sin(x * 50)

const figure = S.join(
  S.near(0, 3.2, 0.1, 2.4, legs), S.near(0, 4.2, 0, 1.75, tassets), S.near(0, 6.2, 0, 2, torso),
  S.near(0, 6.2, 0.4, 2.5, arms), hands, sword, cape, ermine, collar, clasp, chain,
  S.near(0, 8.2, 0, 1.6, S.join(S.cut(S.join(head, beard), mouthGap, 0.02), S.cut(hair, S.egg(0, 8.15, 0.66, 0.5, 0.86, 0.6), 0.08))), S.near(0, 8.9, 0, 0.8, S.both(cap, (x, y) => 8.8 - y)), crown, cross
)

const shoulders = S.mirror(pauldron(1.32, 7.05, 0, 1.12))
const belt = S.push(S.ring(0, 5.05, 0, 0.88, 0.17, 1.02, 0.78), () => 0.03)

export default {
  name: 'k',
  metal: S.join(gilding(), cape.gilt, crown, cross, clasp, chain, shoulders, belt, S.both(sword, (x, y) => 4.36 - y)),
  arm: {tool: S.join(hands, sword), limb: arms, from: A, grow: [0.75, 1.5]},
  // Лёгкая неровность старого камня поверх всего
  clay: S.join(pedestal(), S.rough(figure, (x, y, z) => 0.022 * S.noise(x * 3, y * 3, z * 3) + 0.01 * S.noise(x * 10, y * 10, z * 10))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 12, 2.7], triangles: 240000, far: 24000,
  glow: {
    gems: [
      ...[-1, 1].map(s => ({at: [0, 10.8, s * 0.2 - 0.02], r: 0.27})), // сердце креста
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = (i + 0.5) * PI / 4; return {at: [sin(a) * 2, 8.76, cos(a) * 2 - 0.02], dir: [sin(a), 0, cos(a)], r: 0.13} }),
      ...[-1, 1].map(s => ({at: [s * 0.52, 7, 2], dir: [0, 0, 1], r: 0.15})),
      {at: [0, 6.06, 3], dir: [0, 0, 1], r: 0.15, arm: 1}, {at: [0, 4.42, -4], dir: [0, 0, -1], r: 0.13}
    ],
    strips: [
      {line: t => [0, mix(1.95, 4.35, t), 3], dir: () => [0, 0, 1], across: () => [1, 0, 0], width: 0.36, arm: 1},
      arc({y: 2.24, from: -1.25, to: 1.25, back: true, width: 0.5})
    ]
  }
}
