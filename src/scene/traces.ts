import * as THREE from 'three'

const SPOT_VERT = /* glsl */ `
varying vec2 vAt; varying float vDark;
void main(){
  vAt = position.xz * 2.; vDark = instanceMatrix[1].y;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
}`
const SPOT_FRAG = /* glsl */ `
varying vec2 vAt; varying float vDark;
void main(){
  float r = length(vAt);
  gl_FragColor = vec4(0., 0., 0., vDark * .8 * pow(smoothstep(1., .42, r), 1.6));
}`

/** Мягкая темнота под постаментами: без неё фигуры парят над плитами. Все пятна рисуются одним вызовом */
export class Footing {
  readonly object: THREE.InstancedMesh
  #m = new THREE.Matrix4()

  constructor(private count = 40) {
    this.object = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({vertexShader: SPOT_VERT, fragmentShader: SPOT_FRAG, transparent: true, depthWrite: false}), count)
    this.object.frustumCulled = false
    this.object.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.object.name = 'пятна'
  }

  update(...groups: Iterable<{root: THREE.Object3D}>[]) {
    let n = 0
    for (const group of groups) for (const {root: {position: p, rotation: r, scale}} of group) {
      // Поднятая или падающая фигура отрывается от плиты, и пятно бледнеет
      const dark = Math.max(0, 1 - p.y * 1.7) * Math.max(0, Math.cos(r.x) * Math.cos(r.z))
      if (n === this.count) break
      if (dark < 0.02 || Math.abs(p.x) > 4.4 || Math.abs(p.z) > 4.4) continue
      const size = 1.12 * scale.x * (1 + Math.max(0, p.y) * 0.5)
      this.object.setMatrixAt(n++, this.#m.makeScale(size, dark, size).setPosition(p.x, 0.006, p.z))
    }
    this.object.count = n
    this.object.instanceMatrix.needsUpdate = true
  }
}

const SCAR_VERT = /* glsl */ `varying vec2 vAt;
void main(){ vAt = position.xz * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`
const SCAR_FRAG = /* glsl */ `
uniform float uAge, uSeed, uPower; uniform vec3 uColor, uRays[8]; varying vec2 vAt;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  float r = length(vAt);
  if (r > 1.) discard;
  // Излом: точку сдвигаем шумом, и прямые лучи становятся трещинами
  vec2 p = vAt + (vec2(n(vAt * 5. + uSeed), n(vAt * 5. + uSeed + 40.)) - .5) * .26 * smoothstep(0., .5, r);
  float line = 0., wide = max(fwidth(r) * .7, .012);
  for (int i = 0; i < 8; i++) {
    vec2 d = uRays[i].xy; float len = uRays[i].z;
    float along = dot(p, d), off = abs(p.x * d.y - p.y * d.x);
    float thick = wide + .03 * (1. - along / len);
    line = max(line, smoothstep(thick, thick * .35, off) * step(0., along) * smoothstep(len, len - .12, along));
  }
  // Сперва бежит от центра наружу, потом остывает: свет уходит раньше, чем сама трещина
  line *= smoothstep(0., .12, uAge * 9. - r + .1);
  float cool = pow(1. - uAge, 2.6), stay = smoothstep(1., .6, uAge);
  float soot = smoothstep(.95, .1, r + (n(vAt * 4. + uSeed) - .5) * .5) * .5 * uPower;
  vec3 hot = mix(uColor, vec3(1.), .35 * cool) * line * cool * 1.5 + uColor * smoothstep(.8, 0., r) * cool * cool * .16;
  gl_FragColor = vec4(hot * uPower, max(line * .8, soot) * stay);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const LIFE = 4.5
/** Следы ударов: клетка трескается, трещины светятся цветом победителя и остывают */
export class Scars {
  readonly root = new THREE.Group()
  #next = 0
  #all: {mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number}[] = []

  constructor() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: SCAR_VERT, fragmentShader: SCAR_FRAG, transparent: true, depthWrite: false,
        // Свет прибавляется к мрамору, а копоть его затемняет
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {uAge: {value: 0}, uSeed: {value: 0}, uPower: {value: 1}, uColor: {value: new THREE.Color()},
          uRays: {value: Array.from({length: 8}, () => new THREE.Vector3())}} // куда и как далеко идёт каждая трещина
      }))
      mesh.visible = mesh.frustumCulled = false
      mesh.renderOrder = 1.5
      this.#all.push({mesh, age: 1})
      this.root.add(mesh)
    }
  }

  add(x: number, z: number, size: number, power: number, color: THREE.Color) {
    const s = this.#all[this.#next++ % this.#all.length]!
    const u = s.mesh.material.uniforms
    s.age = u.uAge!.value = 0
    u.uSeed!.value = Math.random() * 50
    u.uPower!.value = power
    ;(u.uRays!.value as THREE.Vector3[]).forEach((ray, i) => {
      const a = (i + 0.7 * Math.random()) * (Math.PI / 4)
      ray.set(Math.cos(a), Math.sin(a), 0.5 + 0.48 * Math.random())
    })
    ;(u.uColor!.value as THREE.Color).copy(color)
    s.mesh.position.set(x, 0.0145, z)
    s.mesh.scale.set(size, 1, size)
    s.mesh.visible = true
  }

  update(dt: number) {
    for (const s of this.#all) {
      if (!s.mesh.visible) continue
      s.mesh.material.uniforms.uAge!.value = s.age += dt / LIFE
      if (s.age >= 1) s.mesh.visible = false
    }
  }
  clear() {
    for (const s of this.#all) s.mesh.visible = false
  }
}

const WISP_VERT = /* glsl */ `
attribute vec2 aSign; attribute vec4 aTint; varying vec2 vUv; varying vec4 vTint;
void main(){
  // Знак всегда повёрнут к камере и чуть покачивается
  vUv = vec2((uv.x + aSign.x) / 12., uv.y); vTint = aTint;
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
  float s = sin(aSign.y), k = cos(aSign.y);
  c.xy += mat2(k, s, -s, k) * position.xy;
  gl_Position = projectionMatrix * c;
}`
const WISP_FRAG = /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vTint;
void main(){ gl_FragColor = vec4(vTint.rgb * texture2D(uMap, vUv).r * vTint.a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Руны погибшей фигуры отрываются от камня и уходят вверх */
export class Wisps {
  readonly object: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  #next = 0
  #sign: THREE.InstancedBufferAttribute
  #tint: THREE.InstancedBufferAttribute
  #m = new THREE.Matrix4()
  #s: {at: THREE.Vector3; up: number; phase: number; wait: number; age: number; life: number}[]

  constructor(private map: THREE.Texture, private count = 28) {
    const g = new THREE.PlaneGeometry(0.15, 0.17)
    g.setAttribute('aSign', (this.#sign = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)))
    g.setAttribute('aTint', (this.#tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)))
    this.object = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      vertexShader: WISP_VERT, fragmentShader: WISP_FRAG, uniforms: {uMap: {value: map}},
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }), count)
    this.object.frustumCulled = this.object.visible = false
    this.object.renderOrder = 5
    this.#s = Array.from({length: count}, () => ({at: new THREE.Vector3(), up: 0, phase: 0, wait: 0, age: 1, life: 1}))
  }

  burst(x: number, z: number, tall: number, color: THREE.Color, n = 12) {
    for (let k = 0; k < n; k++) {
      const i = this.#next++ % this.count
      const a = Math.random() * 6.28
      const r = 0.12 + Math.random() * 0.28
      Object.assign(this.#s[i]!, {up: 0.55 + Math.random() * 0.6, phase: a, wait: Math.random() * 0.35, age: 0, life: 1.3 + Math.random() * 0.9})
      this.#s[i]!.at.set(x + Math.cos(a) * r, 0.15 + Math.random() * tall * 0.8, z + Math.sin(a) * r)
      this.#sign.setXY(i, Math.floor(Math.random() * 12), 0)
      this.#tint.setXYZW(i, color.r, color.g, color.b, 0)
    }
    this.object.visible = true
  }

  update(dt: number) {
    if (!this.object.visible) return
    let alive = false
    this.#s.forEach((s, i) => {
      if (s.age >= 1) return
      alive = true
      if ((s.wait -= dt) > 0) return
      s.age = Math.min(1, s.age + dt / s.life)
      s.phase += dt * 1.6
      s.at.y += s.up * dt
      s.at.x += Math.cos(s.phase) * dt * 0.16
      s.at.z += Math.sin(s.phase) * dt * 0.16
      this.object.setMatrixAt(i, this.#m.makeTranslation(s.at.x, s.at.y, s.at.z))
      this.#sign.setY(i, Math.sin(s.phase * 1.3) * 0.35)
      this.#tint.setW(i, Math.min(1, s.age * 8) * (1 - s.age) ** 1.4)
    })
    this.object.visible = alive
    this.object.instanceMatrix.needsUpdate = this.#sign.needsUpdate = this.#tint.needsUpdate = true
  }
  clear() {
    for (const s of this.#s) s.age = 1
    this.object.visible = false
  }
  dispose() {
    this.map.dispose()
  }
}
