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
uniform float uTime; uniform vec3 uWarm, uDeep; varying vec2 vUv; varying float vSeed;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  // Огонь занимает низ щита, выше дым и искры
  vec2 p = vec2(vUv.x * 2. - 1., vUv.y * 1.6);
  float t = uTime * 2.2 + vSeed * 20., y = p.y;
  // Два слоя завихрений: крупные раскачивают язык, мелкие рвут край
  float big = n(vec2(p.x * 1.4 + vSeed * 9., y * 1.6 - t)) - .5, small = n(vec2(p.x * 5., y * 4.5 - t * 1.9)) - .5;
  float x = p.x + (big * .75 + small * .3) * y;
  float lick = .82 + .3 * (n(vec2(t * .8, vSeed * 30.)) - .5); // язык то выше, то ниже
  float rise = clamp(y / lick, 0., 1.);
  float w = .5 * sqrt(clamp(rise * 7., 0., 1.)) * pow(1. - rise, .75);
  float d = abs(x) / max(w, .001);
  float tear = smoothstep(.1, .6, n(vec2(x * 4.5, y * 3.4 - t * 1.5)) + (1. - rise) * .8);
  float outer = smoothstep(1., .25, d) * tear * step(y, lick);
  float inner = smoothstep(.62, .0, d) * smoothstep(.75, .15, rise) * tear;
  vec3 col = mix(uDeep, uWarm, smoothstep(.1, .9, outer)) * outer * 1.05 + mix(uWarm, vec3(1.), .55) * inner * 1.1;
  // У самой чаши пламя прозрачное и синеватое, как настоящее
  col *= smoothstep(.01, .16, y);
  col += vec3(.05, .16, .5) * smoothstep(1., 0., length(vec2(p.x / .4, (y - .11) / .1)));
  // Искры отрываются и гаснут
  for (int i = 0; i < 4; i++) {
    float s = float(i) + vSeed * 13., life = fract(t * .21 + h(vec2(s, 3.)));
    vec2 at = vec2((h(vec2(s, floor(t * .21 + h(vec2(s, 3.))))) - .5) * .5 + sin(life * 7. + s) * .16 * life, .25 + life * 1.25);
    col += uWarm * smoothstep(.035, 0., length((p - at) * vec2(1., 1.35))) * (1. - life) * 2.;
  }
  float smoke = smoothstep(.45, .95, n(vec2(p.x * 2. + big, y * 2. - t * .55)) + .25) * smoothstep(.55, 1., y) * smoothstep(1.6, 1.05, y) * smoothstep(.75, .1, abs(p.x + big * .5));
  gl_FragColor = vec4(col * 1.25 + vec3(.018, .016, .02) * smoke, smoke * .32);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const FIRE = {warm: 0xffcf7a, deep: 0xff5a10, light: 0xff7a2c}
/** Цвет огней, когда партия решена: золотой у белых, синий у чёрных */
const VICTORY = {w: {warm: 0xffe9a0, deep: 0xffa21a, light: 0xffb84a}, b: {warm: 0xa8dcff, deep: 0x1466ff, light: 0x3a8cff}} as const

/** Огни, пока король под шахом */
const ALARM = {warm: 0xff8a5a, deep: 0xd01208, light: 0xff2c14}

/** Зал над пропастью: всё, что не относится к самой партии. */
export class Temple {
  readonly root = new THREE.Group()
  #flame = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms: {uTime: {value: 0}, uWarm: {value: new THREE.Color(FIRE.warm)}, uDeep: {value: new THREE.Color(FIRE.deep)}},
    // Огонь прибавляется к фону, а дым его затеняет
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  })
  #torches: {light: THREE.PointLight; base: number; seed: number}[] = []
  #embers: THREE.Points
  #hall: Hall
  #time = {value: 0}

  /** env: что отражается в мраморе и золоте */
  constructor(me: Color, env: THREE.Texture, renderer: THREE.WebGLRenderer, factory: StatueFactory, lite = false) {
    this.#board(me, env, renderer, lite)
    this.#hall = new Hall(me, factory, env, this.#flame, lite)
    this.root.add(this.#hall.root)
    this.#lights(me, lite)
    this.#embers = this.#makeEmbers()
  }

  get hall() {
    return this.#hall.root
  }
  /** Туман и лучи в зале */
  set air(on: boolean) {
    this.#hall.air = on
  }

  #board(me: Color, env: THREE.Texture, renderer: THREE.WebGLRenderer, lite: boolean) {
    const table = makeTable(me, env, renderer)
    table.name = 'доска'
    this.root.add(table)

    // Скала под доской сужается и уходит во тьму
    const rock = livingRock(this.#time, lite)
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

  #lights(me: Color, lite: boolean) {
    // Без четырёх огней и второго холодного света их отблеск заменяет рассеянный
    this.root.add(lite ? new THREE.HemisphereLight(0xa08c80, 0x2a2a38, 0.9) : new THREE.HemisphereLight(0x7387b0, 0x16263f, 0.5))
    // Главный свет это прожектор с мягким краем: он падает только на доску, поэтому зал остаётся в полутьме
    const key = new THREE.SpotLight(0xffdcb0, 3.1, 0, 0.36, 0.45, 0)
    key.position.set(-12, 16.5, 3.4)
    key.castShadow = true
    key.shadow.mapSize.setScalar(lite ? 1024 : 2048)
    Object.assign(key.shadow.camera, {near: 11, far: 30})
    key.shadow.bias = -0.0006
    key.shadow.normalBias = lite ? 0.04 : 0.025
    key.shadow.radius = 4
    // Холодный свет сзади очерчивает тёмные статуи
    const rimA = new THREE.DirectionalLight(0x6d9dff, 1.45)
    rimA.position.set(5, 5, -8)
    const rimB = new THREE.DirectionalLight(0x6d9dff, 0.9)
    rimB.position.set(-4, 4, 9)
    this.root.add(key, key.target, rimA)
    if (lite) {
      // Один тёплый свет со стороны игрока вместо четырёх огней
      const front = new THREE.DirectionalLight(0xffc48a, 1.5)
      front.position.set(1.5, 4, me === 'w' ? 8 : -8)
      this.root.add(front)
      return
    }
    this.root.add(rimB)
    for (const [x, z, seed] of [[-5.6, -5.2, 0], [5.6, -5.2, 2.1], [-5.6, 5.2, 4.4], [5.6, 5.2, 1.2]] as const) {
      const light = new THREE.PointLight(FIRE.light, 20, 12, 1.8)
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

  /** Огни переходят к цвету победителя, k от 0 до 1 */
  mood(winner: Color, k: number) {
    this.#won = {winner, k}
    this.#tint()
  }
  #won: {winner: Color; k: number} = {winner: 'w', k: 0}
  /** Король под шахом: огни краснеют и бьются. alarm это цель, fear это сколько уже есть */
  alarm = false
  #fear = 0
  #power = 1
  #mix = new THREE.Color()

  #tint() {
    const {winner, k} = this.#won
    const paint = (c: THREE.Color, part: 'warm' | 'deep' | 'light') =>
      c.set(FIRE[part]).lerp(this.#mix.set(ALARM[part]), this.#fear * 0.85).lerp(this.#mix.set(VICTORY[winner][part]), k)
    paint(this.#flame.uniforms.uWarm!.value as THREE.Color, 'warm')
    paint(this.#flame.uniforms.uDeep!.value as THREE.Color, 'deep')
    this.#power = 1 + 0.5 * k + 0.25 * this.#fear
    for (const {light} of this.#torches) paint(light.color, 'light')
  }

  update(time: number, dt: number) {
    this.#flame.uniforms.uTime!.value = this.#time.value = time
    const goal = this.alarm ? 1 : 0
    if (this.#fear !== goal) {
      this.#fear += (goal - this.#fear) * (1 - Math.exp(-dt * 3))
      if (Math.abs(goal - this.#fear) < 0.004) this.#fear = goal
      this.#tint()
    }
    const beat = 1 + 0.22 * this.#fear * Math.sin(time * 6) // в такт дрожи короля
    for (const t of this.#torches)
      t.light.intensity = t.base * this.#power * beat * (0.82 + 0.12 * Math.sin(time * 9 + t.seed) + 0.1 * Math.sin(time * 14.3 + t.seed * 5))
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
