import type {Color} from 'chess.js'
import * as THREE from 'three'
import {ghostRuneMaterial, runeTexture, stone} from './stone'

const FLAME_VERT = /* glsl */ `
attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main(){
  vUv = uv; vSeed = aSeed;
  // Щит всегда повёрнут к камере
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
  c.xy += position.xy;
  gl_Position = projectionMatrix * c;
}`
const FLAME_FRAG = /* glsl */ `
uniform float uTime; varying vec2 vUv; varying float vSeed;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 p = vUv * 2. - 1.;
  float t = uTime * 2.4 + vSeed * 20.;
  p.x += (n(vec2(p.x * 2., p.y * 2. - t)) - .5) * .7 * (vUv.y);
  float w = .55 * (1. - vUv.y) + .03;
  float body = smoothstep(w, w * .2, abs(p.x)) * smoothstep(0., .12, vUv.y);
  body *= smoothstep(.2, .75, n(vec2(p.x * 3., vUv.y * 3. - t * 1.2)) + (1. - vUv.y) * .75);
  vec3 col = mix(vec3(1., .22, .03), vec3(1., .75, .3), body * (1. - vUv.y * .6));
  gl_FragColor = vec4(col * body * 1.5, 1.);
}`

/** Зал над пропастью: всё, что не относится к самой партии. */
export class Temple {
  readonly root = new THREE.Group()
  #flame = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms: {uTime: {value: 0}},
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  })
  #torches: {light: THREE.PointLight; base: number; seed: number}[] = []
  #embers: THREE.Points
  #seal: THREE.Group
  #sealMat: THREE.MeshBasicMaterial

  constructor(me: Color) {
    this.#board(me)
    this.#hall()
    this.#lights()
    this.#embers = this.#makeEmbers()

    // Печать глубоко в бездне, медленно вращается
    const tex = runeTexture(23, 16, '#000')
    this.#sealMat = ghostRuneMaterial(0x1d6fd0, tex)
    this.#seal = new THREE.Group()
    for (const [r, w, rep] of [[9, 0.9, 4], [11.5, 0.7, 6], [14, 0.9, 6]] as const) {
      const g = new THREE.RingGeometry(r, r + w, 96, 1)
      const uv = g.getAttribute('uv') as THREE.BufferAttribute
      const pos = g.getAttribute('position')
      for (let i = 0; i < uv.count; i++) {
        const row = i >= uv.count / 2 ? 1 : 0
        uv.setXY(i, ((i % (uv.count / 2)) / (uv.count / 2 - 1)) * rep, row)
        void pos
      }
      const m = new THREE.Mesh(g, this.#sealMat)
      m.rotation.x = -Math.PI / 2
      this.#seal.add(m)
    }
    this.#seal.position.y = -17
    this.root.add(this.#seal)
  }

  #board(me: Color) {
    const tile = new THREE.BoxGeometry(0.965, 0.3, 0.965)
    const tiles = new THREE.InstancedMesh(tile, stone({color: 0xffffff, scale: 1.5, bump: 0.05, world: true, roughness: 0.75}), 64)
    const m = new THREE.Matrix4()
    const light = new THREE.Color(0x666268)
    const dark = new THREE.Color(0x17181f)
    for (let i = 0; i < 64; i++) {
      const f = i % 8
      const r = i >> 3
      // Плиты чуть неровные, как в старом храме
      m.makeTranslation(f - 3.5, -0.15 - ((i * 37) % 7) * 0.003, 3.5 - r)
      tiles.setMatrixAt(i, m)
      tiles.setColorAt(i, (f + r) % 2 ? light : dark)
    }
    tiles.receiveShadow = true
    this.root.add(tiles)

    const rock = stone({color: 0x3d3b3c, scale: 0.9, bump: 0.12, world: true})
    const frame = (w: number, d: number, x: number, z: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, d), rock)
      b.position.set(x, -0.17, z)
      b.receiveShadow = true
      this.root.add(b)
    }
    frame(9, 0.48, 0, 4.26)
    frame(9, 0.48, 0, -4.26)
    frame(0.48, 8.04, 4.26, 0)
    frame(0.48, 8.04, -4.26, 0)

    // Скала под доской сужается и уходит во тьму
    const pillar = new THREE.CylinderGeometry(6.3, 2.6, 16, 4, 14).rotateY(Math.PI / 4)
    const p = pillar.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      if (y > 7.9) continue
      const k = 1 + Math.sin(y * 2.3 + p.getX(i)) * 0.05 + Math.sin(y * 5.1 + p.getZ(i) * 2) * 0.035
      p.setX(i, p.getX(i) * k)
      p.setZ(i, p.getZ(i) * k)
    }
    pillar.computeVertexNormals()
    const col = new THREE.Mesh(pillar, rock)
    col.position.y = -8.32
    this.root.add(col)

    // Буквы и цифры на раме, повёрнуты к игроку
    const side = me === 'w' ? 1 : -1
    for (let i = 0; i < 8; i++) {
      const file = me === 'w' ? i : 7 - i
      const rank = me === 'w' ? i : 7 - i
      this.#glyph('abcdefgh'[file]!, (i - 3.5) * side, 4.26 * side, side)
      this.#glyph(String(rank + 1), -4.26 * side, (3.5 - i) * side, side)
    }
  }

  #glyph(text: string, x: number, z: number, side: number) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    g.font = '600 46px Georgia, serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#d9c79c'
    g.fillText(text, 32, 34)
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.4),
      new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.75, depthWrite: false})
    )
    m.rotation.set(-Math.PI / 2, 0, side > 0 ? 0 : Math.PI)
    m.position.set(x, 0.056, z)
    this.root.add(m)
  }

  #hall() {
    const rock = stone({color: 0x45423f, scale: 0.7, bump: 0.14, world: true})
    // Колонны вокруг доски поднимаются из бездны
    const shaft = new THREE.LatheGeometry(
      [[0.95, -16], [0.78, 1.2], [0.98, 1.35], [1.05, 1.7], [0.86, 1.85], [0.7, 2.0], [0, 2.0]].map(([x, y]) => new THREE.Vector2(x, y)), 10)
    const spots: [number, number][] = [
      [-6.6, -6.2], [6.6, -6.2], [-6.9, 0], [6.9, 0], [-6.6, 6.2], [6.6, 6.2],
      [-2.6, -9.6], [2.6, -9.6], [-2.6, 9.6], [2.6, 9.6], [-10.5, -11], [10.5, -11], [-10.5, 11], [10.5, 11]
    ]
    const cols = new THREE.InstancedMesh(shaft, rock, spots.length)
    const bowl = new THREE.LatheGeometry([[0.12, 2], [0.2, 2.1], [0.5, 2.35], [0.54, 2.48], [0.44, 2.42], [0, 2.3]].map(([x, y]) => new THREE.Vector2(x, y)), 14)
    const bowls = new THREE.InstancedMesh(bowl, new THREE.MeshStandardMaterial({color: 0x3a2a1c, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide}), spots.length)
    const plane = new THREE.PlaneGeometry(1.3, 1.9).translate(0, 0.8, 0)
    plane.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(spots.map((_, i) => (i * 0.37) % 1)), 1))
    const fire = new THREE.InstancedMesh(plane, this.#flame, spots.length)
    const m = new THREE.Matrix4()
    spots.forEach(([x, z], i) => {
      const y = -0.9 - ((i * 29) % 11) * 0.09
      cols.setMatrixAt(i, m.makeRotationY(i * 1.3).setPosition(x, y, z))
      bowls.setMatrixAt(i, m.makeTranslation(x, y, z))
      fire.setMatrixAt(i, m.makeTranslation(x, y + 2.4, z))
    })
    fire.frustumCulled = false
    fire.renderOrder = 3
    this.root.add(cols, bowls, fire)

    // Обломки моста, повисшие над пропастью с обеих сторон
    const slab = new THREE.BoxGeometry(2.2, 0.4, 1)
    const bridge = new THREE.InstancedMesh(slab, rock, 8)
    const q = new THREE.Quaternion()
    for (let i = 0; i < 8; i++) {
      const s = i < 4 ? -1 : 1
      const k = i % 4
      q.setFromEuler(new THREE.Euler(k * 0.07 * s, k * 0.05, (k % 2 ? 1 : -1) * 0.04 * k))
      bridge.setMatrixAt(i, m.compose(new THREE.Vector3((k % 2) * 0.1, -0.35 - k * k * 0.1, s * (5.1 + k * 1.12)), q, new THREE.Vector3(1, 1, 1)))
    }
    this.root.add(bridge)
  }

  #lights() {
    this.root.add(new THREE.HemisphereLight(0x7387b0, 0x14100f, 0.55))
    const key = new THREE.DirectionalLight(0xffd9a8, 2.4)
    key.position.set(-7, 9, 1.5)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, {left: -6, right: 6, top: 6, bottom: -6, near: 2, far: 22})
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.025
    key.shadow.radius = 4
    // Холодный свет сзади очерчивает тёмные статуи
    const rimA = new THREE.DirectionalLight(0x6d9dff, 1.7)
    rimA.position.set(5, 5, -8)
    const rimB = new THREE.DirectionalLight(0x6d9dff, 0.9)
    rimB.position.set(-4, 4, 9)
    this.root.add(key, rimA, rimB)
    for (const [x, z, seed] of [[-5.6, -5.2, 0], [5.6, -5.2, 2.1], [-5.6, 5.2, 4.4], [5.6, 5.2, 1.2]] as const) {
      const light = new THREE.PointLight(0xff7a2c, 20, 12, 1.8)
      light.position.set(x, 2.2, z)
      this.#torches.push({light, base: 20, seed})
      this.root.add(light)
    }
  }

  #makeEmbers() {
    const n = 90
    const p = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) p.set([(Math.random() - 0.5) * 18, Math.random() * 14 - 9, (Math.random() - 0.5) * 18], i * 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    const pts = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xff9a45, size: 0.05, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false
    }))
    pts.frustumCulled = false
    this.root.add(pts)
    return pts
  }

  update(time: number, dt: number) {
    this.#flame.uniforms.uTime!.value = time
    for (const t of this.#torches)
      t.light.intensity = t.base * (0.82 + 0.12 * Math.sin(time * 9 + t.seed) + 0.1 * Math.sin(time * 14.3 + t.seed * 5))
    this.#seal.rotation.y = time * 0.03
    this.#sealMat.color.setHex(0x1d6fd0).multiplyScalar(0.3 + 0.1 * Math.sin(time * 0.7))
    const p = this.#embers.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.25 + (i % 5) * 0.06)
      if (y > 5) y = -9
      p.setY(i, y)
      p.setX(i, p.getX(i) + Math.sin(time * 0.6 + i) * dt * 0.12)
    }
    p.needsUpdate = true
  }
}
