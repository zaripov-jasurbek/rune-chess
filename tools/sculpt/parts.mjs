// Общие детали: их используют все фигуры, чтобы набор был в одном стиле.
import * as S from './sdf.mjs'
const {abs, sin, cos, PI, hypot, atan2, floor, max, min, mix, smooth} = S

export const FLOOR = 1.4 // верх постамента, здесь стоят ноги

const groove = (d, w) => -w * S.smooth(w * 1.6, 0, abs(d))
/** Круглый каменный постамент: кладка, а между поясами место под руны (y 0.52..0.98) */
export const pedestal = (R = 2.5) => {
  const low = S.cyl(0, 0, 0, 0.46, R, 0.09)
  const mid = S.cyl(0, 0, 0.3, 1.2, R * 0.9, 0.03)
  const top = S.cyl(0, 0, 1.02, FLOOR, R * 0.95, 0.08)
  const bricks = (n, y0, y1, shift) => (x, y, z) => {
    if (y < y0 || y > y1) return 0
    const a = (atan2(x, z) / (2 * PI)) * n + shift
    return groove(((a - floor(a) - 0.5) * 2 * PI * R) / n, 0.035)
  }
  const b1 = bricks(14, -1, 0.5, 0), b2 = bricks(12, 1.0, 1.5, 0.3)
  // Верх вымощен: круг плит у края, внутри второй круг со сдвигом
  const paving = (x, y, z) => {
    if (y < FLOOR - 0.12) return 0
    const r = hypot(x, z), a = atan2(x, z) / (2 * PI), n = r > R * 0.66 ? 12 : 7, c = a * n + (r > R * 0.66 ? 0.3 : 0.1)
    const seam = min(abs(r - R * 0.66), r > R * 0.3 ? abs(c - Math.round(c)) * 2 * PI * r / n : 9, abs(r - R * 0.3))
    return -0.045 * smooth(0.055, 0.015, seam)
  }
  const chips = (x, y, z) => {
    const rim = max(smooth(R * 0.88, R * 0.93, hypot(x, z)) * (smooth(0.16, 0.08, abs(y - FLOOR)) + smooth(0.14, 0.06, abs(y - 0.46))), 0)
    return rim > 0 ? -0.16 * rim * smooth(0.14, 0.3, S.noise(x * 2.7 + 9, y * 2, z * 2.7)) : 0
  }
  return S.push(S.join(low, mid, top), (x, y, z) => (hypot(x, z) > R * 0.7 ? b1(x, y, z) + b2(x, y, z) + chips(x, y, z) : 0) + paving(x, y, z) + S.noise(x * 2.2, y * 2.2, z * 2.2) * 0.05 + S.noise(x * 8, y * 8, z * 8) * 0.012)
}

/** Резьба: завиток радиуса R с шагом p, возвращает высоту рельефа */
export const curl = (u, v, R, h = 0.035, p = 0.13, spin = 1) => {
  const r = hypot(u, v)
  if (r > R) return 0
  const q = r / p - (spin * atan2(v, u)) / (2 * PI)
  return h * S.smooth(0.3, 0.12, abs(q - Math.round(q))) * S.smooth(R, R - 0.03, r)
}
/** Резьба: плетёнка вдоль полосы, across отсчитывается от её середины */
export const braid = (along, across, w, h = 0.03) => {
  const s = sin(along * 9) * w
  return h * max(S.smooth(0.04, 0.018, abs(across - s)), S.smooth(0.04, 0.018, abs(across + s)))
}
/** Герб: королевская корона в двойном круге, радиус 1 */
export const crest = (u, v) => {
  const r = hypot(u, v), U = abs(u)
  const on = d => S.smooth(0.03, -0.03, d)
  const band = max(U - 0.46, abs(v + 0.36) - 0.075)
  const slant = 0.46 + (v + 0.22) * 0.22 // корона расширяется кверху
  const teeth = 0.02 + 0.34 * abs(1 - 2 * ((U / slant + 0.5) % 1)) + (U < slant / 2 ? 0.1 : 0)
  const body = max(U - slant, -0.22 - v, (v - teeth) * 0.55)
  const pearls = min(hypot(u, v - 0.56) - 0.075, hypot(U - 0.56, v - 0.43) - 0.07)
  return max(on(band), on(body), on(pearls), S.smooth(0.07, 0.04, abs(r - 0.92)), S.smooth(0.045, 0.02, abs(r - 0.77)))
}
/** Пила с мягким возвратом: ряд находящих друг на друга пластин, -0.5..0.5 */
export const saw = t => { const f = t - floor(t); return f < 0.82 ? 0.5 - f / 0.82 : (f - 0.82) / 0.18 - 0.5 }

/** Плащ за спиной: r(t) задаёт полуоси, open(t) половину выреза спереди в радианах */
export const cloak = ({top, bottom, rx, rz, open, folds = 6, thick = 0.09, cz = 0, sign, field}) => (x, y, z) => {
  const t = S.clamp((top - y) / (top - bottom))
  const X = rx(t), Z = rz(t), m = min(X, Z)
  const a = atan2(x, z - cz)
  const s = atan2(x, cz - z) // 0 посередине спины
  const side = (open(t) - abs(a)) * m * 0.8
  const u = s * X * 0.85, v = y - (sign?.y ?? 0)
  const calm = sign ? S.smooth(sign.r * 1.5, sign.r * 0.9, hypot(u, v)) : 0
  // Тяжёлая ткань: круглые валики, между ними узкие впадины. Внизу складок больше.
  const p = s * folds + 0.35 * sin(y * 0.75 + s * 2) + 0.2 * sin(s * 5)
  const main = 1 - (1 - abs(cos(p))) ** 1.5
  const small = 1 - abs(sin(p * 2 + 0.5))
  const amp = (0.06 + 0.26 * S.smooth(0.05, 0.9, t)) * (1 - 0.8 * calm)
  const fold = amp * (main - 0.55) - 0.09 * small * small * S.smooth(0.35, 1, t) * (1 - calm)
  const edge = max(side, bottom - y)
  const band = S.smooth(-0.5, -0.46, edge)
  const along = side > bottom - y ? y : s * X
  const trim = band * (0.03 + braid(along, edge + 0.27, 0.085, 0.045)) + 0.03 * S.smooth(0.04, 0.02, abs(edge + 0.46)) + 0.035 * S.smooth(-0.09, -0.06, edge)
  const mark = sign && abs(s) < 1.4 ? 0.06 * (sign.art ?? crest)(u / sign.r, v / sign.r) : 0
  const crease = 0.05 * S.noise(s * 13 + y * 0.8, y * 1.1, 3) * smooth(0.05, 0.3, t) * (1 - calm)
  let pattern = 0
  if (field && calm < 1 && edge < -0.6) {
    // Мелкий тканый узор в шахматном порядке, ближе к кромке тает
    const row = Math.round(v / 0.52), c = s / 0.26 + (row % 2) * 0.5, i = Math.round(c)
    pattern = 0.04 * field((c - i) * 0.26 * X * 0.85, v - row * 0.52) * smooth(-0.6, -0.72, edge) * (1 - calm) * smooth(0.08, 0.2, t)
  }
  const d = abs((hypot(x / X, (z - cz) / Z) - 1) * m - fold - crease) - thick - trim - mark - pattern
  // Скругляем рёбра кромки: острый край на сетке получается рваным
  return -S.smin(-max(d * 0.72, y - top), -max(side, bottom - y), 0.09)
}

/** Горностаевая пелерина на плечах: спереди короче и расходится клином open(t) */
export const mantle = ({top, drop, rx, rz, open, cz = 0}) => (x, y, z) => {
  const s = atan2(x, cz - z), a = PI - abs(s)
  const hem = top - drop * (a < 1.6 ? S.mix(0.72, 1, S.smooth(0.4, 1.6, a)) : 1) + 0.09 * abs(sin(s * 5.5)) + 0.05 * S.noise(s * 22, 1, 2)
  const t = S.clamp((top - y) / drop)
  const X = S.mix(rx[0], rx[1], Math.sqrt(t)), Z = S.mix(rz[0], rz[1], Math.sqrt(t))
  const fur = 0.05 * sin(s * 34 + 2.2 * sin(y * 6 + s * 9)) * (0.5 + 0.5 * sin(y * 11 + s * 13)) + 0.07 * S.noise(s * 9, y * 4, 5) + 0.03 * sin(s * 78 + 3 * sin(y * 5 + s * 11))
  // Хвостики горностая в шахматном порядке
  const row = floor((y - 6) / 0.3), v = (y - 6) / 0.3 - row - 0.5
  const c = s * 3.6 + (row % 2) * 0.5, u = c - Math.round(c)
  const tail = 0.08 * S.smooth(1, 0.55, hypot(u / 0.13, v / 0.36))
  const d = abs((hypot(x / X, (z - cz) / Z) - 1) * min(X, Z)) - 0.14 - fur * 0.55 - tail
  return -S.smin(-max(d * 0.7, y - top), -max(hem - y, (open(t) - a) * 0.7), 0.1)
}

/** Наплечник: купол с желобками раковиной и три находящие пластины с заклёпками (для +x) */
export const pauldron = (x0, y0, z0, s = 1) => {
  const plate = (dx, dy, r, first) => {
    const cx = x0 + dx * s, cy = y0 + dy * s
    const o = S.egg(cx, cy, z0, 0.62 * r * s, 0.42 * r * s, 0.66 * r * s)
    const low = cy - 0.2 * s
    const f = S.push(o, (x, y, z) => {
      const a = atan2(z - z0, x - cx), e = y - low
      let k = 0.055 * S.smooth(0.075, 0.045, e) // отогнутый край
      const b = (a / (2 * PI)) * 16
      k += 0.035 * S.smooth(1, 0.5, hypot(((b - Math.round(b)) * 2 * PI * 0.62 * s) / 16 / 0.045, (e - 0.13) / 0.045))
      if (first) k += 0.05 * (abs(cos(a * 7)) - 0.6) * S.smooth(0.24, 0.32, e) * S.smooth(0.05, 0.25, hypot(x - cx, z - z0)) + 0.03 * S.smooth(0.03, 0.015, abs(e - 0.22))
      return k
    })
    return (x, y, z) => max(f(x, y, z) * 0.85, low - y)
  }
  return S.near(x0 + 0.1, y0 - 0.1, z0, 1.05 * s, S.join(plate(0, 0.08, 1, true), plate(0.12, -0.19, 0.95), plate(0.2, -0.44, 0.88), plate(0.24, -0.67, 0.8)))
}

/** Кисть в латной перчатке, сжатая вокруг вертикальной рукояти в точке c */
export const fist = (c, r = 0.27, turn = 0) => {
  const [cx, cy, cz] = c
  const back = S.push(S.egg(r * 0.45, 0, r * 0.1, r * 0.85, r * 0.95, r * 0.95), (x, y, z) => r * 0.07 * saw((x - z * 0.6) / r * 1.6) + r * 0.05 * smooth(r * 0.12, r * 0.04, abs(y - r * 0.05)))
  const fingers = [0, 1, 2, 3].map(i => {
    const y = r * (0.69 - i * 0.45), w = r * [0.225, 0.24, 0.232, 0.2][i], out = r * [0, 0.05, 0.03, -0.05][i], tip = y - r * 0.05
    // Три фаланги, на каждой заходящая пластинка
    const a = [r * 0.86, y, r * 0.66], b = [r * 0.42, y - r * 0.01, r * 1.06 + out], c = [-r * 0.18, y - r * 0.03, r * 1.08 + out], d = [-r * 0.78, tip, r * 0.7]
    const bone = (p, q, r1, r2) => { const L = hypot(q[0] - p[0], q[2] - p[2]), ux = (q[0] - p[0]) / L, uz = (q[2] - p[2]) / L; return S.push(S.limb(p, q, r1, r2), (x, _, z) => { const t = S.clamp(((x - p[0]) * ux + (z - p[2]) * uz) / L); return r * 0.03 * smooth(0.12, 0.04, abs(t - 0.5)) }) }
    return S.join(bone(a, b, w * 1.02, w), bone(b, c, w, w * 0.96), bone(c, d, w * 0.96, w * 0.78),
      S.egg(a[0], a[1], a[2], w * 1.18, w * 1.0, w * 1.16), S.egg(b[0], b[1], b[2], w * 1.04, w * 0.95, w * 1.04), S.egg(c[0], c[1], c[2], w * 1.0, w * 0.92, w * 1.0))
  })
  const thumb = S.limb([r * 0.3, r * 0.75, r * 0.2], [-r * 0.6, r * 1.0, r * 0.75], r * 0.25, r * 0.2)
  const cuff = S.push(S.limb([r * 1.0, -r * 0.05, -r * 0.35], [r * 1.9, -r * 0.1, -r * 1.05], r * 0.8, r * 1.35), (x, y, z) => {
    const l = (x - r) * 0.78 - (z + r * 0.35) * 0.62
    return 0.03 * S.smooth(0.035, 0.02, abs(l - r * 1.15)) + 0.03 * S.smooth(0.035, 0.02, abs(l - r * 0.75))
  })
  return S.near(cx, cy, cz, r * 3.6, S.at(S.join(S.blend(0.03, back, thumb), ...fingers, cuff), cx, cy, cz, 0, turn, 0))
}

/** Голова без волос: лоб, глазницы, нос, скулы, губы. Лицо смотрит в +z. age 0 молодое и гладкое, 1 старое */
export const face = (cy, cz, s = 1, stern = 1, age = 1) => {
  const p = (x, y, z) => [x * s, cy + y * s, cz + z * s]
  const skull = S.egg(...p(0, 0.14, -0.04), 0.5 * s, 0.6 * s, 0.56 * s)
  const jaw = S.egg(...p(0, -0.26, 0.1), S.mix(0.33, 0.38, age) * s, 0.42 * s, S.mix(0.4, 0.42, age) * s)
  const brow = S.mirror(S.limb(p(0.05, 0.13, 0.5), p(0.33, 0.19, 0.36), S.mix(0.055, 0.085, age) * s, S.mix(0.04, 0.06, age) * s))
  const cheek = S.mirror(S.egg(...p(0.25, -0.1, 0.36), 0.14 * s, 0.11 * s, 0.13 * s))
  const nose = S.blend(0.05 * s, S.limb(p(0, 0.09, 0.51), p(0, -0.13, 0.66), 0.05 * s, 0.075 * s), S.mirror(S.ball(...p(0.065, -0.15, 0.57), 0.055 * s)))
  let f = S.blend(0.12 * s, skull, jaw, cheek)
  f = S.cut(f, S.mirror(S.egg(...p(0.19, 0.035, 0.52), 0.13 * s, 0.075 * s, 0.13 * s)), 0.05 * s) // глазницы
  f = S.blend(0.06 * s, f, brow, nose)
  // Зрачки, мешки под глазами, морщины на лбу
  const eye = S.cut(S.mirror(S.egg(...p(0.18, 0.025, 0.39), 0.095 * s, 0.06 * s, 0.085 * s)), S.mirror(S.ball(...p(0.172, 0.03, 0.485), 0.026 * s)), 0.01)
  const lid = S.mirror(S.limb(p(0.09, 0.075, 0.46), p(0.28, 0.07, 0.4), 0.022 * s * stern, 0.02 * s))
  const bag = S.mirror(S.limb(p(0.1, -0.035, 0.455), p(0.27, -0.02, 0.4), 0.022 * s, 0.018 * s))
  if (age > 0.5) f = S.blend(0.02 * s, f, bag)
  f = S.push(S.join(f, eye, lid), (x, y, z) => {
    const u = x / s, v = (y - cy) / s
    if (z < cz || v < 0.05) return 0
    const lines = v > 0.24 ? 0.014 * sin(v * 62 + 0.8 * cos(u * 6)) * S.smooth(0.36, 0.15, abs(u)) : 0
    const frown = -0.022 * S.smooth(0.022, 0.006, abs(abs(u) - 0.05 - (v - 0.2) * 0.15)) * S.smooth(0.12, 0.2, v) * S.smooth(0.34, 0.25, v)
    const hairs = v < 0.27 ? 0.014 * sin((u > 0 ? u : -u) * 70 + v * 40) * S.smooth(0.05, 0.08, abs(u)) * S.smooth(0.08, 0.13, v) : 0
    return (lines * age + frown * age + hairs) * s
  })
  const mouth = S.limb(p(-0.13, -0.3, 0.49), p(0.13, -0.3, 0.49), 0.018 * s)
  const lips = S.blend(0.03 * s, S.limb(p(-0.1, -0.27, 0.47), p(0.1, -0.27, 0.47), 0.035 * s), S.limb(p(-0.08, -0.335, 0.47), p(0.08, -0.335, 0.47), 0.04 * s))
  return S.near(0, cy, cz, 0.95 * s, S.cut(S.blend(0.04 * s, f, lips), mouth, 0.02 * s))
}

/** Корона: обод с камнями и лилиями. CY середина обода, h высота зубцов, low высота каждого второго */
export const crown = ({CY, R, N = 8, h = 1, low = 0.82, cz = -0.02}) => {
  const wall = S.both(S.shell((x, y, z) => hypot(x, z - cz) - R - (y - CY) * 0.16, 0.05), (x, y) => abs(y - CY - 0.06) - 0.24)
  const rims = S.join(S.ring(0, CY - 0.17, cz, R - 0.02, 0.055), S.ring(0, CY + 0.12, cz, R + 0.03, 0.045))
  const spike = (x, y, z) => {
    // одна «лилия», повторённая по кругу
    const a = atan2(x, z - cz), step = (2 * PI) / N
    const b = a - Math.round(a / step) * step, r = hypot(x, z - cz)
    const u = sin(b) * r, v = cos(b) * r - R - 0.06
    const tall = Math.round(a / step) % 2 ? low : h
    const Y = (y - CY - 0.2) / tall, U = abs(u)
    // лепесток-остриё, два завитка по бокам, перехват и жемчужина
    const petal = max(S.egg(0, 0.4, 0.03, 0.13, 0.36, 0.075)(u, Y, v), U + (Y - 0.4) * 0.42 - 0.15) - 0.02 * smooth(0.03, 0.01, U)
    const side = min(S.limb([0.03, 0.06, 0.02], [0.19, 0.3, 0.03], 0.055, 0.06)(U, Y, v), S.limb([0.19, 0.3, 0.03], [0.245, 0.17, 0.05], 0.06, 0.04)(U, Y, v))
    return min(S.smin(petal, side, 0.02), S.box(0, 0.12, 0.03, 0.13, 0.035, 0.08, 0.02)(u, Y, v), S.ball(0, 0.79, 0.04, 0.06)(u, Y, v)) * 0.8
  }
  const gems = (x, y, z) => {
    const a = atan2(x, z - cz), step = (2 * PI) / N
    const b = a - Math.round(a / step) * step, r = hypot(x, z - cz)
    const U = sin(b) * r, V = y - CY + 0.02, W = cos(b) * r - R
    // ограненный камень в оправе, между камнями по жемчужине
    const c = Math.abs(b) - step / 2
    return min(max((abs(U) + abs(V) * 1.2 - 0.1) * 0.65, abs(W) - 0.1 + (abs(U) + abs(V)) * 0.5), max(abs(hypot(U, V) - 0.125) - 0.02, abs(W) - 0.07), hypot(sin(c) * r, V, cos(c) * r - R - 0.05) - 0.045)
  }
  return S.near(0, CY + 0.32, cz, 1 + 0.5 * h, S.join(wall, rims, spike, gems))
}

/** Знак: восьмилепестковый цветок в двойном круге, радиус 1 */
export const flower = (u, v) => {
  const r = hypot(u, v), a = atan2(u, v)
  const petal = q => smooth(0.05, -0.04, r - q)
  const outer = petal(0.36 + 0.3 * abs(cos(a * 4))), vein = 0.5 * smooth(0.06, 0.02, abs(sin(a * 4)) * r * 0.25) * smooth(0.25, 0.3, r)
  return max(outer - vein * outer, smooth(0.24, 0.16, r) * 1.5, smooth(0.07, 0.04, abs(r - 0.92)), smooth(0.045, 0.02, abs(r - 0.77)))
}

/** Коса из трёх прядей: path(y) даёт [x, z], r(t) толщину, t от 0 сверху до 1 внизу */
export const plait = ({top, bottom, path, r, turns = 5}) => (x, y, z) => {
  const t = S.clamp((top - y) / (top - bottom)), [cx, cz] = path(y), w = r(t)
  let d = 9
  for (let i = 0; i < 3; i++) {
    const p = t * turns * PI * 2 + (i * PI * 2) / 3
    const e = hypot(x - cx - sin(p) * w * 0.75, (z - cz - sin(p * 2) * w * 0.4) * 1.05) - w * 0.62
    if (e < d) d = e
  }
  d -= 0.012 * sin((x - cx) * 60 + y * 25)
  return max(d * 0.6, y - top, bottom - y)
}

/** Рука в тонкой перчатке: пальцы вытянуты к -x и чуть согнуты вниз, тыл смотрит в +z */
export const palm = (px, py, pz, s = 1, rx = 0, ry = 0, rz = 0) => S.near(px, py, pz, 0.8 * s, S.at((X, Y, Z) => {
  const x = X / s, y = Y / s, z = Z / s
  let d = S.smin(S.egg(0.1, 0, 0, 0.26, 0.2, 0.115)(x, y, z), S.limb([0.3, 0, 0], [0.5, 0, -0.03], 0.13, 0.15)(x, y, z), 0.08)
  for (let i = 0; i < 4; i++) {
    const v = 0.13 - i * 0.092, l = i === 1 ? 0.03 : i === 3 ? -0.05 : 0
    const f = min(S.limb([-0.06, v, 0.03], [-0.25 - l, v - 0.03, 0.02], 0.058, 0.054)(x, y, z), S.limb([-0.25 - l, v - 0.03, 0.02], [-0.42 - l, v - 0.075, -0.06], 0.054, 0.042)(x, y, z))
    d = S.smin(d, f - 0.012 * smooth(0.035, 0.01, abs(x + 0.25 + l)), 0.014)
  }
  return S.smin(d, S.limb([0.14, 0.17, 0.02], [-0.12, 0.25, 0.04], 0.065, 0.05)(x, y, z), 0.05) * s
}, px, py, pz, rx, ry, rz))

/** Молодое спокойное лицо: мягкие скулы, тонкий нос, полуопущенные веки */
export const maiden = (cy, cz, s = 1) => S.near(0, cy, cz, 0.95 * s, (() => {
  const f1 = S.blend(0.14, S.egg(0, 0.14, -0.04, 0.47, 0.58, 0.54), S.egg(0, -0.2, 0.08, 0.33, 0.4, 0.4), S.ball(0, -0.42, 0.33, 0.12), S.mirror(S.egg(0.22, -0.1, 0.36, 0.13, 0.12, 0.11)))
  const f2 = S.cut(f1, S.mirror(S.egg(0.185, 0.045, 0.56, 0.14, 0.075, 0.13)), 0.09)
  const f3 = S.blend(0.05, f2, S.mirror(S.limb([0.07, 0.165, 0.475], [0.18, 0.195, 0.435], 0.022, 0.028)), S.mirror(S.limb([0.18, 0.195, 0.435], [0.31, 0.14, 0.34], 0.028, 0.02)),
    S.limb([0, 0.08, 0.485], [0, -0.1, 0.565], 0.036, 0.05), S.mirror(S.ball(0.045, -0.118, 0.518, 0.036)), S.egg(0, -0.17, 0.46, 0.05, 0.05, 0.05))
  const eye = S.mirror(S.egg(0.178, 0.02, 0.4, 0.1, 0.055, 0.085))
  const lid = S.mirror(S.blend(0.02, S.limb([0.085, 0.03, 0.465], [0.18, 0.052, 0.478], 0.018, 0.022), S.limb([0.18, 0.052, 0.478], [0.28, 0.02, 0.4], 0.022, 0.016)))
  const lips = S.join(S.mirror(S.limb([0.022, -0.25, 0.484], [0.125, -0.274, 0.43], 0.03, 0.012)), S.limb([-0.045, -0.312, 0.468], [0.045, -0.312, 0.468], 0.035))
  const f = S.join(f3, eye, lid, S.blend(0.018, f3, lips))
  return (x, y, z) => f(x / s, (y - cy) / s, (z - cz) / s) * s
})())

/** Широкий рукав: полотно висит под предплечьем и раскрывается к кисти */
export const sleeve = (E2, E3, {drop: long = 1.35, r0 = 0.3, r1 = 0.27} = {}) => {
  const dx = E3[0] - E2[0], dz = E3[2] - E2[2], L = hypot(dx, dz), ux = dx / L, uz = dz / L
  const body = (pad, drop0, end) => (x, y, z) => {
    const s = (x - E2[0]) * ux + (z - E2[2]) * uz, t = S.clamp(s / L), w = -(x - E2[0]) * uz + (z - E2[2]) * ux
    const v = y - mix(E2[1], E3[1], t), drop = drop0 + long * t ** 1.4
    const r = mix(r0, r1, t) - 0.05 * S.clamp(-v / 1.5) + pad
    const ripple = pad ? 0 : (0.07 * (abs(sin(s * 5.5 + 0.5 * sin(v * 2.2) + 0.5)) ** 0.7 - 0.6) + 0.03 * S.noise(s * 7, v * 2, 4)) * smooth(-0.05, -0.6, v) * smooth(-drop - 0.12, -drop + 0.25, v)
    const q = hypot(w - 0.1 * sin(v * 3) * t, v > 0 ? v : v < -drop ? v + drop : 0, min(s, 0)) - r - ripple
    return -S.smin(-q * 0.8, L * end - s, 0.14)
  }
  const outer = body(0, 0.1, 0.86), inner = body(-0.1, -0.2, 1.2) // полость длиннее рукава, иначе на срезе останется плёнка
  return S.near((E2[0] + E3[0]) / 2, (E2[1] + E3[1]) / 2 - 0.4, (E2[2] + E3[2]) / 2, 1.7, (x, y, z) => {
    const s = (x - E2[0]) * ux + (z - E2[2]) * uz, v = y - mix(E2[1], E3[1], S.clamp(s / L))
    const rim = 0.045 * smooth(0.66, 0.7, s / L) + 0.04 * smooth(0.03, 0.015, abs(s / L - 0.64)) + 0.04 * smooth(0.025, 0.012, abs(s / L - 0.46)) + smooth(0.45, 0.47, s / L) * smooth(0.65, 0.63, s / L) * braid(v * 0.9, (s / L - 0.55) * L, 0.07, 0.035) + smooth(0.68, 0.7, s / L) * 0.022 * abs(sin(v * 17))
    return -S.smin(-(outer(x, y, z) - rim), max(inner(x, y, z), L * 0.45 - s), 0.04)
  })
}

const strands = (f, k, calm) => (x, y, z) => (calm ? mix(0.3, 1, smooth(8.25, 7.75, y)) : 1) * (f * (1 - 2 * abs(sin(x * k * 0.5 + 0.9 * sin(y * 2.6 + abs(x) * 3) + 0.25 * sin(y * 7))) ** 0.7) + f * 0.35 * sin(x * k * 2.3 + 2 * sin(y * 3.1)))
/** Борода и усы для лица face(cy, cz), long удлиняет бороду */
export const whiskers = (cy, cz, long = 0) => {
  const beard = S.near(0, 7.6 - long / 2, 0.5, 1.3 + long / 2, S.push(S.blend(0.14,
  S.limb([0, 7.86, 0.5], [0, 6.85 - long, 0.92 - long * 0.05], 0.37, 0.1),
  S.mirror(S.limb([0.3, 8.0, 0.36], [0.2 - long * 0.05, 7.05 - long * 0.8, 0.82], 0.24, 0.1)),
  S.mirror(S.limb([0.44, 8.38, 0.12], [0.38, 7.9, 0.32], 0.1, 0.2))
), strands(0.045, 27, true)))
  const moustache = S.near(0, 8.05, 0.7, 0.6, S.push(S.mirror(S.blend(0.05,
  S.limb([0.03, 8.07, 0.76], [0.23, 7.97, 0.75], 0.085, 0.085), S.limb([0.23, 7.97, 0.75], [0.4, 7.66, 0.7], 0.085, 0.03))), strands(0.016, 34)))
  return S.at(S.join(beard, moustache), 0, cy - 8.3, cz - 0.12)
}

/** Мелкие узоры ткани: 0..1, u и v от середины знака */
export const quatrefoil = (u, v) => max(smooth(0.02, -0.01, min(hypot(abs(u) - 0.055, v), hypot(u, abs(v) - 0.055)) - 0.042), 0)
export const sprig = (u, v) => { const r = hypot(u, v), a = atan2(u, v); return max(smooth(0.015, -0.015, r - 0.05 - 0.05 * abs(cos(a * 2.5))), smooth(0.03, 0.015, hypot(u, v + 0.15))) }
export const spark = (u, v) => smooth(0.015, -0.015, max(abs(u) - 0.05 * smooth(0.13, -0.06, v) * smooth(-0.11, -0.05, v), abs(v) - 0.12))
/** Стёжка ромбами: s шаг, возвращает глубину шва 0..1 и бусину в перекрестье */
export const quilt = (u, v, s) => {
  const p = (u + v) / s, q = (u - v) / s, a = abs(p - Math.round(p)), c = abs(q - Math.round(q))
  return smooth(0.13, 0.03, min(a, c)) - 1.9 * smooth(0.24, 0.12, hypot(a, c))
}
