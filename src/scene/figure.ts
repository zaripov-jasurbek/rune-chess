import * as THREE from 'three'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

/** Размер лепки: 10 единиц глины это 1.4 клетки доски. */
export const CLAY = 0.14

/** Меняется вместе с видом файла, чтобы браузер не взял старый из памяти */
const FORMAT = 2

/** Вылепленные фигуры. Если файл не загрузится, вместо него встанет простая фигура. */
export const SCULPTED = ['p', 'n', 'b', 'r', 'q', 'k'] as const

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
  const wide = new Uint32Array(idx.buffer)
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? wide : new Uint16Array(wide), 1))
  return g
}

/** Не загрузилась фигура: останется простая, игра не ломается. */
export const loadFigures = async () => {
  const out = new Map<string, THREE.BufferGeometry>()
  await Promise.all(SCULPTED.map(async name => {
    try {
      out.set(name, await loadFigure(name, true))
    } catch (e) {
      console.warn('Фигура не загрузилась', name, e)
    }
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
