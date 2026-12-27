import type {PieceSymbol} from 'chess.js'
import * as THREE from 'three'
import type {Pose} from './acts'
import {CLAY} from './figure'

/** Плечо, вокруг которого движется рука с оружием, размеры из tools/sculpt: [высота, вперёд] */
export const JOINT: Partial<Record<PieceSymbol, [number, number]>> = {k: [6.85, 0], q: [6.62, 0], b: [6.4, 0], n: [6.02, -0.42], p: [4.5, -0.05]}

/** Лезвие в размерах лепки: два конца, между ними тянется след */
const BLADE: Partial<Record<PieceSymbol, [number, number, number][]>> = {
  k: [[0, 1.5, 1.28], [0, 3.9, 1.28]], p: [[-1.02, 1.5, 1.02], [-1.02, 3.1, 1.02]], n: [[-1.12, 7.35, 1.4], [-1.12, 6.4, 0.6]]
}

const raise = (v: THREE.Vector3, a: number) => {
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return v.set(v.x, v.y * c - v.z * s, v.z * c + v.y * s)
}
/** То же движение руки, что в шейдере (BEND_VERT в stone.ts), для точки на оружии */
export const bendTip = (v: THREE.Vector3, type: PieceSymbol, {lean, twist, arm}: Pick<Pose, 'lean' | 'twist' | 'arm'>) => {
  const [y, z] = JOINT[type] ?? [0, 0]
  const joint = new THREE.Vector3(0, y * CLAY, -z * CLAY)
  const hip = new THREE.Vector3(0, 0.2, 0)
  raise(v.sub(joint), arm).add(joint).sub(hip)
  const [c, s] = [Math.cos(twist), Math.sin(twist)]
  v.set(v.x * c + v.z * s, v.y, v.z * c - v.x * s)
  return raise(v, -lean).add(hip)
}

const STEPS = 18
const SPAN = 0.13 // сколько секунд держится след

/** Светлый след от клинка. Форму берём из самой сцены в прошлые мгновения, поэтому он гладкий при любой частоте кадров. */
export class Swing {
  readonly object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  #pos = new THREE.BufferAttribute(new Float32Array(STEPS * 6), 3)
  #col = new THREE.BufferAttribute(new Float32Array(STEPS * 6), 3)

  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', this.#pos)
    g.setAttribute('color', this.#col)
    const idx: number[] = []
    for (let i = 0; i + 1 < STEPS; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.object = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending
    }))
    this.object.frustumCulled = false
    this.object.visible = false
  }

  /** at: положение статуи в позе, from: когда начался взмах, hit: удар */
  draw(type: PieceSymbol, pose: (t: number) => Pose, place: (p: Pose, type: PieceSymbol) => THREE.Matrix4, t: number, from: number, hit: number, color: THREE.Color) {
    const blade = BLADE[type]
    this.object.visible = !!blade && t > from && t < hit + SPAN
    if (!blade || !this.object.visible) return
    const v = new THREE.Vector3()
    for (let i = 0; i < STEPS; i++) {
      const s = Math.min(hit, Math.max(from, t - (i / (STEPS - 1)) * SPAN))
      const p = pose(s)
      const m = place(p, type)
      const k = (1 - (t - s) / SPAN) ** 1.5 * 0.55
      blade.forEach(([x, y, z], e) => {
        v.set(-x * CLAY, y * CLAY, -z * CLAY)
        bendTip(v, type, p).applyMatrix4(m)
        this.#pos.setXYZ(i * 2 + e, v.x, v.y, v.z)
        const c = e ? 0 : Math.max(0, k)
        this.#col.setXYZ(i * 2 + e, color.r * c, color.g * c, color.b * c)
      })
    }
    this.#pos.needsUpdate = this.#col.needsUpdate = true
  }
}
