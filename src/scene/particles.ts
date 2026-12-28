import * as THREE from 'three'

/** Клочок дыма: много мягких пятен, край рваный. */
const cloudTexture = () => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * 6.28
    const d = Math.sqrt(Math.random()) * 34
    const r = 12 + Math.random() * 16
    const [x, y] = [64 + Math.cos(a) * d, 64 + Math.sin(a) * d]
    const f = g.createRadialGradient(x, y, 0, x, y, r)
    f.addColorStop(0, 'rgba(255,255,255,.17)')
    f.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = f
    g.fillRect(0, 0, 128, 128)
  }
  return new THREE.CanvasTexture(c)
}

const DUST_VERT = /* glsl */ `
attribute vec3 aLook; uniform float uScale; varying float vAlpha, vTurn;
void main(){
  vAlpha = aLook.y; vTurn = aLook.z;
  vec4 p = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * p;
  gl_PointSize = aLook.x * uScale / -p.z;
}`
const DUST_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uColor; varying float vAlpha, vTurn;
void main(){
  vec2 p = gl_PointCoord - .5;
  float c = cos(vTurn), s = sin(vTurn);
  float a = texture2D(uMap, vec2(p.x * c - p.y * s, p.x * s + p.y * c) + .5).a;
  // Верх клуба чуть светлее низа, свет сверху
  gl_FragColor = vec4(uColor * (1.15 - gl_PointCoord.y * .5), a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Каменная пыль: клубы быстро вылетают, вязнут в воздухе, расползаются и тают. */
export class Dust {
  readonly object: THREE.Points
  #n: number
  #next = 0
  #v: Float32Array // скорость xyz
  #life: Float32Array // прошло, всего, размер, плотность
  #pos: THREE.BufferAttribute
  #look: THREE.BufferAttribute
  #mat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false,
    uniforms: {uMap: {value: cloudTexture()}, uColor: {value: new THREE.Color(0.185, 0.163, 0.155)}, uScale: {value: 800}}
  })

  constructor(count = 220) {
    this.#n = count
    this.#v = new Float32Array(count * 3)
    this.#life = new Float32Array(count * 4)
    this.#pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    this.#look = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', this.#pos)
    g.setAttribute('aLook', this.#look)
    this.object = new THREE.Points(g, this.#mat)
    this.object.frustumCulled = false
    this.object.renderOrder = 4
  }

  /** Сколько пикселей занимает единица длины на расстоянии 1 */
  set scale(px: number) {
    this.#mat.uniforms.uScale!.value = px
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, density: number, life: number) {
    const i = this.#next++ % this.#n
    this.#pos.setXYZ(i, x, y, z)
    this.#look.setXYZ(i, size, 0, Math.random() * 6.28)
    this.#v.set([vx, vy, vz], i * 3)
    this.#life.set([0, life, size, density], i * 4)
    this.object.visible = true
  }

  update(dt: number) {
    if (!this.object.visible) return
    const [v, l, p, k] = [this.#v, this.#life, this.#pos, this.#look]
    const drag = Math.exp(-dt * 3.2)
    let alive = false
    for (let i = 0; i < this.#n; i++) {
      const o = i * 4
      const all = l[o + 1]!
      if (!all) continue
      const t = (l[o]! += dt) / all
      if (t >= 1) {
        l[o + 1] = 0
        k.setY(i, 0)
        continue
      }
      alive = true
      for (let c = 0; c < 3; c++) v[i * 3 + c]! *= drag
      p.setXYZ(i, p.getX(i) + v[i * 3]! * dt, p.getY(i) + (v[i * 3 + 1]! + 0.05) * dt, p.getZ(i) + v[i * 3 + 2]! * dt)
      k.setX(i, l[o + 2]! * (1 + 1.9 * Math.sqrt(t)))
      k.setY(i, l[o + 3]! * Math.min(1, t * 9) * (1 - t) ** 1.6)
      k.setZ(i, k.getZ(i) + dt * (i % 2 ? 0.35 : -0.35))
    }
    this.object.visible = alive
    p.needsUpdate = k.needsUpdate = true
  }

  dispose() {
    ;(this.#mat.uniforms.uMap!.value as THREE.Texture).dispose()
  }
}

/** Искры: короткие росчерки вдоль полёта, а не светящиеся точки. */
export class Sparks {
  readonly object: THREE.LineSegments
  #next = 0
  #v: Float32Array // скорость xyz, остаток жизни
  #at: Float32Array
  #tint: Float32Array
  #pos: THREE.BufferAttribute
  #col: THREE.BufferAttribute

  constructor(private count = 360) {
    this.#v = new Float32Array(count * 4)
    this.#at = new Float32Array(count * 3)
    this.#tint = new Float32Array(count * 3)
    this.#pos = new THREE.BufferAttribute(new Float32Array(count * 6), 3)
    this.#col = new THREE.BufferAttribute(new Float32Array(count * 6), 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', this.#pos)
    g.setAttribute('color', this.#col)
    this.object = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }))
    this.object.frustumCulled = false
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, tint: THREE.Color) {
    const i = this.#next++ % this.count
    this.#at.set([x, y, z], i * 3)
    this.#v.set([vx, vy, vz, life], i * 4)
    this.#tint.set([tint.r, tint.g, tint.b], i * 3)
    this.object.visible = true
  }

  update(dt: number) {
    if (!this.object.visible) return
    const [v, at] = [this.#v, this.#at]
    let alive = false
    for (let i = 0; i < this.count; i++) {
      const [o, q] = [i * 4, i * 3]
      const life = v[o + 3]!
      if (life <= 0) {
        this.#col.setXYZ(i * 2, 0, 0, 0)
        continue
      }
      alive = true
      v[o + 3] = life - dt
      v[o + 1]! -= dt * 6
      for (let c = 0; c < 3; c++) at[q + c]! += v[o + c]! * dt
      if (at[q + 1]! < 0.02) {
        at[q + 1] = 0.02
        v[o + 1] = Math.abs(v[o + 1]!) * 0.4
      }
      const [x, y, z] = [at[q]!, at[q + 1]!, at[q + 2]!]
      const k = Math.min(1, life * 5)
      this.#pos.setXYZ(i * 2, x, y, z)
      this.#pos.setXYZ(i * 2 + 1, x - v[o]! * 0.04, y - v[o + 1]! * 0.04, z - v[o + 2]! * 0.04)
      this.#col.setXYZ(i * 2, this.#tint[q]! * k, this.#tint[q + 1]! * k, this.#tint[q + 2]! * k)
    }
    this.object.visible = alive
    this.#pos.needsUpdate = this.#col.needsUpdate = true
  }
}

/** Каменная крошка: мелкие осколки скачут по плитам. */
export class Grit {
  readonly object: THREE.InstancedMesh
  #next = 0
  #s: {at: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; turn: number; spin: number; size: number; life: number; stone: THREE.Color; heat: THREE.Color | null; warmth: number}[]
  #mix = new THREE.Color()

  constructor(private count = 150) {
    const g = new THREE.TetrahedronGeometry(1).scale(1, 0.7, 0.85)
    const m = new THREE.MeshStandardMaterial({flatShading: true, roughness: 0.9})
    // Цвет ярче единицы значит, что крошка раскалена и светит сама
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= min(vColor.rgb, vec3(1.));')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += max(vColor.rgb - 1., 0.);')
    }
    m.customProgramCacheKey = () => 'grit'
    this.object = new THREE.InstancedMesh(g, m, count)
    this.object.frustumCulled = false
    const zero = new THREE.Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < count; i++) {
      this.object.setMatrixAt(i, zero)
      this.object.setColorAt(i, new THREE.Color(1, 1, 1))
    }
    this.#s = Array.from({length: count}, () => ({
      at: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3().randomDirection(), turn: 0, spin: 0, size: 0, life: 0, stone: new THREE.Color(), heat: null, warmth: 0
    }))
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, heat: THREE.Color | null = null) {
    const i = this.#next++ % this.count
    const s = this.#s[i]!
    s.at.set(x, y, z)
    s.v.set(vx, vy, vz)
    s.spin = (Math.random() - 0.5) * 40
    s.size = 0.012 + Math.random() ** 2 * 0.04
    s.life = 1.2 + Math.random() * 1.4
    s.stone.copy(color)
    s.heat = heat
    s.warmth = 1
    this.object.setColorAt(i, color)
    this.object.instanceColor!.needsUpdate = true
    this.object.visible = true
  }

  update(dt: number) {
    if (!this.object.visible) return
    const [m, q, k] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()]
    let alive = false
    this.#s.forEach((s, i) => {
      if (s.life <= 0) return
      alive = true
      s.life -= dt
      if (s.heat) {
        s.warmth *= Math.exp(-dt * 1.6)
        const h = s.warmth
        this.object.setColorAt(i, this.#mix.setRGB(s.stone.r + h * (1 + s.heat.r), s.stone.g + h * (1 + s.heat.g), s.stone.b + h * (1 + s.heat.b)))
        this.object.instanceColor!.needsUpdate = true
      }
      s.v.y -= 9.5 * dt
      s.at.addScaledVector(s.v, dt)
      const over = Math.abs(s.at.x) < 4.5 && Math.abs(s.at.z) < 4.5
      if (over && s.at.y > -0.3 && s.at.y < s.size * 0.5) {
        s.at.y = s.size * 0.5
        s.v.y = s.v.y < -0.7 ? -s.v.y * 0.35 : 0
        const grip = Math.exp(-dt * 9)
        s.v.x *= grip
        s.v.z *= grip
        s.spin *= grip
      }
      s.turn += s.spin * dt
      this.object.setMatrixAt(i, m.compose(s.at, q.setFromAxisAngle(s.axis, s.turn), k.setScalar(s.life <= 0 ? 0 : s.size * Math.min(1, s.life * 3))))
    })
    this.object.visible = alive
    this.object.instanceMatrix.needsUpdate = true
  }
}
