import * as THREE from 'three'

type Options = {count: number; size: number; opacity: number; color?: THREE.ColorRepresentation; gravity: number; glow?: boolean}

/** Пыль и искры: одно облако точек, старые места используются заново. */
export class Particles {
  readonly points: THREE.Points
  #v: Float32Array // скорость xyz и остаток жизни
  #tint: Float32Array
  #next = 0
  #pos: THREE.BufferAttribute
  #col: THREE.BufferAttribute

  constructor(private o: Options) {
    this.#v = new Float32Array(o.count * 4)
    this.#tint = new Float32Array(o.count * 3)
    const g = new THREE.BufferGeometry()
    this.#pos = new THREE.BufferAttribute(new Float32Array(o.count * 3).fill(-99), 3)
    this.#col = new THREE.BufferAttribute(new Float32Array(o.count * 3), 3)
    g.setAttribute('position', this.#pos)
    if (o.glow) g.setAttribute('color', this.#col)
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const x = c.getContext('2d')!
    const f = x.createRadialGradient(16, 16, 0, 16, 16, 16)
    f.addColorStop(0, '#fff')
    f.addColorStop(1, '#fff0')
    x.fillStyle = f
    x.fillRect(0, 0, 32, 32)
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c), color: o.color ?? 0xffffff, size: o.size, transparent: true, opacity: o.opacity, depthWrite: false,
      vertexColors: !!o.glow, blending: o.glow ? THREE.AdditiveBlending : THREE.NormalBlending
    }))
    this.points.frustumCulled = false
  }

  get alive() {
    return this.points.visible
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, tint?: THREE.Color) {
    const j = this.#next++ % this.o.count
    this.#pos.setXYZ(j, x, y, z)
    this.#v.set([vx, vy, vz, life], j * 4)
    if (tint) this.#tint.set([tint.r, tint.g, tint.b], j * 3)
    this.points.visible = true
  }

  update(dt: number) {
    if (!this.points.visible) return
    const v = this.#v
    const p = this.#pos
    const drag = Math.exp(-dt * 2.5)
    let alive = false
    for (let i = 0; i < p.count; i++) {
      const o = i * 4
      if (v[o + 3]! <= 0) continue
      alive = true
      const life = (v[o + 3]! -= dt)
      v[o]! *= drag
      v[o + 2]! *= drag
      v[o + 1]! -= dt * this.o.gravity
      if (life <= 0) p.setY(i, -99)
      else p.setXYZ(i, p.getX(i) + v[o]! * dt, Math.max(0.03, p.getY(i) + v[o + 1]! * dt), p.getZ(i) + v[o + 2]! * dt)
      if (this.o.glow) {
        const k = Math.min(1, Math.max(0, life) * 3) // гаснет к концу
        this.#col.setXYZ(i, this.#tint[i * 3]! * k, this.#tint[i * 3 + 1]! * k, this.#tint[i * 3 + 2]! * k)
      }
    }
    this.points.visible = alive
    p.needsUpdate = true
    this.#col.needsUpdate = true
  }
}
