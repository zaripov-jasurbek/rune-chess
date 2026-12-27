// node tools/sculpt/glow.mjs   ->  src/scene/glow.json: светящиеся камни и надписи всех фигур
// Каждая фигура описывает их в поле glow, здесь они кладутся точно на поверхность глины.
import {writeFileSync} from 'node:fs'
const {hypot, max, round} = Math

const LIFT = 0.05 // лёгкая копия фигуры грубее глины, с запасом надпись не тонет
const add = (p, d, k) => p.map((v, i) => v + d[i] * k)

/** Идём снаружи против dir, пока не упрёмся в глину */
const land = (clay, from, dir) => {
  let s = 0
  for (let i = 0; i < 400 && s < 6; i++) {
    const d = clay(...add(from, dir, -s))
    if (d < 0.004) return add(from, dir, -s)
    s += max(d * 0.6, 0.004)
  }
  throw new Error(`Луч из ${from} не попал в фигуру`)
}
const flat = pts => pts.flat().map(v => round(v * 1000) / 1000)

const bake = ({name, clay, glow}) => {
  const gems = glow.gems.map(({at, dir, r, arm = 0}) => [...flat([dir ? land(clay, at, dir) : at]), r, arm])
  const strips = glow.strips.map(({line, dir, across, width, arm = 0, shift = 0}) => {
    // Три ряда точек поперёк. Длину меряем по поверхности, чтобы знаки не растягивались
    const row = t => [-0.5, 0, 0.5].map(k => add(land(clay, add(line(t), across(t), k * width), dir(t)), dir(t), LIFT))
    let rows = Array.from({length: 161}, (_, i) => row(i / 160))
    let long = 0
    const at = rows.map((r, i) => (long += i ? hypot(...r[1].map((v, c) => v - rows[i - 1][1][c])) : 0))
    const n = max(2, round(long / 0.11))
    rows = Array.from({length: n + 1}, (_, i) => rows[at.reduce((best, d, j) => (Math.abs(d - (long * i) / n) < Math.abs(at[best] - (long * i) / n) ? j : best), 0)])
    // Лицом наружу: иначе видеокарта не нарисует
    const [a, b, c, d] = [rows[0][0], rows[0][2], rows[1][0], dir(0)]
    const e = b.map((v, i) => v - a[i]), f = c.map((v, i) => v - a[i])
    const out = (e[1] * f[2] - e[2] * f[1]) * d[0] + (e[2] * f[0] - e[0] * f[2]) * d[1] + (e[0] * f[1] - e[1] * f[0]) * d[2]
    if (out < 0) rows = rows.map(r => [...r].reverse())
    return {p: flat(rows.flat()), signs: max(1, round(long / width / 0.9)), shift, arm}
  })
  console.log(name, `${gems.length} камней, ${strips.length} надписей`)
  return [name, {gems, strips, panes: glow.panes ?? []}]
}

const all = {}
for (const who of ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn']) {
  const [name, data] = bake((await import(`./${who}.mjs`)).default)
  all[name] = data
}
writeFileSync(new URL('../../src/scene/glow.json', import.meta.url), JSON.stringify(all))
