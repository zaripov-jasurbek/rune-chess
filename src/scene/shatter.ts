import * as THREE from 'three'
import type {Detail} from './figure'

export type Chunk = {geometry: THREE.BufferGeometry; center: THREE.Vector3; size: number}

/** Вершина: позиция, нормаль, затенение. cut: ребро от неё к следующей лежит на сколе. */
type Vert = {v: number[]; cut: boolean}

/** Отрезает от многоугольника всё, что ближе к центру b, чем к a. */
const clip = (poly: Vert[], a: THREE.Vector3, b: THREE.Vector3): Vert[] => {
  const [nx, ny, nz] = [b.x - a.x, b.y - a.y, b.z - a.z]
  const w = (b.lengthSq() - a.lengthSq()) / 2
  const side = ({v}: Vert) => v[0]! * nx + v[1]! * ny + v[2]! * nz - w
  const out: Vert[] = []
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!
    const dp = side(p)
    const dq = side(q)
    if (dp <= 0) out.push({v: p.v, cut: p.cut})
    if (dp <= 0 === dq <= 0) return
    const k = dp / (dp - dq)
    // Выходим за границу: отсюда многоугольник пойдёт по сколу. Входим: дальше прежнее ребро.
    out.push({v: p.v.map((x, c) => x + (q.v[c]! - x) * k), cut: dp <= 0 ? true : p.cut})
  })
  return out
}

/**
 * Раскалывает статую на куски вокруг count центров, границы кусков плоские.
 * Статуя внутри пустая, поэтому скол стягиваем к точке в глубине, получается сплошной камень.
 */
export const shatter = (g: THREE.BufferGeometry, count: number): Chunk[] => {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const nor = g.getAttribute('normal') as THREE.BufferAttribute
  const ao = g.getAttribute('aAo') as THREE.BufferAttribute | undefined
  const idx = g.index
  const n = (g.userData.detail as Detail | undefined)?.full[1] ?? idx?.count ?? pos.count

  // Центры подальше друг от друга, тогда куски выходят похожего размера
  const seeds = [new THREE.Vector3().fromBufferAttribute(pos, 0)]
  const far = new Float32Array(pos.count).fill(Infinity)
  const owner = new Uint8Array(pos.count)
  const p = new THREE.Vector3()
  for (let s = 0; s < count; s++) {
    let best = 0
    for (let i = 0; i < pos.count; i++) {
      const d = p.fromBufferAttribute(pos, i).distanceToSquared(seeds[s]!)
      if (d < far[i]!) {
        far[i] = d
        owner[i] = s
      }
      if (far[i]! > far[best]!) best = i
    }
    if (s < count - 1) seeds.push(new THREE.Vector3().fromBufferAttribute(pos, best))
  }

  const skins: Vert[][][] = seeds.map(() => [])
  for (let t = 0; t < n; t += 3) {
    const ids = [0, 1, 2].map(k => (idx ? idx.getX(t + k) : t + k))
    const poly = ids.map(i => ({
      v: [pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), ao ? ao.getX(i) : 1, ao ? ao.getY(i) : 0.5, ao ? ao.getZ(i) : 0], cut: false
    }))
    const owners = [...new Set(ids.map(i => owner[i]!))]
    for (const a of owners) {
      let part = poly
      for (const b of owners) if (a !== b) part = clip(part, seeds[a]!, seeds[b]!)
      if (part.length > 2) skins[a]!.push(part)
    }
  }

  return skins.filter(s => s.length > 3).map(skin => {
    const center = new THREE.Vector3()
    let total = 0
    for (const poly of skin) for (const {v} of poly) {
      center.add(p.set(v[0]!, v[1]!, v[2]!))
      total++
    }
    center.divideScalar(total)
    let size = 0
    for (const poly of skin) for (const {v} of poly) size += p.set(v[0]!, v[1]!, v[2]!).distanceTo(center)
    size /= total
    // Глубина куска в сторону оси статуи
    const deep = new THREE.Vector3(-center.x, 0, -center.z).clampLength(0, size * 1.5).add(center)
    center.lerp(deep, 0.35)

    const data: number[][] = []
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    for (const poly of skin) {
      for (let i = 1; i + 1 < poly.length; i++) data.push(poly[0]!.v, poly[i]!.v, poly[i + 1]!.v)
      poly.forEach((q, i) => {
        if (!q.cut) return
        const from = q.v
        const to = poly[(i + 1) % poly.length]!.v
        a.set(from[0]!, from[1]!, from[2]!).sub(deep)
        b.set(to[0]!, to[1]!, to[2]!).sub(deep)
        const {x, y, z} = b.cross(a).normalize()
        const rest = [x, y, z, 0.62, 0.5, -1] // на сколе камень ровный; -1 вместо доли металла: здесь он тлеет
        data.push([...to.slice(0, 3), ...rest], [...from.slice(0, 3), ...rest], [deep.x, deep.y, deep.z, ...rest])
      })
    }
    const attr = (from: number, width: number, shift = [0, 0, 0]) =>
      new THREE.BufferAttribute(new Float32Array(data.flatMap(v => shift.slice(0, width).map((s, c) => v[from + c]! - s))), width)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', attr(0, 3, center.toArray()))
    geometry.setAttribute('normal', attr(3, 3))
    geometry.setAttribute('aAo', attr(6, 3))
    return {geometry, center, size}
  })
}

type Piece = {mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; from: Burst; r: number; age: number; life: number}
/** Остывающий материал одного удара */
type Burst = {material: THREE.Material; heat: THREE.Color; left: number}
const EDGE = 4.5 // край рамы доски

/** Обломки: летят, скачут по плитам, а за краем падают в пропасть. */
export class Debris {
  readonly root = new THREE.Group()
  #pieces: Piece[] = []
  #bursts: Burst[] = []

  get alive() {
    return this.#pieces.length > 0
  }

  /** from: статуя в миг удара, force: куда её ударили */
  burst(chunks: readonly Chunk[], material: THREE.Material, heat: THREE.Color, from: THREE.Object3D, force: {x: number; z: number; up: number}) {
    from.updateMatrix()
    const burst = {material, heat, left: chunks.length}
    this.#bursts.push(burst)
    const scale = from.scale.x
    for (const c of chunks) {
      const mesh = new THREE.Mesh(c.geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.position.copy(c.center).applyMatrix4(from.matrix)
      mesh.quaternion.copy(from.quaternion)
      mesh.scale.setScalar(scale)
      this.root.add(mesh)
      const out = mesh.position.clone().sub(from.position)
      const high = 0.12 + Math.min(1, out.y / 0.9) * 0.95 // верх сносит ударом, постамент оседает грудой
      const rnd = () => Math.random() - 0.5
      this.#pieces.push({
        mesh, from: burst, r: Math.max(0.04, c.size * scale * 0.6), age: 0, life: 1.7 + Math.random() * 0.9,
        v: new THREE.Vector3(
          force.x * high + out.x * 2.2 + rnd() * high, force.up * high * (0.5 + Math.random() * 0.7), force.z * high + out.z * 2.2 + rnd() * high),
        spin: new THREE.Vector3(rnd(), rnd(), rnd()).multiplyScalar(4 + 12 * high)
      })
    }
  }

  /** plough: статуя, которая встаёт на клетку, она расталкивает груду постаментом */
  update(dt: number, plough?: THREE.Vector3) {
    const turn = new THREE.Quaternion()
    const axis = new THREE.Vector3()
    for (const b of this.#bursts) b.heat.multiplyScalar(Math.exp(-dt * 1.5))
    this.#pieces = this.#pieces.filter(p => {
      const {mesh, v, spin} = p
      p.age += dt
      v.y -= 9.5 * dt
      mesh.position.addScaledVector(v, dt)
      if (plough && plough.y < 0.3 && mesh.position.y < 0.5) {
        const [dx, dz] = [mesh.position.x - plough.x, mesh.position.z - plough.z]
        const d = Math.hypot(dx, dz) || 1
        const deep = 0.42 + p.r - d
        if (deep > 0) {
          const push = Math.min(deep, dt * 3.5)
          mesh.position.x += (dx / d) * push
          mesh.position.z += (dz / d) * push
          v.x += (dx / d) * dt * 8
          v.z += (dz / d) * dt * 8
        }
      }
      const over = Math.abs(mesh.position.x) < EDGE && Math.abs(mesh.position.z) < EDGE
      const sink = Math.max(0, p.age - p.life) // полежал и ушёл в камень
      if (over && mesh.position.y > -0.6 && mesh.position.y < p.r - sink * 0.6) {
        mesh.position.y = p.r - sink * 0.6
        if (v.y < 0) v.y = v.y < -0.8 ? -v.y * 0.32 : 0
        const grip = Math.exp(-dt * 7)
        v.x *= grip
        v.z *= grip
        spin.multiplyScalar(Math.exp(-dt * 9))
      }
      const speed = spin.length()
      if (speed > 0.01) mesh.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(spin).divideScalar(speed), speed * dt))
      const gone = sink > 0.6 || mesh.position.y < -14
      if (gone) {
        this.root.remove(mesh)
        if (!--p.from.left) p.from.material.dispose()
      }
      else if (over && sink) mesh.scale.multiplyScalar(Math.exp(-dt * 1.6))
      return !gone
    })
    this.#bursts = this.#bursts.filter(b => b.left)
  }

  clear() {
    this.root.clear()
    for (const b of this.#bursts) b.material.dispose()
    this.#pieces = []
    this.#bursts = []
  }
}
