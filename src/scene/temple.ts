import type {Color} from 'chess.js'
import * as THREE from 'three'
import {Hall, livingRock} from './hall'
import type {StatueFactory} from './statues'
import {makeTable} from './table'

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
  #hall: Hall
  #time = {value: 0}

  /** env: что отражается в мраморе и золоте */
  constructor(me: Color, env: THREE.Texture, renderer: THREE.WebGLRenderer, factory: StatueFactory) {
    this.#board(me, env, renderer)
    this.#hall = new Hall(me, factory, env, this.#flame)
    this.root.add(this.#hall.root)
    this.#lights()
    this.#embers = this.#makeEmbers()
  }

  #board(me: Color, env: THREE.Texture, renderer: THREE.WebGLRenderer) {
    const table = makeTable(me, env, renderer)
    table.name = 'доска'
    this.root.add(table)

    // Скала под доской сужается и уходит во тьму
    const rock = livingRock(this.#time)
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
    col.name = 'скала'
    this.root.add(col)
  }

  #lights() {
    this.root.add(new THREE.HemisphereLight(0x7387b0, 0x16263f, 0.6))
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

  /** Тёплые искры от огней и холодные из бездны */
  #makeEmbers() {
    const n = 200
    const p = new Float32Array(n * 3)
    const tint = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      p.set([(Math.random() - 0.5) * 20, Math.random() * 16 - 11, (Math.random() - 0.5) * 24], i * 3)
      const k = 0.35 + Math.random() * 0.65
      tint.set((i % 3 ? [0.25, 0.65, 1] : [1, 0.55, 0.2]).map(v => v * k), i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3))
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const x = c.getContext('2d')!
    const spot = x.createRadialGradient(16, 16, 0, 16, 16, 16)
    spot.addColorStop(0, '#fff')
    spot.addColorStop(0.3, '#fff9')
    spot.addColorStop(1, '#fff0')
    x.fillStyle = spot
    x.fillRect(0, 0, 32, 32)
    const pts = new THREE.Points(g, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c), vertexColors: true, size: 0.13, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }))
    pts.frustumCulled = false
    this.root.add(pts)
    return pts
  }

  update(time: number, dt: number) {
    this.#flame.uniforms.uTime!.value = this.#time.value = time
    for (const t of this.#torches)
      t.light.intensity = t.base * (0.82 + 0.12 * Math.sin(time * 9 + t.seed) + 0.1 * Math.sin(time * 14.3 + t.seed * 5))
    this.#hall.update(time)
    const p = this.#embers.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.25 + (i % 5) * 0.06)
      if (y > 5) y = -11
      p.setY(i, y)
      p.setX(i, p.getX(i) + Math.sin(time * 0.6 + i) * dt * 0.12)
    }
    p.needsUpdate = true
  }
}
