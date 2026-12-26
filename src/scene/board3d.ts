import type {Color, Move, Square} from 'chess.js'
import * as THREE from 'three'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import type {BoardOptions, BoardView} from '../board'
import {askPromotion} from '../promo'
import {type Act, attack, type Cue, walk} from './acts'
import {loadFigures} from './figure'
import {Particles} from './particles'
import {resolveTap, squareToXZ, xzToSquare} from './pick'
import {Debris} from './shatter'
import {LOOK, SIZE, Statue, StatueFactory} from './statues'
import {Temple} from './temple'

type Tween = {t: number; time: number; step: (k: number) => void; end?: () => void}
type Mark = 'select' | 'move' | 'capture' | 'last' | 'check'

const ease = (k: number) => k * k * (3 - 2 * k)
const FOV = 30
const PITCH = 0.98 // около 56° над горизонтом

export class Board3D implements BoardView {
  readonly el = document.createElement('div')
  #renderer: THREE.WebGLRenderer
  #composer: EffectComposer
  #bloom: UnrealBloomPass
  #scene = new THREE.Scene()
  #camera = new THREE.PerspectiveCamera(FOV, 1, 1, 80)
  #temple: Temple
  #factory: StatueFactory
  #statues = new Map<Square, Statue>()
  #dying = new Set<Statue>()
  #tweens = new Set<Tween>()
  #marks = new THREE.Group()
  #markMat: Record<Mark, THREE.MeshBasicMaterial>
  #markGeo = new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2)
  #dust = new Particles({count: 320, color: 0xa8967a, size: 0.26, opacity: 0.32, gravity: 0.5})
  #sparks = new Particles({count: 480, size: 0.13, opacity: 1, gravity: 4, glow: true})
  #sparkColor = {w: new THREE.Color(LOOK.w.rune).multiplyScalar(2.2), b: new THREE.Color(LOOK.b.rune).multiplyScalar(2.2)}
  #debris = new Debris()
  /** Кольцо от удара, одно на всю доску */
  #wave: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  #selected: Square | null = null
  #shown: readonly string[] = []
  #raf = 0
  #last = 0
  #time = 0
  #yaw = 0
  #shake = 0
  #ratio = Math.min(devicePixelRatio, 2)
  #slow = 0
  #fast = 0
  #insets = {top: 0, bottom: 0}
  #abort = new AbortController()
  #resize: ResizeObserver
  #calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** Среднее время кадра в мс, для проверки скорости. */
  frameMs = 0

  static async open(o: BoardOptions) {
    return new Board3D(o, await loadFigures())
  }

  private constructor(private o: BoardOptions, figures: Awaited<ReturnType<typeof loadFigures>>) {
    this.#factory = new StatueFactory(figures)
    this.el.className = 'board3d'
    const r = (this.#renderer = new THREE.WebGLRenderer({antialias: false, powerPreference: 'high-performance'}))
    r.setPixelRatio(this.#ratio)
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.15
    r.domElement.setAttribute('role', 'img')
    r.domElement.setAttribute('aria-label', 'Шахматная доска')
    this.el.append(r.domElement)

    this.#scene.background = new THREE.Color(0x05070c)
    this.#scene.fog = new THREE.Fog(0x05070c, 19, 38)
    this.#temple = new Temple(o.me)
    this.#scene.add(this.#temple.root, this.#marks)

    const ring = this.#markTexture('ring')
    const dot = this.#markTexture('dot')
    const slab = this.#markTexture('slab')
    const mat = (map: THREE.Texture, color: number, k: number) =>
      new THREE.MeshBasicMaterial({map, color: new THREE.Color(color).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})
    this.#markMat = {
      select: mat(slab, 0xffb43a, 0.6), move: mat(dot, 0xffd890, 0.7), capture: mat(ring, 0xff5a2a, 1.5),
      last: mat(slab, 0x8d7a4a, 0.55), check: mat(slab, 0xff2412, 1.2)
    }
    this.#wave = new THREE.Mesh(this.#markGeo, mat(ring, 0xffffff, 1))
    this.#wave.renderOrder = 2
    this.#wave.visible = false
    this.#scene.add(this.#wave, this.#dust.points, this.#sparks.points, this.#debris.root)

    const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4})
    this.#composer = new EffectComposer(r, target)
    this.#composer.setPixelRatio(this.#ratio)
    this.#bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.45, 0.9)
    this.#composer.addPass(new RenderPass(this.#scene, this.#camera))
    this.#composer.addPass(this.#bloom)
    this.#composer.addPass(new OutputPass())

    this.#sync()
    this.#shown = [...o.game.moves]
    this.render()
    this.#input()
    this.#resize = new ResizeObserver(() => this.#layout())
    this.#resize.observe(this.el)
    this.#warm()
    this.#raf = requestAnimationFrame(this.#frame)
  }

  // ---------- вид ----------

  /** Сколько места сверху и снизу занимает интерфейс, в пикселях. */
  setInsets(top: number, bottom: number) {
    if (top === this.#insets.top && bottom === this.#insets.bottom) return
    this.#insets = {top, bottom}
    this.#layout()
  }

  #layout() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    if (!w || !h) return
    this.#renderer.setSize(w, h)
    this.#composer.setSize(w, h)
    this.#bloom.setSize((w * this.#ratio) / 2, (h * this.#ratio) / 2)
    this.#camera.aspect = w / h
    this.#aim()
  }

  #aim() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    const free = Math.max(120, h - this.#insets.top - this.#insets.bottom)
    const side = this.o.me === 'w' ? 0 : Math.PI
    const cam = this.#camera
    const dir = new THREE.Vector3(
      Math.sin(side + this.#yaw) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(side + this.#yaw) * Math.cos(PITCH))
    // Подбираем расстояние, при котором рама доски и головы статуй видны целиком.
    const tan = Math.tan((FOV * Math.PI) / 360)
    const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize()
    const up = new THREE.Vector3().crossVectors(dir, right)
    let lo = 8
    let hi = 60
    let mid = 0
    for (let i = 0; i < 18; i++) {
      const d = (lo + hi) / 2
      let maxX = 0
      let top = -9
      let bottom = 9
      for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) for (const y of [0, 1.1]) {
        const p = new THREE.Vector3(y ? x * 0.9 : x, y, y ? z * 0.9 : z)
        const depth = d - p.dot(dir)
        maxX = Math.max(maxX, Math.abs(p.dot(right)) / depth)
        top = Math.max(top, p.dot(up) / depth)
        bottom = Math.min(bottom, p.dot(up) / depth)
      }
      // Боковой поворот не должен отодвигать камеру, поэтому ширину считаем с допуском.
      const fits = maxX / (1 + Math.abs(this.#yaw) * 0.6) <= (tan * w) / h * 0.985 && top - bottom <= (2 * tan * free) / h * 0.98
      if (fits) hi = d
      else lo = d
      mid = (top + bottom) / 2
    }
    cam.position.copy(dir).multiplyScalar(hi)
    cam.lookAt(0, 0, 0)
    const shift = (this.#insets.bottom - this.#insets.top) / 2 - (mid / (2 * tan)) * h
    cam.setViewOffset(w, h, 0, shift, w, h)
    cam.updateProjectionMatrix()
    const fog = this.#scene.fog as THREE.Fog
    fog.near = hi + 3
    fog.far = hi + 21
  }

  #frame = (now: number) => {
    this.#raf = requestAnimationFrame(this.#frame)
    const busy = this.#tweens.size > 0 || this.#yaw !== 0 || this.#shake > 0 || this.#debris.alive
    const gap = now - this.#last
    // В покое хватает 30 кадров: телефон меньше греется.
    if (!busy && gap < 30) return
    this.#last = now
    const dt = Math.min(gap / 1000, 0.1)
    this.#time += dt
    this.frameMs += (gap - this.frameMs) * 0.05
    if (busy) this.#adapt(gap)

    for (const t of this.#tweens) {
      t.t += dt
      const k = Math.min(1, t.t / t.time)
      t.step(k)
      if (k === 1) {
        this.#tweens.delete(t)
        t.end?.()
      }
    }
    if (this.#tweens.size || this.#debris.alive) this.#renderer.shadowMap.needsUpdate = true
    this.#debris.update(dt)
    for (const s of this.#statues.values()) s.update(this.#time)
    for (const s of this.#dying) s.update(this.#time)
    this.#markMat.capture.opacity = 0.75 + 0.25 * Math.sin(this.#time * 5)
    this.#temple.update(this.#time, dt)
    this.#dust.update(dt)
    this.#sparks.update(dt)
    if (!this.#dragging && this.#yaw) {
      this.#yaw *= Math.exp(-dt * 5)
      if (Math.abs(this.#yaw) < 0.002) this.#yaw = 0
      this.#aim()
    }
    this.#shake = Math.max(0, this.#shake - dt * 3)
    const s = this.#shake * this.#shake * 0.05
    this.#scene.position.set(Math.sin(now * 0.09) * s, Math.sin(now * 0.13) * s, 0)
    this.#composer.render(dt)
  }

  /** Если кадры не успевают, снижаем чёткость, а не плавность. */
  #adapt(gap: number) {
    // 33 мс это режим энергосбережения iPhone, там чёткость ни при чём.
    if (gap > 40 && gap < 200) this.#slow++
    else this.#fast++
    if (this.#slow + this.#fast < 60) return
    if (this.#slow > 40 && this.#ratio > 1) {
      this.#ratio = Math.max(1, this.#ratio - 0.35)
      this.#renderer.setPixelRatio(this.#ratio)
      this.#composer.setPixelRatio(this.#ratio)
      this.#layout()
    }
    this.#slow = this.#fast = 0
  }

  // ---------- партия ----------

  #sync() {
    this.#tweens.clear()
    for (const s of [...this.#statues.values(), ...this.#dying]) {
      this.#scene.remove(s.root)
      s.dispose()
    }
    this.#statues.clear()
    this.#dying.clear()
    this.#debris.clear()
    this.#wave.visible = false
    for (const p of this.o.game.pieces()) {
      const s = this.#factory.make(p.type, p.color)
      this.#stand(s, p.square)
      this.#scene.add(s.root)
      this.#statues.set(p.square, s)
    }
    this.#renderer.shadowMap.needsUpdate = true
  }
  #stand(s: Statue, sq: Square) {
    const [x, z] = squareToXZ(sq)
    s.root.position.set(x, 0, z)
  }

  render() {
    const {game} = this.o
    const moves = game.moves
    if (moves.length !== this.#shown.length) {
      // Один новый ход показываем движением, пропущенные ставим сразу.
      const next = moves.length === this.#shown.length + 1 ? game.lastMove : undefined
      if (this.#tweens.size) this.#settle()
      if (next) this.#animate(next)
      else this.#sync()
      this.#shown = [...moves]
      this.#selected = null
    }
    if (!this.o.canMove()) this.#select(null)
    this.#paint()
  }

  /** Новый ход пришёл во время движения: старое мгновенно доводим до конца. */
  #settle() {
    for (const t of [...this.#tweens]) {
      this.#tweens.delete(t)
      t.step(1)
      t.end?.()
    }
  }

  #tween(time: number, step: (k: number) => void, end?: () => void) {
    this.#tweens.add({t: 0, time: this.#calm ? 0.12 : time, step, end})
  }

  /** Играет сцену хода: позы идут по времени, события срабатывают по одному разу. */
  #perform(s: Statue, act: Act, on: (cue: Cue, x: number, z: number) => void, end: () => void, victim?: Statue) {
    let done = 0
    let last = -1
    let trail = 0
    const color = this.#sparkColor[s.color]
    const home = victim?.root.position.clone()
    this.#tween(act.time, k => {
      const t = k * act.time
      const p = act.pose(t)
      s.pose(p)
      if (victim && home && act.victim && this.#dying.has(victim)) {
        const v = act.victim(t)
        victim.pose({
          x: home.x + Math.sin(t * 71) * v.shiver, y: v.y, z: home.z + Math.sin(t * 83) * v.shiver,
          yaw: victim.yaw, pitch: 0, roll: 0, twist: 0, arm: 0, lean: v.lean, glow: v.glow
        })
      }
      // Искры и пыль сыплются равномерно, сколько бы кадров ни было
      trail += Math.min(0.05, last < 0 ? 0 : t - last)
      last = t
      const from = act.sparks?.(t)
      for (; trail > 0.012; trail -= 0.012) {
        if (from) this.#spark(from[0], from[1], from[2], from[3], 0.5, color)
        else if (act.grinds && Math.random() < 0.5) this.#puff(p.x, p.z, 1)
      }
      for (; done < act.cues.length && t >= act.cues[done]!.at; done++) on(act.cues[done]!.cue, p.x, p.z)
    }, () => {
      s.relax()
      end()
    })
  }

  #move(from: Square, to: Square, bow = 0, end?: () => void, victimAt?: Square) {
    const s = this.#statues.get(from)
    if (!s) return
    const victim = victimAt && this.#statues.get(victimAt)
    if (victim) {
      this.#statues.delete(victimAt)
      this.#dying.add(victim)
    }
    this.#statues.delete(from)
    this.#statues.set(to, s)
    const way = {type: s.type, from: squareToXZ(from), to: squareToXZ(to), y0: s.root.position.y, face: s.face, rest: s.yaw, bow}
    const act = victim ? attack({...way, at: squareToXZ(victimAt)}) : walk(way)
    const [x1, z1] = way.to
    const finish = () => {
      s.root.position.set(x1, 0, z1)
      end?.()
      this.#paint()
    }
    if (this.#calm) {
      // Просили меньше движения: только короткий сдвиг, без боя
      this.#tween(0.12, k => s.root.position.set(way.from[0] + (x1 - way.from[0]) * k, 0, way.from[1] + (z1 - way.from[1]) * k), () => {
        if (victim) this.#remove(victim)
        s.glow = 1
        finish()
      })
      return
    }
    const heavy = s.type === 'r' || s.type === 'k' || s.type === 'n'
    this.#perform(s, act, (cue, x, z) => {
      if (cue === 'hit') {
        if (victim) this.#smash(victim, act.force ?? {x: 0, z: 0, up: 2}, s.color)
        return
      }
      this.#puff(x, z, cue === 'slam' ? 26 : 8)
      this.#shake = Math.max(this.#shake, cue === 'slam' ? (heavy ? 1 : 0.7) : 0.3)
    }, finish, victim)
  }

  /** Удар достиг цели: статуя раскалывается, руны вспыхивают и гаснут. */
  #smash(victim: Statue, force: {x: number; z: number; up: number}, by: Color) {
    const {x, y, z} = victim.root.position
    this.#debris.burst(this.#factory.chunks(victim.type), victim.stone, victim.root, force)
    this.#remove(victim)
    this.#spark(x, y + 0.6, z, 70, 3.2, this.#sparkColor[by])
    this.#spark(x, y + 0.3, z, 45, 2.4, this.#sparkColor[victim.color])
    this.#puff(x, z, 80)
    this.#shake = 1.7
    const wave = this.#wave
    wave.position.set(x, 0.03, z)
    wave.material.color.copy(this.#sparkColor[by])
    wave.visible = true
    this.#tween(0.45, k => {
      wave.scale.setScalar(0.5 + 1.7 * (1 - (1 - k) ** 2))
      wave.material.opacity = 0.45 * (1 - k) ** 2
    }, () => { wave.visible = false })
  }
  #remove(s: Statue) {
    this.#dying.delete(s)
    this.#scene.remove(s.root)
    s.dispose()
  }

  #animate(m: Move) {
    const victimAt = m.isEnPassant() ? ((m.to[0]! + m.from[1]!) as Square) : m.captured ? m.to : undefined
    // При рокировке ладья обходит короля по краю доски, чтобы статуи не прошли друг сквозь друга
    const castle = m.isKingsideCastle() ? 'hf' : m.isQueensideCastle() ? 'ad' : ''
    const out = m.color === 'w' ? 1 : -1
    if (castle) this.#move(`${castle[0]}${m.from[1]}` as Square, `${castle[1]}${m.from[1]}` as Square, 0.9 * out)
    this.#move(m.from, m.to, castle ? -0.15 * out : 0, () => {
      if (!m.promotion) return
      const old = this.#statues.get(m.to)
      if (old) this.#remove(old)
      const s = this.#factory.make(m.promotion, m.color)
      this.#stand(s, m.to)
      this.#scene.add(s.root)
      this.#statues.set(m.to, s)
      this.#spark(s.root.position.x, 0.3, s.root.position.z, 60, 2.4, this.#sparkColor[m.color])
      this.#tween(0.7, k => {
        s.root.scale.setScalar(SIZE * (0.2 + 0.8 * ease(k)))
        s.glow = 1 + 3 * (1 - k)
      }, () => this.#paint())
    }, victimAt)
  }

  #select(sq: Square | null) {
    if (sq === this.#selected) return
    const old = this.#selected && this.#statues.get(this.#selected)
    if (old) this.#lift(old, 0, 1)
    this.#selected = sq
    const s = sq && this.#statues.get(sq)
    if (s) {
      this.#lift(s, 0.16, 2.2)
      this.#puff(s.root.position.x, s.root.position.z, 14)
    }
  }
  #lift(s: Statue, y: number, glow: number) {
    const y0 = s.root.position.y
    const g0 = s.glow
    this.#tween(0.2, k => {
      s.root.position.y = y0 + (y - y0) * ease(k)
      s.glow = g0 + (glow - g0) * k
    })
  }

  #paint() {
    const {game} = this.o
    this.#marks.clear()
    const add = (sq: Square, kind: Mark) => {
      const m = new THREE.Mesh(this.#markGeo, this.#markMat[kind])
      const [x, z] = squareToXZ(sq)
      m.position.set(x, 0.012 + this.#marks.children.length * 0.0004, z)
      m.renderOrder = 1
      this.#marks.add(m)
    }
    const last = game.moves.at(-1)
    if (last) for (const sq of [last.slice(0, 2), last.slice(2, 4)]) add(sq as Square, 'last')
    if (this.#selected) {
      add(this.#selected, 'select')
      for (const to of new Set(game.targets(this.#selected).map(m => m.to))) add(to, game.piece(to) ? 'capture' : 'move')
    }
    // Шах загорается, когда ход доигран, а не до удара
    const check = game.check && !this.#moving
    for (const [sq, s] of this.#statues) {
      s.danger = check && s.type === 'k' && s.color === game.turn ? 1 : 0
      if (s.danger) add(sq, 'check')
    }
  }

  // ---------- касания ----------

  #dragging = false

  #input() {
    const c = this.#renderer.domElement
    const {signal} = this.#abort
    let start: {id: number; x: number; y: number; yaw: number} | null = null
    c.addEventListener('pointerdown', e => {
      if (!e.isPrimary) return
      start = {id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.#yaw}
      c.setPointerCapture(e.pointerId)
    }, {signal})
    c.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id) return
      const dx = e.clientX - start.x
      if (!this.#dragging && Math.abs(dx) < 14) return
      this.#dragging = true
      this.#yaw = THREE.MathUtils.clamp(start.yaw - (dx / this.el.clientWidth) * 1.6, -0.7, 0.7)
      this.#aim()
    }, {signal})
    c.addEventListener('pointerup', e => {
      if (!start || e.pointerId !== start.id) return
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y)
      if (!this.#dragging && moved < 14) this.tapAt(e.clientX, e.clientY)
      start = null
      this.#dragging = false
    }, {signal})
    c.addEventListener('pointercancel', () => {
      start = null
      this.#dragging = false
    }, {signal})
    c.addEventListener('webglcontextlost', e => e.preventDefault(), {signal})
    c.addEventListener('webglcontextrestored', () => { this.#renderer.shadowMap.needsUpdate = true }, {signal})
  }

  tapAt(clientX: number, clientY: number) {
    if (!this.o.canMove() || this.#moving) return
    const box = this.#renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    this.#camera.updateMatrixWorld()
    ray.setFromCamera(new THREE.Vector2(
      ((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.#camera)
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    const floor = p && xzToSquare(p.x, p.z)
    // Вместо точной формы статуи берём два простых столбика: быстрее и легче попасть пальцем.
    let statue: Square | null = null
    let near = Infinity
    const hit = new THREE.Vector3()
    for (const [sq, s] of this.#statues) {
      const {x, z} = s.root.position
      const h = this.#factory.shape(s.type).height * SIZE
      // Широкий низ и узкий верх: корона короля не должна перехватывать пешку за ним.
      for (const [r, y0, y1] of [[0.36, 0, 0.28], [0.17, 0.28, h]] as const) {
        const b = new THREE.Box3(new THREE.Vector3(x - r, y0, z - r), new THREE.Vector3(x + r, y1, z + r))
        if (!ray.ray.intersectBox(b, hit)) continue
        const d = hit.distanceTo(ray.ray.origin)
        if (d < near) {
          near = d
          statue = sq
        }
      }
    }
    const {game, me} = this.o
    const mine = (s: Square) => game.piece(s)?.color === me
    const options = this.#selected ? game.targets(this.#selected) : []
    const sq = resolveTap(floor, statue, new Set(options.map(m => m.to)), mine)
    const move = options.filter(m => m.to === sq)
    if (this.#selected && move.length) {
      const uci = this.#selected + sq
      if (move.some(m => m.promotion)) {
        this.#select(null)
        this.#paint()
        askPromotion(this.el, me, t => { if (this.o.canMove()) this.o.onMove(uci + t) })
      } else this.o.onMove(uci)
      return
    }
    this.#select(sq && mine(sq) && sq !== this.#selected ? sq : null)
    this.#paint()
  }

  get #moving() {
    for (const t of this.#tweens) if (t.time > 0.2) return true
    return false
  }

  /** Экранные координаты клетки (для проверок). */
  where(sq: Square, y = 0) {
    const [x, z] = squareToXZ(sq)
    this.#camera.updateMatrixWorld()
    const v = new THREE.Vector3(x, y, z).project(this.#camera)
    const b = this.#renderer.domElement.getBoundingClientRect()
    return [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height] as const
  }
  get stats() {
    this.#renderer.info.autoReset = false
    this.#renderer.info.reset()
    this.#composer.render(0)
    const {calls, triangles} = this.#renderer.info.render
    this.#renderer.info.autoReset = true
    return {calls, triangles, ratio: this.#ratio, frameMs: this.frameMs, squares: [...this.#statues].map(([q, s]) => q + s.color + s.type).sort()}
  }

  // ---------- мелочи ----------

  #markTexture(kind: 'ring' | 'dot' | 'slab') {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.strokeStyle = g.fillStyle = '#fff'
    g.shadowColor = '#fff'
    g.shadowBlur = 12
    if (kind === 'dot') {
      g.beginPath()
      g.arc(64, 64, 17, 0, 7)
      g.fill()
    } else if (kind === 'ring') {
      g.lineWidth = 9
      g.beginPath()
      g.arc(64, 64, 48, 0, 7)
      g.stroke()
    } else {
      const f = g.createRadialGradient(64, 64, 10, 64, 64, 88)
      f.addColorStop(0, '#ffffff30')
      f.addColorStop(1, '#ffffffb0')
      g.shadowBlur = 0
      g.fillStyle = f
      g.fillRect(3, 3, 122, 122)
      g.lineWidth = 5
      g.strokeRect(6, 6, 116, 116)
    }
    return new THREE.CanvasTexture(c)
  }

  #puff(x: number, z: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28
      const v = 0.4 + Math.random() * 1.1
      this.#dust.emit(x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3, Math.cos(a) * v, 0.3 + Math.random() * 0.8, Math.sin(a) * v, 0.6 + Math.random() * 0.7)
    }
  }
  #spark(x: number, y: number, z: number, count: number, speed: number, color: THREE.Color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28
      const up = Math.random() * 1.6 - 0.4
      const v = speed * (0.4 + Math.random() * 0.9)
      const r = 0.12
      this.#sparks.emit(x + Math.cos(a) * r, y + up * r, z + Math.sin(a) * r, Math.cos(a) * v, up * v, Math.sin(a) * v, 0.3 + Math.random() * 0.6, color)
    }
  }

  /** Первый удар не должен запинаться: шейдеры и куски готовим заранее, по одному виду за раз. */
  #warmed: Statue | null = null
  #warm() {
    const s = (this.#warmed = this.#factory.make('p', 'w'))
    s.pose({x: 0, y: -60, z: 0, yaw: 0, pitch: 0, roll: 0, lean: 0, twist: 0, arm: 0, glow: 0})
    s.root.traverse(o => { o.frustumCulled = false })
    this.#scene.add(s.root)
    // По одной точке далеко за краем зала
    for (const p of [this.#dust, this.#sparks]) p.emit(99, 0, 0, 0, 0, 0, 0.5)
    const types = ['p', 'n', 'b', 'r', 'q'] as const
    let i = 0
    const next = () => {
      if (this.#abort.signal.aborted) return
      if (!i) {
        // Первый кадр рисует тени ещё без света, поэтому шейдер тени собираем ещё раз
        s.root.traverse(o => { if (o.customDepthMaterial) o.customDepthMaterial.needsUpdate = true })
        this.#renderer.shadowMap.needsUpdate = true
      } else s.root.visible = false // не удаляем: пока материал жив, шейдер не собирается заново на каждом ходу
      this.#factory.chunks(types[i++]!)
      if (i < types.length) setTimeout(next, 120)
    }
    setTimeout(next, 600)
  }

  dispose() {
    cancelAnimationFrame(this.#raf)
    this.#abort.abort()
    this.#resize.disconnect()
    this.#tweens.clear()
    this.#warmed?.dispose()
    for (const s of [...this.#statues.values(), ...this.#dying]) s.dispose()
    this.#factory.dispose()
    this.#scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      for (const x of m.material ? [m.material].flat() : []) {
        ;(x as THREE.MeshBasicMaterial).map?.dispose()
        x.dispose()
      }
    })
    for (const m of Object.values(this.#markMat)) {
      m.map?.dispose()
      m.dispose()
    }
    this.#wave.material.dispose()
    this.#bloom.dispose()
    this.#composer.dispose()
    this.#renderer.dispose()
    this.#renderer.forceContextLoss()
  }
}
