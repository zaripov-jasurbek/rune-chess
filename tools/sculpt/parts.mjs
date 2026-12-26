// Общие детали: их используют все фигуры, чтобы набор был в одном стиле.
import * as S from './sdf.mjs'
const {abs, sin, cos, PI, hypot, atan2, floor, max, min} = S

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
  return S.push(S.join(low, mid, top), (x, y, z) => (hypot(x, z) > R * 0.7 ? b1(x, y, z) + b2(x, y, z) : 0) + S.noise(x * 2.2, y * 2.2, z * 2.2) * 0.05)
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
export const cloak = ({top, bottom, rx, rz, open, folds = 6, thick = 0.09, cz = 0, sign}) => (x, y, z) => {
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
  const mark = sign && abs(s) < 1.4 ? 0.06 * crest(u / sign.r, v / sign.r) : 0
  const d = abs((hypot(x / X, (z - cz) / Z) - 1) * m - fold) - thick - trim - mark
  // Скругляем рёбра кромки: острый край на сетке получается рваным
  return -S.smin(-max(d * 0.72, y - top), -max(side, bottom - y), 0.09)
}

/** Горностаевая пелерина на плечах: спереди короче и расходится клином open(t) */
export const mantle = ({top, drop, rx, rz, open, cz = 0}) => (x, y, z) => {
  const s = atan2(x, cz - z), a = PI - abs(s)
  const hem = top - drop * (a < 1.6 ? S.mix(0.72, 1, S.smooth(0.4, 1.6, a)) : 1) + 0.09 * abs(sin(s * 5.5)) + 0.05 * S.noise(s * 22, 1, 2)
  const t = S.clamp((top - y) / drop)
  const X = S.mix(rx[0], rx[1], Math.sqrt(t)), Z = S.mix(rz[0], rz[1], Math.sqrt(t))
  const fur = 0.05 * sin(s * 34 + 2.2 * sin(y * 6 + s * 9)) * (0.5 + 0.5 * sin(y * 11 + s * 13)) + 0.07 * S.noise(s * 9, y * 4, 5)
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
  const back = S.push(S.egg(r * 0.45, 0, r * 0.1, r * 0.85, r * 0.95, r * 0.95), (x, y, z) => 0.018 * S.smooth(0.03, 0.01, abs(((x * 7) % 1) - 0.5)))
  const fingers = [0, 1, 2, 3].map(i => {
    const y = r * (0.68 - i * 0.45), w = r * (i === 3 ? 0.2 : 0.235)
    return S.join(
      S.limb([r * 0.8, y, r * 0.75], [r * 0.05, y, r * 1.08], w, w * 0.95),
      S.limb([r * 0.05, y, r * 1.08], [-r * 0.75, y - 0.01, r * 0.75], w * 0.95, w * 0.85),
      S.ball(r * 0.82, y, r * 0.78, w * 1.18), S.ball(r * 0.05, y, r * 1.1, w * 1.12))
  })
  const thumb = S.limb([r * 0.3, r * 0.75, r * 0.2], [-r * 0.6, r * 1.0, r * 0.75], r * 0.25, r * 0.2)
  const cuff = S.push(S.limb([r * 1.0, -r * 0.05, -r * 0.35], [r * 1.9, -r * 0.1, -r * 1.05], r * 0.8, r * 1.35), (x, y, z) => {
    const l = (x - r) * 0.78 - (z + r * 0.35) * 0.62
    return 0.03 * S.smooth(0.035, 0.02, abs(l - r * 1.15)) + 0.03 * S.smooth(0.035, 0.02, abs(l - r * 0.75))
  })
  return S.near(cx, cy, cz, r * 3.6, S.at(S.join(S.blend(0.03, back, thumb), ...fingers, cuff), cx, cy, cz, 0, turn, 0))
}

/** Голова без волос: лоб, глазницы, нос, скулы, губы. Лицо смотрит в +z. */
export const face = (cy, cz, s = 1, stern = 1) => {
  const p = (x, y, z) => [x * s, cy + y * s, cz + z * s]
  const skull = S.egg(...p(0, 0.14, -0.04), 0.5 * s, 0.6 * s, 0.56 * s)
  const jaw = S.egg(...p(0, -0.26, 0.1), 0.38 * s, 0.42 * s, 0.42 * s)
  const brow = S.mirror(S.limb(p(0.05, 0.13, 0.5), p(0.33, 0.19, 0.36), 0.085 * s, 0.06 * s))
  const cheek = S.mirror(S.egg(...p(0.25, -0.1, 0.36), 0.14 * s, 0.11 * s, 0.13 * s))
  const nose = S.blend(0.05 * s, S.limb(p(0, 0.09, 0.51), p(0, -0.13, 0.66), 0.05 * s, 0.075 * s), S.mirror(S.ball(...p(0.065, -0.15, 0.57), 0.055 * s)))
  let f = S.blend(0.12 * s, skull, jaw, cheek)
  f = S.cut(f, S.mirror(S.egg(...p(0.19, 0.035, 0.52), 0.13 * s, 0.075 * s, 0.13 * s)), 0.05 * s) // глазницы
  f = S.blend(0.06 * s, f, brow, nose)
  // Зрачки, мешки под глазами, морщины на лбу
  const eye = S.cut(S.mirror(S.egg(...p(0.18, 0.025, 0.39), 0.095 * s, 0.06 * s, 0.085 * s)), S.mirror(S.ball(...p(0.172, 0.03, 0.485), 0.026 * s)), 0.01)
  const lid = S.mirror(S.limb(p(0.09, 0.075, 0.46), p(0.28, 0.07, 0.4), 0.022 * s * stern, 0.02 * s))
  const bag = S.mirror(S.limb(p(0.1, -0.035, 0.455), p(0.27, -0.02, 0.4), 0.022 * s, 0.018 * s))
  f = S.blend(0.02 * s, f, bag)
  f = S.push(S.join(f, eye, lid), (x, y, z) => {
    const u = x / s, v = (y - cy) / s
    if (z < cz || v < 0.05) return 0
    const lines = v > 0.24 ? 0.014 * sin(v * 62 + 0.8 * cos(u * 6)) * S.smooth(0.36, 0.15, abs(u)) : 0
    const frown = -0.022 * S.smooth(0.022, 0.006, abs(abs(u) - 0.05 - (v - 0.2) * 0.15)) * S.smooth(0.12, 0.2, v) * S.smooth(0.34, 0.25, v)
    const hairs = v < 0.27 ? 0.014 * sin((u > 0 ? u : -u) * 70 + v * 40) * S.smooth(0.05, 0.08, abs(u)) * S.smooth(0.08, 0.13, v) : 0
    return (lines + frown + hairs) * s
  })
  const mouth = S.limb(p(-0.13, -0.3, 0.49), p(0.13, -0.3, 0.49), 0.018 * s)
  const lips = S.blend(0.03 * s, S.limb(p(-0.1, -0.27, 0.47), p(0.1, -0.27, 0.47), 0.035 * s), S.limb(p(-0.08, -0.335, 0.47), p(0.08, -0.335, 0.47), 0.04 * s))
  return S.near(0, cy, cz, 0.95 * s, S.cut(S.blend(0.04 * s, f, lips), mouth, 0.02 * s))
}
