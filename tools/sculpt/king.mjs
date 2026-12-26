import * as S from './sdf.mjs'
import {FLOOR, braid, cloak, curl, face, fist, mantle, pauldron, pedestal, saw} from './parts.mjs'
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

/** Руны на клинке */
const RUNES = ['|', '|/', '|<', 'X', '|>', '|\\', '|/']
const rune = (u, v) => {
  const i = Math.floor((v - 2.35) / 0.31)
  if (i < 0 || i >= RUNES.length) return 0
  const y = v - 2.35 - i * 0.31 - 0.155
  if (abs(y) > 0.115) return 0
  let d = 1
  for (const c of RUNES[i]) d = min(d, c === '|' ? abs(u + 0.045) : c === '/' ? abs(u - y * 0.5) : c === '\\' ? abs(u + y * 0.5) : c === 'X' ? abs(abs(u) - abs(y) * 0.6) : c === '<' ? abs(u + 0.045 - abs(y) * 0.9) : abs(u - 0.06 + abs(y) * 0.9))
  return 0.05 * smooth(0.026, 0.01, d)
}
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
    // клинок: широкий дол с рунами и сведённые к кромке грани
    const thick = 0.12 * S.clamp((w - X) / (w * 0.55), 0, 1) - (y > 2.2 ? 0.045 * smooth(0.13, 0.1, X) : 0) - (z > HZ ? rune(x, y) : 0)
    return max((abs(z - HZ) - thick) * 0.7, X - w, FLOOR - 0.05 - y, y - 4.6)
  }
)

const HY = 8.3
const head = face(HY, 0.12, 1, 1)
const strands = (f, k) => (x, y, z) => f * (1 - 2 * abs(sin(x * k * 0.5 + 0.9 * sin(y * 2.6 + abs(x) * 3) + 0.25 * sin(y * 7))) ** 0.7) + f * 0.35 * sin(x * k * 2.3 + 2 * sin(y * 3.1))
const beard = S.near(0, 7.6, 0.5, 1.3, S.push(S.blend(0.14,
  S.limb([0, 7.86, 0.5], [0, 6.85, 0.92], 0.37, 0.1),
  S.mirror(S.limb([0.3, 8.0, 0.36], [0.2, 7.05, 0.82], 0.24, 0.1)),
  S.mirror(S.limb([0.44, 8.38, 0.12], [0.38, 7.9, 0.32], 0.1, 0.2))
), strands(0.045, 27)))
const moustache = S.near(0, 8.05, 0.7, 0.6, S.push(S.mirror(S.blend(0.05,
  S.limb([0.03, 8.07, 0.76], [0.23, 7.97, 0.75], 0.085, 0.085), S.limb([0.23, 7.97, 0.75], [0.4, 7.66, 0.7], 0.085, 0.03))), strands(0.016, 34)))
const mouthGap = S.egg(0, 7.93, 0.92, 0.12, 0.022, 0.1)
const hair = S.near(0, 8.0, -0.15, 1.5, S.push(S.blend(0.15,
  S.egg(0, 8.5, -0.12, 0.6, 0.56, 0.6),
  S.mirror(S.limb([0.5, 8.45, -0.1], [0.66, 7.5, -0.18], 0.17, 0.24)),
  S.limb([0, 8.3, -0.42], [0, 7.4, -0.5], 0.4, 0.42)
), (x, y, z) => 0.045 * smooth(9.0, 8.7, y) * (1.4 - 2.4 * abs(sin(atan2(x, z) * 11 + 0.9 * sin(y * 2.6))) ** 0.7) + 0.015 * sin(atan2(x, z) * 47 + y * 2)))

const crown = S.near(0, 9.1, 0, 1.5, (() => {
  const CY = 8.78, R = 0.66
  const wall = S.both(S.shell((x, y, z) => hypot(x, z + 0.02) - R - (y - CY) * 0.16, 0.05), (x, y) => abs(y - CY - 0.06) - 0.24)
  const rims = S.join(S.ring(0, CY - 0.17, -0.02, R - 0.02, 0.055), S.ring(0, CY + 0.12, -0.02, R + 0.03, 0.045))
  const N = 8
  const spike = (x, y, z) => {
    // одна «лилия», повторённая по кругу
    const a = atan2(x, z + 0.02), step = (2 * PI) / N
    const b = a - Math.round(a / step) * step, r = hypot(x, z + 0.02)
    const u = sin(b) * r, v = cos(b) * r - R - 0.06
    const tall = Math.round(a / step) % 2 ? 0.82 : 1
    const Y = (y - CY - 0.2) / tall, U = abs(u)
    // лепесток-остриё, два завитка по бокам, перехват и жемчужина
    const petal = max(S.egg(0, 0.4, 0.03, 0.13, 0.36, 0.075)(u, Y, v), U + (Y - 0.4) * 0.42 - 0.15) - 0.02 * smooth(0.03, 0.01, U)
    const side = min(S.limb([0.03, 0.06, 0.02], [0.19, 0.3, 0.03], 0.055, 0.06)(U, Y, v), S.limb([0.19, 0.3, 0.03], [0.245, 0.17, 0.05], 0.06, 0.04)(U, Y, v))
    return min(S.smin(petal, side, 0.02), S.box(0, 0.12, 0.03, 0.13, 0.035, 0.08, 0.02)(u, Y, v), S.ball(0, 0.79, 0.04, 0.06)(u, Y, v)) * 0.8
  }
  const gems = (x, y, z) => {
    const a = atan2(x, z + 0.02), step = (2 * PI) / N
    const b = a - Math.round(a / step) * step, r = hypot(x, z + 0.02)
    const U = sin(b) * r, V = y - CY + 0.02, W = cos(b) * r - R
    // ограненный камень в оправе, между камнями по жемчужине
    const c = Math.abs(b) - step / 2
    return min(max((abs(U) + abs(V) * 1.2 - 0.1) * 0.65, abs(W) - 0.1 + (abs(U) + abs(V)) * 0.5), max(abs(hypot(U, V) - 0.125) - 0.02, abs(W) - 0.07), hypot(sin(c) * r, V, cos(c) * r - R - 0.05) - 0.045)
  }
  return S.join(wall, rims, spike, gems)
})())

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
  S.near(0, 8.2, 0, 1.6, S.join(S.cut(S.join(head, beard, moustache), mouthGap, 0.02), S.cut(hair, S.egg(0, 8.2, 0.66, 0.44, 0.78, 0.62), 0.05))), crown
)

export default {
  name: 'k',
  // Лёгкая неровность старого камня поверх всего
  clay: S.join(pedestal(), S.push(figure, (x, y, z) => 0.022 * S.noise(x * 3, y * 3, z * 3))),
  lo: [-2.7, -0.1, -2.7], hi: [2.7, 10.4, 2.7], triangles: 80000
}
