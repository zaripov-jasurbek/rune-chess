// Цифровая глина: каждая форма это функция расстояния f(x,y,z), <0 внутри.
export const {abs, min, max, sqrt, sin, cos, PI, hypot, atan2, floor, exp} = Math
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const len = (x, y, z) => sqrt(x * x + y * y + z * z)

// ---- формы ----
export const ball = (cx, cy, cz, r) => (x, y, z) => len(x - cx, y - cy, z - cz) - r
export const egg = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  x -= cx; y -= cy; z -= cz
  const a = len(x / rx, y / ry, z / rz)
  const b = len(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return b < 1e-6 ? -min(rx, ry, rz) : (a * (a - 1)) / b
}
/** Конус со скруглением: r1 у точки a, r2 у точки b */
export const limb = (a, b, r1, r2 = r1) => {
  const [ax, ay, az] = a
  const dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az
  const q = dx * dx + dy * dy + dz * dz
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az
    const t = clamp((px * dx + py * dy + pz * dz) / q)
    return len(px - dx * t, py - dy * t, pz - dz * t) - mix(r1, r2, t)
  }
}
export const box = (cx, cy, cz, hx, hy, hz, r = 0.03) => (x, y, z) => {
  const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r, c = abs(z - cz) - hz + r
  return len(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r
}
export const cyl = (cx, cz, y0, y1, r, e = 0.04) => (x, y, z) => {
  const a = hypot(x - cx, z - cz) - r + e, b = abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + e
  return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e
}
export const ring = (cx, cy, cz, R, r, sx = 1, sz = 1) => (x, y, z) => {
  const q = hypot((x - cx) / sx, (z - cz) / sz) - R
  return (hypot(q, y - cy) - r) * 1
}

// ---- соединения ----
export const join = (...f) => (x, y, z) => { let d = 1e9; for (let i = 0; i < f.length; i++) { const v = f[i](x, y, z); if (v < d) d = v } return d }
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
export const blend = (k, ...f) => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k); return d }
export const cut = (a, b, k = 0.03) => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k)
export const both = (a, b) => (x, y, z) => max(a(x, y, z), b(x, y, z))
export const mirror = f => (x, y, z) => f(abs(x), y, z)
export const push = (f, amount) => (x, y, z) => f(x, y, z) - amount(x, y, z)
/** Мелкая неровность: вдали от поверхности её не считаем, она там не нужна */
export const rough = (f, amount) => (x, y, z) => { const d = f(x, y, z); return d > 0.1 || d < -0.1 ? d : d - amount(x, y, z) }
export const shell = (f, t) => (x, y, z) => abs(f(x, y, z)) - t
/** Сначала сдвиг, затем поворот вокруг начала координат (радианы) */
export const at = (f, px, py, pz, rx = 0, ry = 0, rz = 0) => {
  const [cx, sx, cy, sy, cz, sz] = [cos(rx), sin(rx), cos(ry), sin(ry), cos(rz), sin(rz)]
  return (x, y, z) => {
    x -= px; y -= py; z -= pz
    let t = x * cz + y * sz; y = -x * sz + y * cz; x = t
    t = x * cy - z * sy; z = x * sy + z * cy; x = t
    t = y * cx + z * sx; z = -y * sx + z * cx; y = t
    return f(x, y, z)
  }
}
/** Ускорение: вдали от сферы деталь не считаем */
export const near = (cx, cy, cz, r, f) => (x, y, z) => {
  const d = len(x - cx, y - cy, z - cz) - r
  return d > 0.5 ? d : f(x, y, z)
}

// ---- шум ----
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295 }
export const noise = (x, y, z) => {
  const i = floor(x), j = floor(y), k = floor(z)
  let u = x - i, v = y - j, w = z - k
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w)
  const l = (c, d) => mix(mix(h3(i, j + c, k + d), h3(i + 1, j + c, k + d), u), 0, 0)
  return mix(mix(l(0, 0), l(1, 0), v), mix(l(0, 1), l(1, 1), v), w) - 0.5
}
