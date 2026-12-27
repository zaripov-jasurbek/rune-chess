import {availableParallelism} from 'node:os'
import {Worker} from 'node:worker_threads'
import {MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer'
import {FLOOR} from './parts.mjs'
import {smooth} from './sdf.mjs'

const shared = (T, data) => { const a = new T(new SharedArrayBuffer(data.length * 4)); a.set(data); return a }
const B = 8 // размер блока сетки

/** Одна доля работы: каждый step-й блок. Блоки вдали от поверхности пропускаем. */
export const fillBlocks = (f, {val, n: [nx, ny, nz], lo, h, start, step}) => {
  const sy = nx, sz = nx * ny
  const reach = B * h * 0.5 * 1.7321 * 1.6 + h * 2 // запас: формы местами искажают расстояние
  const live = [], solid = []
  let q = 0
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    if (q++ % step !== start) continue
    const c = B / 2
    const d = f(lo[0] + (i + c) * h, lo[1] + (j + c) * h, lo[2] + (k + c) * h)
    if (d !== d) throw new Error("В формуле фигуры получилось не число (NaN)")
    if (Math.abs(d) > reach) {
      if (d < 0) solid.push([i, j, k])
      continue
    }
    live.push([i, j, k])
    for (let z = k; z <= k + B; z++) for (let y = j; y <= j + B; y++) for (let x = i; x <= i + B; x++) {
      const o = x + y * sy + z * sz
      if (val[o] === 9) val[o] = f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h)
    }
  }
  return {live, solid}
}

/** Поверхность глины -> сетка треугольников */
const polygonize = async (run, lo, hi, h) => {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h / B) * B + 1)
  const [nx, ny, nz] = n
  const sx = 1, sy = nx, sz = nx * ny
  const val = new Float32Array(new SharedArrayBuffer(nx * ny * nz * 4)).fill(9)
  const parts = await run((start, step) => ({kind: 'grid', val, n, lo, h, start, step}))
  const live = parts.flatMap(p => p.live).sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])
  for (const [i, j, k] of parts.flatMap(p => p.solid))
    for (let z = k; z <= k + B; z++) for (let y = j; y <= j + B; y++) for (let x = i; x <= i + B; x++) {
      const o = x + y * sy + z * sz
      if (val[o] === 9) val[o] = -9
    }
  // Surface nets: по вершине в каждой ячейке, через которую проходит поверхность
  const id = new Int32Array(val.length).fill(-1)
  const pos = []
  const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz]
  const edges = []
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b])
  const idx = []
  for (const [bi, bj, bk] of live) for (let z = bk; z < bk + B; z++) for (let y = bj; y < bj + B; y++) for (let x = bi; x < bi + B; x++) {
    const o = x + y * sy + z * sz
    let mask = 0
    for (let c = 0; c < 8; c++) if (val[o + corner[c]] < 0) mask |= 1 << c
    if (mask === 0 || mask === 255) continue
    let px = 0, py = 0, pz = 0, m = 0
    for (const [a, b] of edges) {
      const va = val[o + corner[a]], vb = val[o + corner[b]]
      if (va < 0 === vb < 0) continue
      const t = va / (va - vb)
      px += (a & 1) + ((b & 1) - (a & 1)) * t
      py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t
      pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t
      m++
    }
    id[o] = pos.length / 3
    pos.push(lo[0] + (x + px / m) * h, lo[1] + (y + py / m) * h, lo[2] + (z + pz / m) * h)
  }
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    flip ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c)
  }
  for (const [bi, bj, bk] of live) for (let z = bk; z < bk + B; z++) for (let y = bj; y < bj + B; y++) for (let x = bi; x < bi + B; x++) {
    const o = x + y * sy + z * sz
    const v = val[o] < 0
    if (y && z && v !== val[o + sx] < 0) quad(id[o], id[o - sy], id[o - sy - sz], id[o - sz], v)
    if (x && z && v !== val[o + sy] < 0) quad(id[o], id[o - sz], id[o - sx - sz], id[o - sx], v)
    if (x && y && v !== val[o + sz] < 0) quad(id[o], id[o - sx], id[o - sx - sy], id[o - sy], v)
  }
  return {pos: shared(Float32Array, pos), idx: new Uint32Array(idx)}
}

/** Нормали и затенение щелей берём прямо из глины: мелкий рельеф переживает упрощение. */
export const shade = (f, metal, {pos, nor, ao, edge, gold, list, start, step}) => {
  const e = 0.012, s = 0.045
  const all = pos.length / 3
  for (let q = start; q < (list ? list.length : all); q += step) {
    const i = list ? list[q] : q
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e)
    const l = Math.hypot(a, b, c) || 1
    a /= l; b /= l; c /= l
    nor[i * 3] = a; nor[i * 3 + 1] = b; nor[i * 3 + 2] = c
    if (!list) gold[i] = metal ? smooth(0.06, 0.02, metal(x, y, z)) : 0
    if (!list) continue // затенение дорогое, его считаем только для оставшихся вершин
    let dark = 0
    for (const [s, w] of [[0.06, 0.9], [0.16, 0.6], [0.4, 0.45], [0.9, 0.3]]) {
      // Небо сверху важнее, поэтому луч чуть приподнят
      const d = f(x + a * s, y + (b + 0.25) * s, z + c * s)
      dark += w * Math.max(0, Math.min(1, 1 - d / s))
    }
    ao[i] = Math.max(0.08, 1 - dark * 0.62)
    // Кривизна: ребро больше нуля (стёрто до светлого), впадина меньше (забита пылью)
    const lap = f(x + s, y, z) + f(x - s, y, z) + f(x, y + s, z) + f(x, y - s, z) + f(x, y, z + s) + f(x, y, z - s) - 6 * f(x, y, z)
    edge[i] = Math.max(-1, Math.min(1, lap / s / 1.4))
  }
}

/** counts: сколько треугольников оставить в каждой копии, первая самая подробная */
export const build = async (name, {lo, hi, h, counts}) => {
  const t0 = Date.now()
  const crew = Array.from({length: Math.max(1, Math.min(8, availableParallelism() - 2, Number(process.env.CREW ?? 8)))}, () => new Worker(new URL('./worker.mjs', import.meta.url), {workerData: name}))
  const run = job => Promise.all(crew.map((w, i) => new Promise((done, fail) => {
    w.once('error', fail)
    w.once('message', done)
    w.postMessage(job(i, crew.length))
  })))
  const m = await polygonize(run, lo, hi, h)
  // Упрощаем с учётом нормалей, иначе первыми пропадут складки и борода
  const nor0 = shared(Float32Array, m.pos), [ao0, edge0, gold0] = [0, 0, 0].map(() => shared(Float32Array, new Float32Array(m.pos.length / 3)))
  const job = list => run((start, step) => ({kind: 'shade', pos: m.pos, nor: nor0, ao: ao0, edge: edge0, gold: gold0, list, start, step}))
  await job()
  await MeshoptSimplifier.ready
  await MeshoptEncoder.ready
  const pos0 = new Float32Array(m.pos)
  // Граница металла держится так же крепко, как складки
  const nor1 = new Float32Array(gold0.length * 4)
  gold0.forEach((g, i) => nor1.set([nor0[i * 3], nor0[i * 3 + 1], nor0[i * 3 + 2], g], i * 4))
  const cuts = counts.map(triangles => MeshoptSimplifier.simplifyWithAttributes(m.idx, pos0, 3, nor1, 4, [0.35, 0.35, 0.35, 0.3], null, triangles * 3, 1, [])[0])
  const kept = new Uint8Array(m.pos.length / 3)
  for (const idx of cuts) for (const v of idx) kept[v] = 1
  const list = []
  kept.forEach((k, v) => k && list.push(v))
  await job(shared(Uint32Array, list))
  await Promise.all(crew.map(w => w.terminate()))
  return cuts.map(idx => {
    const [remap, count] = MeshoptEncoder.reorderMesh(idx, true, true)
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), ao = new Float32Array(count), edge = new Float32Array(count), gold = new Float32Array(count)
    remap.forEach((to, from) => {
      if (to === 0xffffffff) return
      for (let c = 0; c < 3; c++) { pos[to * 3 + c] = pos0[from * 3 + c]; nor[to * 3 + c] = nor0[from * 3 + c] }
      ao[to] = ao0[from]; edge[to] = edge0[from]; gold[to] = gold0[from]
    })
    faceOut(pos, nor, idx)
    return {pos, nor, ao, edge, gold, idx, info: {full: m.idx.length / 3, triangles: idx.length / 3, vertices: count, sec: (Date.now() - t0) / 1000}}
  })
}

/** Упрощение выворачивает около 1% треугольников, игра их не рисует, и на камне видны чёрные крошки. Разворачиваем по нормалям */
const faceOut = (pos, nor, idx) => {
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]
    const e = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), f = [0, 1, 2].map(k => pos[c + k] - pos[a + k])
    const g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    if (g.reduce((d, v, k) => d + v * (nor[a + k] + nor[b + k] + nor[c + k]), 0) < 0) { const i = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = i }
  }
}

/**
 * Насколько точка движется вместе с рукой: 0 тело, 255 кисть и оружие, у плеча плавный переход.
 * arm: {tool, limb: формы, from: плечо, grow: [где рука начинает двигаться, где движется целиком]}
 */
export const armWeight = (arm, x, y, z) => {
  if (!arm || y < FLOOR + 0.03) return 0 // постамент всегда на месте
  const near = 0.06
  if (arm.tool(x, y, z) < near) return 255
  if (arm.limb(x, y, z) > near) return 0
  const [a, b, c] = arm.from
  return Math.round(255 * smooth(...arm.grow, Math.hypot(Math.abs(x) - a, y - b, z - c)))
}

/**
 * Файл фигуры: [вершин, индексов, байт вершин, байт индексов], 6 чисел рамки,
 * затем сжатые meshoptimizer вершины и индексы. Вершина 12 байт:
 * позиция uint16x3 (14 бит, в двух старших битах x доля металла 0..3), нормаль int8x3, затенение uint8, кривизна uint8, рука с оружием uint8.
 */
export const encode = ({pos, nor, ao, edge, gold, idx}, arm) => {
  const n = ao.length
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]) }
  const v = new DataView(new ArrayBuffer(n * 12))
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      v.setUint16(i * 12 + c * 2, Math.round(((pos[i * 3 + c] - lo[c]) / (hi[c] - lo[c])) * 16383) | (c ? 0 : Math.round(gold[i] * 3) << 14), true)
      v.setInt8(i * 12 + 6 + c, Math.round(nor[i * 3 + c] * 127))
    }
    v.setUint8(i * 12 + 9, Math.round(ao[i] * 255))
    v.setUint8(i * 12 + 10, Math.round((edge[i] * 0.5 + 0.5) * 255))
    v.setUint8(i * 12 + 11, armWeight(arm, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]))
  }
  const a = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(v.buffer), n, 12)
  const b = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength), idx.length, 4)
  return Buffer.concat([Buffer.from(new Uint32Array([n, idx.length, a.length, b.length]).buffer), Buffer.from(new Float32Array([...lo, ...hi]).buffer), a, b])
}
