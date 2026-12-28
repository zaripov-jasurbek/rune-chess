import * as THREE from 'three'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

/** Размер лепки: 10 единиц глины это 1.4 клетки доски. */
export const CLAY = 0.14

/** Меняется вместе с видом файла, чтобы браузер не взял старый из памяти */
const FORMAT = 4

/** Вылепленные фигуры. Если файл не загрузится, вместо него встанет простая фигура. */
export const SCULPTED = ['p', 'n', 'b', 'r', 'q', 'k'] as const

/** Какой кусок списка треугольников рисовать: [начало, сколько] */
export type Detail = Record<'full' | 'small' | 'shade' | 'lite', readonly [number, number]>

/**
 * Перекладывает вершины в порядке использования, сначала самых простых копий.
 * Иначе простая копия берёт вершины вразброс, и слабый видеочип читает почти весь список.
 */
const packed = (g: THREE.BufferGeometry, order: readonly (readonly [number, number] | undefined)[]) => {
  const index = g.index!.array
  const n = g.getAttribute('position').count
  const to = new Int32Array(n).fill(-1)
  let next = 0
  for (const span of order) if (span)
    for (let i = span[0]; i < span[0] + span[1]; i++) if (to[index[i]!]! < 0) to[index[i]!] = next++
  for (let i = 0; i < n; i++) if (to[i]! < 0) to[i] = next++
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const old = a.array.slice()
    for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) a.array[to[i]! * a.itemSize + c] = old[i * a.itemSize + c]!
  }
  for (let i = 0; i < index.length; i++) index[i] = to[index[i]!]!
}

/** Разбирает файл из tools/sculpt (формат описан в mesh.mjs, функция encode). */
export const decodeFigure = (data: ArrayBuffer): THREE.BufferGeometry => {
  const [n, m, va, ib] = new Uint32Array(data, 0, 4) as unknown as [number, number, number, number]
  const f = new Float32Array(data, 16, 6)
  const raw = new Uint8Array(n * 12)
  const idx = new Uint8Array(m * 4)
  MeshoptDecoder.decodeVertexBuffer(raw, n, 12, new Uint8Array(data, 40, va))
  MeshoptDecoder.decodeIndexBuffer(idx, m, 4, new Uint8Array(data, 40 + va, ib))
  const v = new DataView(raw.buffer)
  const pos = new Float32Array(n * 3)
  const nor = new Int8Array(n * 3)
  const ao = new Uint8Array(n * 4) // затенение, кривизна, доля металла
  const arm = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      // Глина смотрит в +z, на доске белые смотрят в -z
      const side = c === 1 ? 1 : -1
      const lo = f[c]!
      pos[i * 3 + c] = side * CLAY * (lo + ((v.getUint16(i * 12 + c * 2, true) & 16383) / 16383) * (f[c + 3]! - lo))
      nor[i * 3 + c] = side * v.getInt8(i * 12 + 6 + c)
    }
    ao[i * 4] = v.getUint8(i * 12 + 9)
    ao[i * 4 + 1] = v.getUint8(i * 12 + 10)
    ao[i * 4 + 2] = (v.getUint16(i * 12, true) >> 14) * 85
    arm[i] = v.getUint8(i * 12 + 11)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true))
  g.setAttribute('aAo', new THREE.BufferAttribute(ao, 4, true))
  g.setAttribute('aArm', new THREE.BufferAttribute(arm, 1, true))
  // Упрощённые списки треугольников в хвосте файла (tools/sculpt/lods.mjs): мелкая фигура, тень, слабый телефон
  const lists = [new Uint32Array(idx.buffer)]
  const tail = 40 + va + ib
  if (data.byteLength > tail) {
    const h = new DataView(data, tail, 24)
    let at = tail + 24
    for (const k of [0, 8, 16]) {
      const [count, bytes] = [h.getUint32(k, true), h.getUint32(k + 4, true)]
      const out = new Uint8Array(count * 4)
      MeshoptDecoder.decodeIndexBuffer(out, count, 4, new Uint8Array(data, at, bytes))
      lists.push(new Uint32Array(out.buffer))
      at += bytes
    }
  }
  const wide = new Uint32Array(lists.reduce((sum, l) => sum + l.length, 0))
  let from = 0
  const spans = lists.map(l => {
    wide.set(l, from)
    from += l.length
    return [from - l.length, l.length] as const
  })
  g.userData.detail = {full: spans[0]!, small: spans[1]?.[1] ? spans[1] : spans[0]!, shade: spans[2] ?? spans[0]!, lite: spans[3] ?? spans[0]!} satisfies Detail
  g.setDrawRange(...spans[0]!)
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? wide : new Uint16Array(wide), 1))
  packed(g, [spans[2], spans[3], spans[1], spans[0]])
  return g
}

/** Не загрузилась фигура: останется простая, игра не ломается. */
export const loadFigures = async (onEach?: (done: number, all: number) => void) => {
  let done = 0
  const out = new Map<string, THREE.BufferGeometry>()
  await Promise.all(SCULPTED.map(async name => {
    try {
      out.set(name, await loadFigure(name, true))
    } catch (e) {
      console.warn('Фигура не загрузилась', name, e)
    }
    onEach?.(++done, SCULPTED.length)
  }))
  return out
}

/** far: лёгкая копия для доски. Подробная нужна только крупным планам. */
export const loadFigure = async (name: string, far = false) => {
  const r = await fetch(`${import.meta.env.BASE_URL}figures/${name}${far ? '-far' : ''}.bin?v=${FORMAT}`)
  if (!r.ok) throw new Error(`Фигура ${name}: ${r.status}`)
  await MeshoptDecoder.ready
  return decodeFigure(await r.arrayBuffer())
}
