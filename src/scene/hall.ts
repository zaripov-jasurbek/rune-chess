import type {Color} from 'chess.js'
import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {ghostRuneMaterial, runeTexture, stone} from './stone'
import type {Statue, StatueFactory} from './statues'

const TINT = {w: 0xff9a2e, b: 0x3aa0ff} as const

/** Бесшовный шум одной картинкой: туман и портал берут его готовым, считать в кадре дорого */
const mist = () => {
  const N = 256
  const data = new Uint8Array(N * N * 4)
  const rnd = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v) }
  const layer = (x: number, y: number, n: number) => { // n клеток на картинку, края сходятся
    const [u, v] = [(x / N) * n, (y / N) * n]
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const [a, b] = [u - i, v - j].map(t => t * t * (3 - 2 * t)) as [number, number]
    const at = (p: number, q: number) => rnd((i + p) % n, (j + q) % n, n)
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = layer(x, y, 6) * 0.5 + layer(x, y, 13) * 0.27 + layer(x, y, 29) * 0.15 + layer(x, y, 61) * 0.08
    data.set([v * 255, rnd(x, y, 5) * 255, 0, 255], (y * N + x) * 4)
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

const FLAT_VERT = /* glsl */ `varying vec2 vUv; varying vec3 vAt;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`

// tonemapping и colorspace в конце шейдеров нужны лёгкой графике: она рисует сразу на экран. В высокой они пустые
/** Дно бездны: туман медленно закручивается вокруг скалы, в нём вспыхивают огоньки */
const ABYSS = /* glsl */ `
uniform sampler2D uMist; uniform float uTime; varying vec3 vAt;
void main(){
  float r = length(vAt.xz), a = .9 * log(r + 1.) - uTime * .018;
  vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * vAt.xz;
  float n = texture2D(uMist, p * .021 + uTime * .0016).r;
  float m = texture2D(uMist, p * .052 - uTime * .0024 + n * .22).r;
  // Мелкий слой даёт туману жилки, иначе вблизи он мыльный
  float f = texture2D(uMist, p * .13 + uTime * .003 + m * .12).r;
  float fog = smoothstep(.4, .74, n * .5 + m * .42 + (f - .5) * .34 + .04);
  float wisp = pow(1. - abs(f + m - 1.) * 2., 6.) * fog;
  vec3 col = mix(vec3(.003, .006, .018), vec3(.016, .075, .18), fog) + vec3(.02, .1, .2) * wisp;
  col += vec3(.11, .03, .19) * smoothstep(.5, .8, n) * (.4 + m);
  col += vec3(.05, .24, .4) * pow(fog, 4.) * smoothstep(26., 8., r);
  // Огоньки: каждый мерцает сам по себе
  // Без закрутки: она вытягивала огоньки в чёрточки
  float b = uTime * -.018;
  vec2 g = mat2(cos(b), -sin(b), sin(b), cos(b)) * vAt.xz * 1.1, c = floor(g);
  vec2 h = textureLod(uMist, (c + .5) / 256., 0.).gr;
  vec2 o = textureLod(uMist, (c.yx + 77.5) / 256., 0.).gg;
  float star = step(.93, h.x) * smoothstep(.13, 0., length(fract(g) - .3 - .4 * o)) * (.55 + .45 * sin(uTime * (1. + o.x * 2.) + h.x * 900.));
  col += vec3(.5, .85, 1.) * star;
  gl_FragColor = vec4(col * .5 * smoothstep(48., 20., r), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const PORTAL = /* glsl */ `
uniform sampler2D uMist; uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
void main(){
  vec2 p = vUv * 2. - 1.;
  float r = length(p), a = atan(p.y, p.x) / 6.2832;
  // Без уменьшенных копий: на стыке угла видеокарта берёт не ту, и видна черта
  float n = textureLod(uMist, vec2(a * 2. + r * .7 - uTime * .03, r * .5 - uTime * .07), 0.).r;
  float m = textureLod(uMist, vec2(a * 3. - r * .9 + uTime * .02, r * .9 - uTime * .11), 0.).r;
  float swirl = smoothstep(.38, .72, n * .6 + m * .45);
  vec3 col = uColor * (swirl * (.35 + .9 * r) + .5 * smoothstep(.7, 1., r)) + mix(uColor, vec3(1.), .4) * .3 * smoothstep(.45, 0., r) * (.5 + swirl);
  gl_FragColor = vec4(col * smoothstep(1., .96, r), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Туман вокруг доски: стелется под рамой и редеет наружу */
const HAZE = /* glsl */ `
uniform sampler2D uMist; uniform float uTime; uniform vec3 uColor; varying vec3 vAt;
void main(){
  vec2 q = abs(vAt.xz) - 3.9;
  float away = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  float near = smoothstep(-.2, .8, away) * smoothstep(5.2, 1., away);
  float n = texture2D(uMist, vAt.xz * .055 + vec2(uTime * .006, -uTime * .004)).r;
  float m = texture2D(uMist, vAt.xz * .13 + vec2(-uTime * .009, uTime * .007) + n * .2).r;
  float a = near * smoothstep(.36, .78, n * .55 + m * .5) * .62;
  gl_FragColor = vec4(uColor * (.6 + .8 * m), a);
}`

/** Луч света: гаснет к краям конуса и книзу */
const RAY_VERT = /* glsl */ `varying vec2 vUv; varying float vSoft;
void main(){ vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.); vSoft = abs(dot(normalize(normalMatrix * normal), normalize(-v.xyz))); gl_Position = projectionMatrix * v; }`
const RAY = /* glsl */ `varying vec2 vUv; varying float vSoft; uniform float uTime; uniform vec3 uColor;
void main(){ gl_FragColor = vec4(uColor * pow(clamp(vSoft, 0., 1.), 2.2) * smoothstep(0., .55, vUv.y) * smoothstep(1., .8, vUv.y) * (.85 + .15 * sin(uTime * .7)), 1.); }`

/** Гранёный кристалл: каждая грань своей яркости, рёбра горят, внутри от корня идёт свет */
const CUT = /* glsl */ `{
  float side = dot(normal, normalize(vec3(-.45, .75, .5)));
  float edge = abs(fract(vCut.x * 6. + .5) - .5);
  float rim = smoothstep(fwidth(edge) * 1.6 + .012, 0., edge);
  float core = smoothstep(1.7, -.7, vTall);
  totalEmissiveRadiance *= vColor.rgb * (.07 + .5 * max(side, 0.) * max(side, 0.) + .34 * core * core) + mix(vColor.rgb, vec3(1.), .5) * rim * .55;
}`

type Bob = {mesh: THREE.InstancedMesh; i: number; at: THREE.Vector3; turn: THREE.Quaternion; size: THREE.Vector3; root: THREE.Vector3; phase: number; high: number}

/** Зал вокруг доски. Дальняя сторона (за соперником) богаче: на телефоне именно она в кадре. */
export class Hall {
  readonly root = new THREE.Group()
  #time = {value: 0}
  #seals: THREE.Group[] = []
  #sealMat: THREE.MeshBasicMaterial
  #guards: Statue[] = []
  #bobs: Bob[] = []
  /** Прозрачные слои на пол-экрана: туман и лучи */
  #air: THREE.Object3D[] = []
  #still = new THREE.Matrix4()
  #lift = new THREE.Vector3()

  constructor(me: Color, factory: StatueFactory, env: THREE.Texture, flame: THREE.Material, lite = false) {
    const far = me === 'w' ? -1 : 1 // куда по z смотрит игрок
    const foe: Color = me === 'w' ? 'b' : 'w'
    const noise = mist()
    const paint = (vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters, color?: THREE.Color) =>
      new THREE.ShaderMaterial({vertexShader, fragmentShader, uniforms: {uTime: this.#time, uMist: {value: noise}, uColor: {value: color}}, ...extra})
    const glow = {transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}

    const abyss = new THREE.Mesh(new THREE.PlaneGeometry(110, 110).rotateX(-Math.PI / 2), paint(FLAT_VERT, ABYSS, {}))
    abyss.position.y = -15
    abyss.name = 'бездна'
    abyss.renderOrder = 1 // последней: под доской и скалами её не видно
    this.root.add(abyss)

    const haze = new THREE.Mesh(new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), paint(FLAT_VERT, HAZE, {transparent: true, depthWrite: false}, new THREE.Color(0.05, 0.075, 0.13)))
    haze.position.y = -0.95
    haze.name = 'туман'
    haze.renderOrder = 0.5 // под пламенем и лучами
    this.#air.push(haze)
    this.root.add(haze)

    // Печать над туманом: три кольца рун крутятся в разные стороны
    this.#sealMat = ghostRuneMaterial(0xffffff, runeTexture(23, 16, '#000'))
    for (const [r, w, rep] of [[7.6, 0.8, 3], [9.6, 0.55, 5], [12, 1, 5]] as const) {
      const g = new THREE.RingGeometry(r, r + w, 96, 1)
      const uv = g.getAttribute('uv') as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ((i % 97) / 96) * rep, i > 96 ? 1 : 0)
      const ring = new THREE.Group()
      ring.add(new THREE.Mesh(g.rotateX(-Math.PI / 2), this.#sealMat))
      ring.position.y = -11
      ring.name = 'печать'
      this.#seals.push(ring)
      this.root.add(ring)
    }

    const rock = stone({color: 0x4a4a55, scale: 0.8, bump: 0.08, crack: 0.25, world: true, lite})
    const gold = new THREE.MeshStandardMaterial({color: 0xb98a45, roughness: 0.42, metalness: 1, envMap: env, envMapIntensity: 0.9})
    this.#columns(far, rock, gold, flame)
    this.#gate(far, foe, rock, gold, paint(FLAT_VERT, PORTAL, {side: THREE.DoubleSide}, new THREE.Color(TINT[foe])))
    this.#isles(far, foe, me, env, lite)

    // Стражи: те же короли, только великаны из тёмного камня
    const granite = stone({color: 0x59606f, scale: 2.6, bump: 0.02, crack: 0, ao: true, env, roughness: 0.75, metal: 0x9a835a, lite})
    for (const s of [-1, 1]) {
      const g = factory.make('k', foe)
      const body = g.root.children[0] as THREE.Mesh
      body.material = granite
      body.castShadow = body.receiveShadow = false
      g.root.children[2]!.visible = false // контур великану не нужен
      g.root.scale.setScalar(3.5)
      g.root.name = 'стражи'
      g.root.position.set(s * 2.75, -4.7, far * 9)
      g.root.rotation.y = g.face - s * far * -0.16
      this.#guards.push(g)
      this.root.add(g.root)
      // Скала под стражем
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.5, 9, 9, 6), rock)
      base.position.set(s * 2.75, -9.18, far * 9)
      this.root.add(base)
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 2.1, 11, 32, 1, true), paint(RAY_VERT, RAY, {...glow, side: THREE.DoubleSide}, new THREE.Color(0.055, 0.085, 0.14)))
      ray.position.set(s * 2.75, 0.6, far * 9)
      ray.renderOrder = 2
      ray.name = 'лучи'
      this.#air.push(ray)
      this.root.add(ray)
    }
  }

  /** Точёные колонны с желобками, золотыми кольцами, рунами и огнём в чаше */
  #columns(far: number, rock: THREE.Material, gold: THREE.Material, flame: THREE.Material) {
    const spots: [number, number][] = [
      [-6.6, -6.2], [6.6, -6.2], [-6.9, 0], [6.9, 0], [-6.6, 6.2], [6.6, 6.2],
      [-2.6, -far * 9.6], [2.6, -far * 9.6], [-10.5, -11], [10.5, -11], [-10.5, 11], [10.5, 11]
    ]
    const P = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y))
    const shaft = new THREE.LatheGeometry(P([[0.76, -16], [0.6, 0.7], [0.62, 0.75], [0.62, 1.15], [0.66, 1.2], [0.9, 1.55], [0.9, 1.75], [0.78, 1.8], [0, 1.8]]), 48)
    const pos = shaft.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0.72) continue
      const k = 1 - 0.09 * Math.abs(Math.cos(Math.atan2(pos.getX(i), pos.getZ(i)) * 6))
      pos.setX(i, pos.getX(i) * k)
      pos.setZ(i, pos.getZ(i) * k)
    }
    shaft.computeVertexNormals()
    const trim = new THREE.LatheGeometry(P([[0.6, 0.66], [0.69, 0.7], [0.69, 0.76], [0.6, 0.8], [0.6, 1.12], [0.7, 1.15], [0.7, 1.2], [0.6, 1.24], [0.6, 1.5], [0.95, 1.6], [0.95, 1.7], [0.6, 1.76], [0.3, 1.8], [0.26, 1.95], [0.55, 2.2], [0.6, 2.36], [0.5, 2.32], [0, 2.15]]), 28)
    const band = new THREE.CylinderGeometry(0.635, 0.635, 0.3, 32, 1, true).translate(0, 0.955, 0)
    const uv = band.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.9)
    const plane = new THREE.PlaneGeometry(1.5, 2.9).translate(0, 1.3, 0)
    // Два малых огня у дальней лестницы, остальные на колоннах. У ближней они закрывали бы свои фигуры
    const posts = [-1, 1].map(x => [x * 1.55, far * 5.35] as [number, number])
    const fires = [...spots, ...posts]
    plane.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(fires.map((_, i) => (i * 0.37) % 1)), 1))
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n = spots.length) => {
      const mesh = new THREE.InstancedMesh(g, m, n)
      this.root.add(mesh)
      return mesh
    }
    const from = this.root.children.length
    const cols = many(shaft, rock), trims = many(trim, gold)
    const bands = many(band, ghostRuneMaterial(0xd9781c, runeTexture(5, 12, '#000')))
    const fire = many(plane, flame, fires.length)
    fire.frustumCulled = false
    fire.renderOrder = 3
    const bowl = many(new THREE.LatheGeometry(P([[0, -0.9], [0.05, -0.8], [0.05, -0.1], [0.12, 0], [0.27, 0.12], [0.3, 0.2], [0.25, 0.18], [0, 0.1]]), 20), gold, posts.length)
    const m = new THREE.Matrix4()
    fires.forEach(([x, z], i) => {
      const small = i >= spots.length
      const y = small ? 0.1 : -0.9 - ((i * 29) % 11) * 0.07
      if (small) bowl.setMatrixAt(i - spots.length, m.makeTranslation(x, y, z))
      else for (const c of [cols, trims, bands]) c.setMatrixAt(i, m.makeRotationY(i * 1.3).setPosition(x, y, z))
      // Щит огня повёрнут к камере и размера из матрицы не берёт, поэтому малые огни сажаем глубже в чашу
      fire.setMatrixAt(i, m.makeTranslation(x, small ? y - 0.12 : y + 2.25, z))
    })
    for (const o of this.root.children.slice(from)) o.name = 'колонны'
    fire.name = 'огонь'
  }

  /** Парящие ступени в обе стороны и портал в конце дальней лестницы */
  #gate(far: number, foe: Color, rock: THREE.Material, gold: THREE.Material, swirl: THREE.Material) {
    const n = 7
    const slab = new RoundedBoxGeometry(2.1, 0.26, 0.84, 2, 0.04)
    const steps = new THREE.InstancedMesh(slab, rock, n * 2)
    const edges = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.3, 0.88), gold, n * 4)
    // Надпись на каждой ступени своя: сдвигаем картинку по номеру ступени
    const signs = this.#stepSigns()
    const lines = [foe, foe === 'w' ? 'b' : 'w'].map((side, k) => {
      const m = ghostRuneMaterial(new THREE.Color(TINT[side as Color]).multiplyScalar(k ? 0.55 : 0.8), signs)
      m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x += float(gl_InstanceID * 5) / 12.;') }
      m.customProgramCacheKey = () => 'steps'
      return new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 0.3).rotateX(-Math.PI / 2).rotateY(far < 0 ? 0 : Math.PI), m, n)
    })
    for (let i = 0; i < n * 2; i++) {
      const s = i < n ? far : -far
      const k = i % n
      const at = new THREE.Vector3(0, -0.4 - k * (i < n ? 0.42 : 0.3), s * (5.15 + k * 0.94))
      const phase = k * 0.8 + (i < n ? 0 : 2)
      this.#bob(steps, i, at, phase, 0.035)
      for (const x of [0, 1]) this.#bob(edges, i * 2 + x, new THREE.Vector3(x ? 1.05 : -1.05, at.y, at.z), phase, 0.035)
      this.#bob(lines[i < n ? 0 : 1]!, k, new THREE.Vector3(0, at.y + 0.136, at.z), phase, 0.035)
    }
    for (const o of [steps, edges, ...lines]) o.name = 'ступени'
    steps.renderOrder = edges.renderOrder = -1
    this.root.add(steps, edges, ...lines)

    const gate = new THREE.Group()
    gate.add(new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), swirl))
    gate.add(new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.2, 10, 48), rock))
    for (const r of [1.45, 1.82]) gate.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, 48), gold))
    gate.name = 'портал'
    gate.position.set(0, -2.6, far * 12.2)
    gate.rotation.set(-0.55, far < 0 ? 0 : Math.PI, 0, 'YXZ')
    this.root.add(gate)
  }
  #stepSigns() {
    const t = runeTexture(61, 12, '#000')
    t.repeat.set(5 / 12, 1)
    return t
  }

  /** Летающие скалы с кристаллами */
  #isles(far: number, foe: Color, me: Color, env: THREE.Texture, lite: boolean) {
    // x, y, z, размер. z считаем от игрока: плюс это дальняя сторона
    const spots = [
      [-4.6, -2.6, 7.4, 0.75], [4.7, -3.2, 7.9, 0.85], [-1.2, -6.5, 14, 0.9], [4.8, -5, 12.5, 1.1], [-5.2, -5.5, 12, 1.2],
      [-3.9, -3.4, -7.2, 0.7], [3.9, -4.2, -7.8, 0.8], [-8.6, -3, 3, 1.1], [8.8, -3.6, -2.6, 1.2], [9.4, -2, 5.5, 0.8], [-9.2, -4, -4.4, 0.9]
    ] as const
    const lump = new THREE.IcosahedronGeometry(1, 3)
    const p = lump.getAttribute('position') as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const k = 1 + 0.16 * Math.sin(v.x * 5 + v.y * 3) * Math.sin(v.z * 4 + 1) + 0.09 * Math.sin(v.y * 9 + v.x * 7)
      // Сверху плоско, книзу сходится клином
      p.setXYZ(i, v.x * k * (v.y < 0 ? 1 + v.y * 0.55 : 1), v.y > 0 ? v.y * 0.28 : v.y * 1.35 * k, v.z * k * (v.y < 0 ? 1 + v.y * 0.55 : 1))
    }
    lump.computeVertexNormals()
    const isles = new THREE.InstancedMesh(lump, stone({color: 0x4c4a55, scale: 1.4, bump: 0.06, crack: 0.3, lite}), spots.length)
    const cut = new THREE.CylinderGeometry(0.62, 1, 1.5, 6, 1).toNonIndexed()
    const tip = new THREE.ConeGeometry(0.62, 0.8, 6, 1).translate(0, 1.15, 0).toNonIndexed()
    const crystal = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'uv'])
      crystal.setAttribute(name, new THREE.BufferAttribute(new Float32Array([...cut.getAttribute(name).array, ...tip.getAttribute(name).array]), cut.getAttribute(name).itemSize))
    cut.dispose()
    tip.dispose()
    crystal.computeVertexNormals()
    const shards = new THREE.InstancedMesh(crystal, new THREE.MeshStandardMaterial({color: 0x222222, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.12, flatShading: true, envMap: env, envMapIntensity: 0.9}), spots.length * 4)
    // Цвет кристалла у каждого свой, поэтому светимость умножаем на цвет экземпляра
    ;(shards.material as THREE.MeshStandardMaterial).onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${CUT}`)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCut; varying float vTall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = uv; vTall = position.y;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCut; varying float vTall;')
    }
    spots.forEach(([x, y, z, size], i) => {
      const at = new THREE.Vector3(x, y, z * far)
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.9)
      this.#bob(isles, i, at, i * 1.3, 0.16, turn, new THREE.Vector3(size, size, size))
      const tint = new THREE.Color(z > 0 ? TINT[foe] : TINT[me])
      for (let k = 0; k < 4; k++) {
        const a = i * 2.1 + k * 1.7
        const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(a) * 0.35 * (k ? 1 : 0.2), a, -Math.sin(a) * 0.35 * (k ? 1 : 0.2)))
        const w = size * (k ? 0.1 + 0.03 * (k % 2) : 0.17)
        const root = new THREE.Vector3(Math.sin(a) * size * (k ? 0.42 : 0.05), size * 0.3, Math.cos(a) * size * (k ? 0.42 : 0.05))
        shards.setColorAt(i * 4 + k, tint)
        this.#bob(shards, i * 4 + k, at.clone().add(root), i * 1.3, 0.16, lean, new THREE.Vector3(w, w * (k ? 2.2 : 3.2), w))
      }
    })
    isles.name = shards.name = 'острова'
    this.root.add(isles, shards)
  }

  #bob(mesh: THREE.InstancedMesh, i: number, at: THREE.Vector3, phase: number, high: number, turn = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1)) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.#bobs.push({mesh, i, at, turn, size, root: at.clone(), phase, high})
  }

  set air(on: boolean) {
    for (const o of this.#air) o.visible = on
  }

  update(time: number) {
    this.#time.value = time
    this.#seals.forEach((s, i) => { s.rotation.y = time * (i % 2 ? -0.045 : 0.03) })
    this.#sealMat.color.setHex(0x2c86e8).multiplyScalar(0.22 + 0.07 * Math.sin(time * 0.7))
    for (const g of this.#guards) g.update(time * 0.6)
    for (const b of this.#bobs) {
      this.#lift.copy(b.at).y += Math.sin(time * 0.6 + b.phase) * b.high
      b.mesh.setMatrixAt(b.i, this.#still.compose(this.#lift, b.turn, b.size))
      b.mesh.instanceMatrix.needsUpdate = true
    }
  }
}

/** Скала под доской: по трещинам, чем глубже, тем ярче, бежит свет */
export const livingRock = (time: {value: number}, lite = false) => {
  const m = stone({color: 0x3f3e47, scale: 0.9, bump: 0.12, world: true, lite})
  const inner = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r)
    s.uniforms.uTime = time
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float vein = crackLine;
          float deep = smoothstep(-.7, -4.5, vStone.y);
          float pulse = .55 + .45 * sin(uTime * 1.1 + vStone.y * 1.4 + vStone.x * .6);
          totalEmissiveRadiance += vec3(.05, .42, 1.) * (smoothstep(.022, 0., vein) * .42 + smoothstep(.1, 0., vein) * .05) * deep * pulse;
        }`)
  }
  m.customProgramCacheKey = () => 'livingRock'
  return m
}
