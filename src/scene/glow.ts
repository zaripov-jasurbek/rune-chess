import type {PieceSymbol} from 'chess.js'
import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {CLAY} from './figure'
import data from './glow.json'

type P3 = [number, number, number]
/** Места камней и надписей в размерах лепки. Файл собирает tools/sculpt/glow.mjs */
type Glow = {
  gems: number[][] // x, y, z, радиус, 1 если держится на оружии
  strips: {p: number[]; signs: number; shift: number; arm: number}[] // по три точки поперёк надписи
  panes: {c: number[]; u: number[]; v: number[]; lit: number}[] // свет в окнах
}
const GLOW = data as Record<PieceSymbol, Glow>
const SIGNS = 12 // знаков в текстуре рун

const BARE = -2
const SUN = new THREE.Vector3(-0.5, 0.75, 0.45).normalize()

/** Один вид вершин на все детали: их рисует общий материал */
class Pile {
  pos: number[] = []
  uv: number[] = []
  lit: number[] = []
  arm: number[] = []
  idx: number[] = []
  /** Глина смотрит в +z, на доске белые смотрят в -z */
  add([x, y, z]: P3, u: number, v: number, lit: number, arm: number) {
    this.pos.push(-x * CLAY, y * CLAY, -z * CLAY)
    this.uv.push(u, v)
    this.lit.push(lit)
    this.arm.push(arm)
    return this.lit.length - 1
  }
}

/** Все светящиеся детали статуи одной сеткой: лента постамента, камни, надписи, окна. solid: где в текстуре сплошной свет */
export const glowParts = (type: PieceSymbol, band: THREE.BufferGeometry, solid: number): THREE.BufferGeometry => {
  const {gems, strips, panes} = GLOW[type]
  const o = new Pile()
  const cut = new THREE.OctahedronGeometry(1, 1).getAttribute('position')
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (const [x = 0, y = 0, z = 0, r = 0, arm = 0] of gems)
    for (let i = 0; i < cut.count; i += 3) {
      // У каждой грани своя яркость, поэтому камень выглядит огранённым
      const face = [a, b, c].map((v, k) => v.fromBufferAttribute(cut, i + k))
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      const sun = Math.max(0, n.dot(SUN))
      const lit = sun > 0.93 ? 0.45 : -0.86 + 0.7 * sun * sun + ((i / 3) % 2) * 0.2
      for (const v of face) o.idx.push(o.add([x + v.x * r, y + v.y * r, z + v.z * r], solid, 0.5, lit, arm))
    }
  for (const {p, signs, shift, arm} of strips) {
    const rows = p.length / 9
    for (let i = 0; i < rows; i++) for (let k = 0; k < 3; k++) {
      const q = (i * 3 + k) * 3
      const n = o.add([p[q]!, p[q + 1]!, p[q + 2]!], ((i / (rows - 1)) * signs + shift) / SIGNS, k / 2, BARE, arm)
      if (i + 1 < rows && k < 2) o.idx.push(n, n + 1, n + 3, n + 1, n + 4, n + 3)
    }
  }
  for (const {c: m, u, v, lit} of panes) {
    const at = (s: number, t: number) => o.add([0, 1, 2].map(i => m[i]! + s * u[i]! + t * v[i]!) as P3, solid, 0.5, lit - 1, 0)
    const [p, q, r, s] = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
    o.idx.push(p, q, r, p, r, s, r, q, p, s, r, p) // видно с обеих сторон
  }
  const g = new THREE.BufferGeometry()
  const set = (to: THREE.BufferGeometry, name: string, v: number[], n: number) => to.setAttribute(name, new THREE.BufferAttribute(new Float32Array(v), n))
  set(g, 'position', o.pos, 3)
  set(g, 'uv', o.uv, 2)
  set(g, 'aLit', o.lit, 1)
  set(g, 'aArm', o.arm, 1)
  g.setIndex(o.idx)
  const zero = new Array<number>(band.getAttribute('position').count).fill(0)
  band.deleteAttribute('normal')
  set(band, 'aLit', zero, 1)
  set(band, 'aArm', zero, 1)
  const out = mergeGeometries([band, g])!
  band.dispose()
  g.dispose()
  return out
}
