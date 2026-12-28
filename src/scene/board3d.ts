import type {Color, Move, Square} from 'chess.js'
import * as THREE from 'three'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import type {BoardOptions, BoardView} from '../board'
import {askPromotion} from '../promo'
import {type Act, attack, type Cue, FALL, fall, fallWay, heading, turnTo, walk} from './acts'
import {loadFigures} from './figure'
import {Grade} from './grade'
import {reflections} from './shine'
import {painted} from '../loading'
import {sound, type Voices} from '../sound'
import {Dust, Grit, Sparks} from './particles'
import {chipName, goal, graphics, Ladder, markSlow, Pace, plan, probing, RUNGS, settle} from './level'
import {Meter} from './meter'
import {nearestStatue, resolveTap, squareToXZ, xzToSquare} from './pick'
import {Debris} from './shatter'
import {runeTexture} from './stone'
import {LOOK, Statue, StatueFactory} from './statues'
import {Swing} from './swing'
import {Temple} from './temple'
import {Footing, Scars, Wisps} from './traces'

type Tween = {t: number; time: number; step: (k: number) => void; end?: () => void}
/** Подготовка за экраном загрузки: warm делает шаг и отвечает, сколько готово */
type Opening = {warm: () => number; done: (again: boolean) => void}
type Mark = 'select' | 'move' | 'capture' | 'last' | 'check'

const ease = (k: number) => k * k * (3 - 2 * k)
const FOV = 30
/** Как высоко фигура поднимает руку с оружием, закрываясь от удара */
const GUARD = {k: 1.5, q: 1.2, b: 0.45, n: 0.5, r: 0, p: 1.3} as const
const FLINT = new THREE.Color(1, 0.86, 0.7)
/** Камера над горизонтом: около 59°, а на телефоне 65°, чтобы задний ряд не закрывал пешек. Место по высоте там есть */
const PITCH = {wide: 1.03, tall: 1.134}

export class Board3D implements BoardView {
  readonly el = document.createElement('div')
  #renderer: THREE.WebGLRenderer
  /** Свечение и цвет кадра. У лёгкой графики их нет: она рисует сразу на экран, так сглаживание почти бесплатно */
  #post: {composer: EffectComposer; bloom: UnrealBloomPass} | null = null
  #shine: THREE.WebGLRenderTarget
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
  #dust = new Dust()
  #sparks = new Sparks()
  #grit = new Grit()
  #swing = new Swing()
  #sparkColor = {w: new THREE.Color(LOOK.w.rune).multiplyScalar(2.2), b: new THREE.Color(LOOK.b.rune).multiplyScalar(2.2)}
  #debris = new Debris()
  #footing = new Footing()
  #scars = new Scars()
  #wisps = new Wisps(runeTexture(7, 12, '#000'))
  /** Свет от колдовства и ударов. Один на доску и есть всегда: новый источник заставил бы собирать шейдеры заново */
  #lamp = new THREE.PointLight(0xffffff, 0, 5, 1.7)
  /** Насколько ярко лампа должна гореть в этом кадре */
  #want = 0
  /** Кольцо от удара, одно на всю доску */
  #wave: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  /** Сгусток света: колдовство слона и вспышка в миг удара */
  #flash: THREE.Sprite
  /** Кто идёт на клетку по обломкам */
  #plough: Statue | null = null
  /** Наезд камеры на бой: где камера сейчас и куда плавно идёт */
  #zoom = {x: 0, z: 0, k: 0}
  #focus: {x: number; z: number; k: number} = {x: 0, z: 0, k: 0}
  #fit = {dir: new THREE.Vector3(), dist: 20, mid: 0}
  /** Пролёт камеры к доске в начале: от 1 до 0 */
  #intro = 0
  /** Доска ещё за экраном загрузки: рисуем, но время в ней стоит */
  #opening: Opening | null = null
  /** Поверженный король и его клинок */
  #fallen: Statue | null = null
  #blade: THREE.Mesh | null = null
  /** Сколько ещё длится замедление после удара, секунды */
  #slowmo = 0
  /** Старое движение доводится до конца мгновенно: его звуки уже не к месту */
  #hush = false
  /** До какого хода шах и конец партии уже прозвучали */
  #heard = 0
  #selected: Square | null = null
  #shown: readonly string[] = []
  #raf = 0
  #last = 0
  #time = 0
  #yaw = 0
  #shake = 0
  /** Ступени лёгкой графики */
  #ladder: Ladder | null = null
  /** Сколько секунд на доске тихо */
  #still = 0
  #ratio: number
  #pace = new Pace()
  /** Высокая графика не успевает: ждём конца хода и просим лёгкую */
  #tired = false
  #tick = 0
  #insets = {top: 0, bottom: 0}
  #abort = new AbortController()
  #resize: ResizeObserver
  #meter: Meter | null = null
  #calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** Среднее время кадра в мс, для проверки скорости. */
  frameMs = 0

  static async open(o: BoardOptions) {
    const say = o.progress
    say?.(0.15, 'Достаю фигуры')
    const figures = await loadFigures((done, all) => say?.(0.15 + 0.45 * (done / all), `Достаю фигуры: ${done} из ${all}`))
    if (say) {
      say(0.65, 'Расставляю фигуры')
      await painted()
    }
    return new Board3D(o, figures)
  }

  private constructor(private o: BoardOptions, figures: Awaited<ReturnType<typeof loadFigures>>) {
    this.el.className = 'board3d'
    // Без экрана загрузки (инструменты) мерить некогда: там графика высокая, если не выбрана другая
    const lite = plan() === 'lite' || (plan() === 'probe' && !!o.progress)
    if (lite) this.#ladder = new Ladder()
    const r = (this.#renderer = new THREE.WebGLRenderer({antialias: lite, powerPreference: 'high-performance'}))
    this.#ratio = Math.min(devicePixelRatio, this.#ladder ? RUNGS[this.#ladder.rung]!.sharp : 2)
    this.#shine = reflections(r)
    this.#factory = new StatueFactory(figures, this.#shine.texture, lite)
    r.setPixelRatio(this.#ratio)
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.15
    r.domElement.setAttribute('role', 'img')
    r.domElement.setAttribute('aria-label', 'Шахматная доска')
    this.el.append(r.domElement)

    this.#scene.background = new THREE.Color(0x060a16)
    this.#scene.fog = new THREE.Fog(0x060a16, 19, 38)
    this.#temple = new Temple(o.me, this.#shine.texture, r, this.#factory, lite)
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
    this.#flash = new THREE.Sprite(new THREE.SpriteMaterial({map: this.#markTexture('glow'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}))
    this.#flash.renderOrder = 5
    this.#flash.frustumCulled = false
    this.#scene.add(this.#wave, this.#dust.object, this.#sparks.object, this.#grit.object, this.#swing.object, this.#flash, this.#debris.root,
      this.#footing.object, this.#scars.root, this.#wisps.object)
    if (!lite) this.#scene.add(this.#lamp) // каждый источник считается в каждой точке кадра
    this.#lamp.position.set(0, 1, 0)

    if (!lite) {
      const composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4}))
      const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.45, 0.9)
      for (const pass of [new RenderPass(this.#scene, this.#camera), bloom, new Grade()]) composer.addPass(pass)
      this.#post = {composer, bloom}
      this.#sharpen(this.#ratio)
    }

    this.#intro = o.intro && !this.#calm ? 1 : 0
    this.#sync()
    this.#shown = [...o.game.moves]
    this.#heard = this.#news()
    this.render()
    this.#input()
    this.#resize = new ResizeObserver(() => this.#layout())
    this.#resize.observe(this.el)
    const warm = this.#warm()
    if (o.progress) this.#opening = {warm, done: () => {}} // туман и лучи пока видны: их шейдеры тоже надо приготовить
    else if (this.#ladder) this.#tune(this.#ladder.rung)
    if (!o.progress) setTimeout(function next() { if (warm() < 1) setTimeout(next, 120) }, 600)
    if (o.meter) this.#meter = this.#makeMeter()
    this.#raf = requestAnimationFrame(this.#frame)
  }

  /** true: телефон проверен, доску надо открыть заново с другой графикой */
  ready() {
    return new Promise<boolean>(done => {
      if (this.#opening) this.#opening.done = done
      else done(false)
    })
  }

  /** Счётчик кадров и проверка, какая часть картинки дороже всего (адрес с ?fps) */
  #makeMeter() {
    const hide = (names: string[]) => () => {
      const off: THREE.Object3D[] = []
      this.#scene.traverse(o => { if (o.visible && names.includes(o.name)) off.push(o) })
      for (const o of off) o.visible = false
      return () => { for (const o of off) o.visible = true }
    }
    const meter = new Meter(() => `${chipName(this.#renderer.getContext())}, ${this.#ladder ? `лёгкая, ступень ${this.#ladder.rung + 1} из ${RUNGS.length}` : 'высокая'}`, [
      ['как сейчас', () => () => {}],
      ['без новых теней', () => { meter.shadows = false; return () => { meter.shadows = true } }],
      ['без фигур', hide(['фигуры'])],
      ['без стражей', hide(['стражи'])],
      ['без бездны', hide(['бездна', 'печать'])],
      ['без зала', () => { this.#temple.hall.visible = false; return () => { this.#temple.hall.visible = true } }],
      ['без доски', hide(['доска', 'скала'])],
      ['чёткость 0.8', () => { this.#sharpen(0.8); return () => this.#sharpen(this.#ratio) }]
    ])
    this.el.append(meter.el)
    return meter
  }

  // ---------- вид ----------

  /** Сколько места сверху и снизу занимает интерфейс, в пикселях. */
  setInsets(top: number, bottom: number) {
    if (top === this.#insets.top && bottom === this.#insets.bottom) return
    this.#insets = {top, bottom}
    this.#layout()
  }

  #sharpen(k: number) {
    this.#renderer.setPixelRatio(k)
    this.#post?.composer.setPixelRatio(k)
    this.#post?.bloom.setSize((this.el.clientWidth * k) / 2, (this.el.clientHeight * k) / 2)
  }
  #draw(dt: number) {
    if (this.#post) this.#post.composer.render(dt)
    else this.#renderer.render(this.#scene, this.#camera)
  }

  #layout() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    if (!w || !h) return
    this.#renderer.setSize(w, h)
    this.#post?.composer.setSize(w, h)
    this.#post?.bloom.setSize((w * this.#ratio) / 2, (h * this.#ratio) / 2)
    this.#camera.aspect = w / h
    this.#aim()
  }

  get #pitch() {
    return this.el.clientHeight > this.el.clientWidth ? PITCH.tall : PITCH.wide
  }

  #aim() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    const pitch = this.#pitch
    const free = Math.max(120, h - this.#insets.top - this.#insets.bottom)
    const side = this.o.me === 'w' ? 0 : Math.PI
    const dir = new THREE.Vector3(
      Math.sin(side + this.#yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(side + this.#yaw) * Math.cos(pitch))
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
      for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) for (const y of [0, 1.35]) {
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
    this.#fit = {dir, dist: hi, mid: (mid / (2 * tan)) * h}
    const fog = this.#scene.fog as THREE.Fog
    fog.near = hi + 3
    fog.far = hi + 21
    this.#dust.scale = (h * this.#ratio) / (2 * tan)
    this.#place()
  }

  /** Ставит камеру: общий вид, а во время боя ближе к нему. Направление взгляда не меняется. */
  #place() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    let {dir, dist} = this.#fit
    const {mid} = this.#fit
    if (this.#intro) {
      // Начинаем низко и сбоку, между колоннами, и поднимаемся по дуге к своему месту
      const e = ease(this.#intro)
      const turn = (this.o.me === 'w' ? 0 : Math.PI) + this.#yaw + 1.05 * e
      const high = this.#pitch - 0.62 * e
      dir = new THREE.Vector3(Math.sin(turn) * Math.cos(high), Math.sin(high), Math.cos(turn) * Math.cos(high))
      dist *= 1 - 0.34 * e
    }
    const {x, z, k} = this.#zoom
    const cam = this.#camera
    const look = new THREE.Vector3(x, 0.35, z).multiplyScalar(k * 0.8)
    cam.position.copy(dir).multiplyScalar(dist * (1 - 0.48 * k)).add(look)
    cam.lookAt(look)
    const shift = (this.#insets.bottom - this.#insets.top) / 2 - mid * (1 - k)
    cam.setViewOffset(w, h, 0, shift, w, h)
    cam.updateProjectionMatrix()
  }

  #frame = (now: number) => {
    this.#raf = requestAnimationFrame(this.#frame)
    const busy = this.#tweens.size > 0 || this.#intro > 0 || this.#yaw !== 0 || this.#zoom.k > 0 || this.#shake > 0 || this.#debris.alive || this.#dust.object.visible || this.#grit.object.visible || this.#wisps.object.visible
    const gap = Math.max(0, now - this.#last)
    // В покое хватает 30 кадров: телефон меньше греется.
    if (!busy && !this.#meter?.testing && gap < 30) return
    this.#last = now
    if (this.#opening) return this.#prepare(this.#opening)
    let dt = Math.min(gap / 1000, 0.3) // меньше нельзя: на медленном телефоне бой растянулся бы
    if (this.#intro) {
      this.#intro = Math.max(0, this.#intro - dt / 2.8)
      this.#place()
    }
    const [cam, goal] = [this.#zoom, this.#focus]
    if (cam.k || goal.k) {
      const step = 1 - Math.exp(-dt * (goal.k ? 4.5 : 3.5))
      if (cam.k < 0.01 && goal.k) Object.assign(cam, {x: goal.x, z: goal.z})
      for (const c of ['x', 'z', 'k'] as const) cam[c] += (goal[c] - cam[c]) * step
      if (!goal.k && cam.k < 0.003) cam.k = 0
      this.#place()
    }
    if (this.#slowmo > 0) {
      // Миг удара почти замирает, потом время разгоняется
      const k = this.#slowmo
      this.#slowmo -= dt
      dt *= k > 0.22 ? 0.05 : k > 0.1 ? 0.25 : 0.55
    }
    this.#time += dt
    this.frameMs += (gap - this.frameMs) * 0.05
    if (this.#meter?.testing) this.#renderer.shadowMap.needsUpdate = this.#meter.shadows
    else if (busy) this.#adapt(gap)
    if (this.#tired && !busy && !this.#meter?.testing && !this.el.querySelector('.promo')) { // выбор превращения не прерываем
      this.#tired = false
      if (!this.#ladder) {
        markSlow()
        this.o.onSlow?.()
        return
      }
      this.#ladder.drop()
      this.#tune(this.#ladder.rung)
    }
    this.#meter?.frame(gap, busy, this.#ratio)
    this.#still = busy ? 0 : this.#still + dt
    // Пока соперник думает и на доске тихо, примеряем следующую ступень графики
    if (this.#ladder?.ready && this.#still > 0.8 && !this.#meter?.testing && !this.o.canMove() && !this.o.game.over)
      this.#ladder.climb(r => this.#tune(r), goal => this.#measure(goal, 200))

    const moved = this.#tweens.size > 0
    for (const t of this.#tweens) {
      t.t += dt
      const k = Math.min(1, t.t / t.time)
      t.step(k)
      if (k === 1) {
        this.#tweens.delete(t)
        t.end?.()
      }
    }
    // Слабому телефону хватает теней через кадр, но последний кадр движения пропускать нельзя
    if ((moved || this.#tweens.size || this.#debris.alive) && (!this.#ladder || RUNGS[this.#ladder.rung]!.shade || this.#tick++ % 2 || !this.#tweens.size)) this.#renderer.shadowMap.needsUpdate = true
    // Обломкам нужны короткие шаги, иначе пролетят сквозь доску
    for (let left = dt; left > 0; left -= 0.05) this.#debris.update(Math.min(left, 0.05), this.#plough?.root.position)
    for (const s of this.#statues.values()) if (s.update(this.#time)) this.#renderer.shadowMap.needsUpdate = true
    for (const s of this.#dying) s.update(this.#time)
    this.#markMat.capture.opacity = 0.75 + 0.25 * Math.sin(this.#time * 5)
    this.#temple.update(this.#time, dt)
    this.#dust.update(dt)
    this.#sparks.update(dt)
    this.#grit.update(dt)
    this.#scars.update(dt)
    this.#wisps.update(dt)
    const held = this.#selected && this.#statues.get(this.#selected)
    if (held) this.#shed(held.root.position.x, 0.5, held.root.position.z, 0.4, this.#sparkColor[held.color])
    // Разгорается сразу, гаснет плавно
    this.#lamp.intensity = Math.max(this.#want, this.#lamp.intensity * Math.exp(-dt * 7))
    if (this.#lamp.intensity < 0.01) this.#lamp.intensity = 0
    this.#want = 0
    this.#footing.update(this.#statues.values(), this.#dying)
    if (!this.#dragging && this.#yaw) {
      this.#yaw *= Math.exp(-dt * 5)
      if (Math.abs(this.#yaw) < 0.002) this.#yaw = 0
      this.#aim()
    }
    this.#shake = Math.max(0, this.#shake - dt * 3)
    const s = this.#shake * this.#shake * 0.05
    // Трясём камеру, а не доску: рисунок камня привязан к месту и отставал бы от плит
    const [sx, sy] = [Math.sin(now * 0.09) * s, Math.sin(now * 0.13) * s]
    const eye = this.#camera.position
    eye.x -= sx
    eye.y -= sy
    this.#draw(dt)
    eye.x += sx
    eye.y += sy
  }

  /** Первые кадры самые долгие: видеочип готовит шейдеры. Прячем их и раскол фигур за экраном загрузки */
  #prepare({warm, done}: Opening) {
    if (!this.el.clientWidth) return
    this.#temple.update(0, 0)
    this.#footing.update(this.#statues.values(), this.#dying)
    this.#draw(0)
    const part = warm()
    this.o.progress?.(0.75 + 0.25 * part, 'Зажигаю огни')
    if (part < 1) return
    let again = false
    if (probing()) {
      if (this.#ladder) this.#tune(this.#ladder.rung)
      const ms = this.#measure(goal(), 400)
      again = settle(ms)
      if (!again) this.#ladder?.begin(ms)
    }
    if (this.#ladder) this.#tune(this.#ladder.rung)
    this.#opening = null
    done(again)
  }

  /** Если кадры не успевают, упрощаем картинку, а не плавность. Меняем между ходами, а не посреди боя */
  #adapt(gap: number) {
    if (!this.#pace.add(gap)) return
    if (this.#ladder || graphics() === 'auto') this.#tired = true
    else if (this.#ratio > 1) { // высокую выбрали вручную: уступаем только чёткость
      this.#ratio = Math.max(1, this.#ratio - 0.35)
      this.#sharpen(this.#ratio)
      this.#layout()
    }
  }

  /** Ставит ступень лёгкой графики */
  #tune(rung: number) {
    const {sharp, fine = false, air = false} = RUNGS[rung]!
    this.#factory.fine = fine
    this.#temple.air = air
    const ratio = Math.min(devicePixelRatio, sharp)
    if (ratio === this.#ratio) return
    this.#ratio = ratio
    this.#sharpen(ratio)
    this.#layout()
  }

  /**
   * Сколько мс занимает кадр вместе с тенями. Ждём видеочип: счёт кадров в секунду упирается в экран и запаса не покажет.
   * В покое чип спит и первые кадры втрое дольше, поэтому держим нагрузку до limit мс и берём лучшее. Быстрее goal: хватит.
   */
  #measure(goal: number, limit: number) {
    const gl = this.#renderer.getContext()
    const px = new Uint8Array(4)
    const flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    this.#draw(0)
    flush()
    let best = Infinity
    const start = performance.now()
    while (best > goal && performance.now() - start < limit) {
      const from = performance.now()
      for (let i = 0; i < 3; i++) {
        this.#renderer.shadowMap.needsUpdate = true
        this.#draw(0)
      }
      flush()
      best = Math.min(best, (performance.now() - from) / 3)
    }
    this.#last = performance.now() // время замера не должно попасть в движение и счёт кадров
    return best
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
    this.#scars.clear()
    this.#wisps.clear()
    this.#wave.visible = this.#swing.object.visible = this.#flash.visible = false
    this.#plough = null
    this.#slowmo = 0
    this.#focus.k = 0
    this.#fallen = null
    if (this.#blade) {
      this.#scene.remove(this.#blade)
      this.#blade.geometry.dispose()
      this.#blade = null
    }
    for (const p of this.o.game.pieces()) {
      const s = this.#factory.make(p.type, p.color)
      this.#stand(s, p.square)
      this.#scene.add(s.root)
      this.#statues.set(p.square, s)
    }
    const winner = this.o.game.over && this.o.game.ending()?.winner
    this.#temple.mood(winner || 'w', winner ? 1 : 0)
    if (winner) this.#defeat(winner)?.(FALL.time)
    this.#renderer.shadowMap.needsUpdate = true
  }
  #stand(s: Statue, sq: Square) {
    const [x, z] = squareToXZ(sq)
    s.root.position.set(x, 0, z)
  }

  /** О чём звучать: новый ход или конец партии (сдача приходит без хода) */
  #news() {
    const {game} = this.o
    return game.moves.length + (game.over ? 0.5 : 0)
  }

  render() {
    const {game} = this.o
    const moves = game.moves
    if (moves.length !== this.#shown.length) {
      // Один новый ход показываем движением, пропущенные ставим сразу.
      const next = moves.length === this.#shown.length + 1 && !this.#fallen ? game.lastMove : undefined
      if (this.#tweens.size) this.#settle()
      if (next) this.#animate(next)
      else this.#sync()
      this.#shown = [...moves]
      this.#ladder?.moved()
      this.#selected = null
    }
    if (!this.o.canMove()) this.#select(null)
    this.#paint()
  }

  /** Новый ход пришёл во время движения: старое мгновенно доводим до конца. */
  #settle() {
    this.#hush = true
    for (const t of [...this.#tweens]) {
      this.#tweens.delete(t)
      t.step(1)
      t.end?.()
    }
    this.#hush = false
    this.#slowmo = 0 // доигранный удар не должен тормозить следующий ход
  }

  /** Звук из точки доски: x решает, слева он или справа */
  #play(x: number, f: (v: Voices, pan: number) => void) {
    const pan = (x / 4.5) * 0.6 * (this.o.me === 'w' ? 1 : -1)
    if (!this.#hush) sound.play(v => f(v, pan))
  }

  #tween(time: number, step: (k: number) => void, end?: () => void) {
    this.#tweens.add({t: 0, time: this.#calm ? 0.12 : time, step, end})
  }

  /** Играет сцену хода: позы идут по времени, события срабатывают по одному разу. */
  #perform(s: Statue, act: Act, on: (cue: Cue, x: number, z: number) => void, end: () => void, victim?: Statue) {
    let done = 0
    let last = -1
    let trail = 0
    const hit = act.cues.find(c => c.cue === 'hit')?.at
    let swung = false
    let charged = false
    if (act.grinds) this.#play(s.root.position.x, (v, pan) => v.grind(hit ?? act.time, pan))
    else if (!victim && (s.type === 'b' || s.type === 'q')) this.#play(s.root.position.x, (v, pan) => v.fly(act.time, pan))
    const color = this.#sparkColor[s.color]
    const home = victim?.root.position.clone()
    const [mine, his] = [turnTo(s.yaw, s.facing), victim?.facing ?? 0] // успели повернуться к выбранной фигуре
    this.#watch(act.pose(act.time), s)
    const start = s.root.position
    if (home) this.#focus = {x: home.x, z: home.z, k: 1}
    const toEnemy = victim && home ? turnTo(his, heading(start.x - home.x, start.z - home.z)) : 0
    this.#tween(act.time, k => {
      const t = k * act.time
      const p = act.pose(t)
      p.yaw += mine * Math.max(0, 1 - t / 0.25)
      s.pose(p)
      if (victim && home && act.victim && this.#dying.has(victim)) {
        const v = act.victim(t)
        victim.pose({
          x: home.x + Math.sin(t * 71) * v.shiver, y: v.y, z: home.z + Math.sin(t * 83) * v.shiver,
          yaw: his + toEnemy * v.guard, pitch: 0, roll: v.sway, twist: 0, arm: GUARD[victim.type] * v.guard, lean: v.lean, glow: v.glow
        })
      }
      if (act.swing && !swung && t >= act.swing[0]) {
        swung = true
        this.#play(p.x, (v, pan) => v.swing(s.type, pan))
      }
      if (act.swing) this.#swing.draw(s.type, act.pose, Statue.place, t, act.swing[0], act.swing[1], this.#sparkColor[s.color])
      // Искры и пыль сыплются равномерно, сколько бы кадров ни было
      trail += Math.min(0.05, last < 0 ? 0 : t - last)
      last = t
      const from = act.sparks?.(t)
      if (from && act.magic && hit && !charged) {
        charged = true
        this.#play(p.x, (v, pan) => v.charge(hit - t, s.color, pan))
      }
      for (; trail > 0.012; trail -= 0.012) {
        if (from && act.magic) this.#spark(from[0], from[1], from[2], from[3], 0.9, color)
        else if ((from || act.grinds) && Math.random() < 0.22) this.#puff(p.x, p.z, 1, 0.6)
      }
      if (act.magic && !this.#wave.visible) {
        this.#flash.visible = !!from
        if (from) {
          this.#glow(from[0], from[1], from[2], 0.55 + 0.12 * Math.sin(t * 40), 0.8, color)
          this.#shed(from[0], from[1], from[2], 1.7 + 0.25 * Math.sin(t * 40), color)
        }
      }
      if (p.glow > 1.3) this.#shed(p.x, p.y + 0.9, p.z, Math.min(2, (p.glow - 1) * 0.8), color)
      for (; done < act.cues.length && t >= act.cues[done]!.at; done++) on(act.cues[done]!.cue, p.x, p.z)
    }, () => {
      this.#plough = null
      this.#focus.k = 0
      this.#watch(null)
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
        this.#play(x1, (v, pan) => (victim ? v.hit(s.type, victim.type, pan) : v.land(s.type, pan)))
        if (victim) this.#remove(victim)
        s.glow = 1
        finish()
      })
      return
    }
    const heavy = s.type === 'r' || s.type === 'k' || s.type === 'n'
    this.#perform(s, act, (cue, x, z) => {
      if (cue === 'hit') {
        if (victim) this.#play(x1, (v, pan) => v.hit(s.type, victim.type, pan))
        if (victim) this.#smash(victim, act.force ?? {x: 0, z: 0, up: 2}, s.color, !!act.magic)
        this.#plough = s
        return
      }
      this.#play(x, (v, pan) => {
        if (cue === 'slam') v.land(s.type, pan)
        else if (s.type === 'n') v.leap(pan)
        else if (act.magic) v.swing(s.type, pan) // слон выпустил огонь
        else v.step(s.type, pan)
      })
      this.#puff(x, z, cue === 'slam' ? (heavy ? 14 : 9) : 3, cue === 'slam' ? 1 : 0.6)
      this.#shake = Math.max(this.#shake, cue === 'slam' ? (heavy ? 1 : 0.7) : 0.3)
    }, finish, victim)
  }

  /** Удар достиг цели: статуя раскалывается, руны вспыхивают и гаснут. */
  #smash(victim: Statue, force: {x: number; z: number; up: number}, by: Color, magic: boolean) {
    const {x, y, z} = victim.root.position
    const tall = this.#factory.shape(victim.type).height * victim.size
    const color = this.#sparkColor[by]
    const heat = {value: color.clone().multiplyScalar(magic ? 0.5 : 0.22)}
    this.#debris.burst(this.#factory.chunks(victim.type), victim.hot(heat), heat.value, victim.root, force)
    this.#scars.add(x, z, magic ? 1.75 : 1.5, magic ? 1 : 0.65, color)
    this.#wisps.burst(x, z, tall, this.#sparkColor[victim.color], victim.type === 'p' ? 8 : 14)
    this.#remove(victim)
    this.#spark(x, y + tall * 0.55, z, magic ? 60 : 34, 3.6, color)
    // Крошка и пыль летят туда же, куда удар
    const stone = (victim.stone as THREE.MeshStandardMaterial).color
    const rnd = () => Math.random() - 0.5
    for (let i = 0; i < 90; i++) {
      const h = Math.random()
      this.#grit.emit(x + rnd() * 0.5, y + h * tall, z + rnd() * 0.5,
        force.x * h * 1.3 + rnd() * 3, 0.6 + Math.random() * 3, force.z * h * 1.3 + rnd() * 3, stone, i % 3 ? null : color)
    }
    for (let i = 0; i < 14; i++) {
      const h = Math.random()
      this.#dust.emit(x + rnd() * 0.4, y + 0.1 + h * tall * 0.8, z + rnd() * 0.4,
        force.x * h * 0.9 + rnd() * 1.6, rnd() * 1.2, force.z * h * 0.9 + rnd() * 1.6, 0.35 + Math.random() * 0.35, 0.45, 1.1 + Math.random() * 1.1)
    }
    this.#puff(x, z, 18, 1.7)
    this.#shed(x, y + tall * 0.6, z, magic ? 4.2 : 3.2, magic ? color : FLINT)
    this.#shake = 1.8
    this.#slowmo = 0.3
    const wave = this.#wave
    wave.position.set(x, 0.03, z)
    wave.material.color.copy(color)
    wave.visible = true
    wave.material.opacity = 0
    this.#tween(0.4, k => {
      wave.scale.setScalar(0.5 + 1.9 * (1 - (1 - k) ** 2))
      if (magic) wave.material.opacity = 0.4 * (1 - k) ** 2
      this.#flash.visible = k < 0.5
      // Колдовство вспыхивает огнём, от камня только короткий белёсый отблеск
      if (magic) this.#glow(x, y + tall * 0.5, z, 1 + k * 2, 0.6 * Math.max(0, 1 - k * 2) ** 2, color)
      else this.#glow(x, y + tall * 0.6, z, 0.9, 0.35 * Math.max(0, 1 - k * 12), FLINT)
    }, () => { wave.visible = this.#flash.visible = false })
  }
  /** Освещает доску вокруг точки в этом кадре. Из нескольких светов побеждает самый яркий */
  #shed(x: number, y: number, z: number, power: number, color: THREE.Color) {
    if (power <= Math.max(this.#want, this.#lamp.intensity * 0.6)) return
    this.#want = power
    this.#lamp.position.set(x, y + 0.6, z)
    this.#lamp.color.copy(color)
  }
  /** Кто рядом, поворачивается к точке: к выбранной фигуре или туда, где идёт бой. null: все смотрят прямо */
  #watch(at: {x: number; z: number} | null, except?: Statue, only?: Color) {
    for (const s of this.#statues.values()) {
      if (s === except) continue
      const [dx, dz] = at ? [at.x - s.root.position.x, at.z - s.root.position.z] : [0, 0]
      const far = Math.hypot(dx, dz)
      s.gaze = !at || far < 0.1 || far > 4.6 || (only && s.color !== only) ? 0
        : THREE.MathUtils.clamp(turnTo(s.yaw, heading(dx, dz)), -0.5, 0.5) * (1 - far / 6)
    }
  }

  /** Гибель проигравшего короля. Возвращает кадр сцены по времени, а если упасть некуда, null: король рассыпается */
  #defeat(winner: Color): ((t: number) => void) | null {
    const found = [...this.#statues].find(([, s]) => s.type === 'k' && s.color !== winner)
    if (!found) return null
    const [sq, king] = found
    const at = squareToXZ(sq)
    this.#fallen = king
    king.danger = 0
    const way = fallWay(at, (x, z) => {
      const cell = xzToSquare(x, z)
      return !!cell && this.#statues.has(cell)
    })
    if (!way) {
      this.#statues.delete(sq)
      if (this.#hush || !this.#shown.length) this.#remove(king)
      else {
        this.#dying.add(king)
        this.#smash(king, {x: 0, z: 0, up: 2.4}, winner, true)
      }
      return null
    }
    const {pose} = fall(at, way, king.facing)
    let blade: THREE.Mesh | null = null
    const from = new THREE.Vector3()
    const held = new THREE.Quaternion()
    // Клинок ложится плашмя на освободившееся место, поперёк падения
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.atan2(way[0], way[1]) + Math.PI / 2 + 0.35, 0, 'YXZ'))
    return t => {
      king.pose(pose(t))
      if (t < FALL.snap) return
      if (!blade) {
        blade = this.#blade = king.snap()
        if (!blade) return
        this.#scene.add(blade)
        from.copy(blade.position)
        held.copy(blade.quaternion)
      }
      const k = Math.min(1, (t - FALL.snap) / 0.5)
      blade.position.set(
        from.x + (at[0] - way[0] * 0.2 - from.x) * k, from.y + (0.03 - from.y) * k * k + 0.5 * k * (1 - k), from.z + (at[1] - way[1] * 0.2 - from.z) * k)
      blade.quaternion.slerpQuaternions(held, flat, k)
    }
  }

  /** Последняя сцена: камера у короля, он падает, огни принимают цвет победителя */
  #finale(winner: Color, how: 'won' | 'lost') {
    const king = [...this.#statues.values()].find(s => s.type === 'k' && s.color !== winner)
    const {x = 0, z = 0} = king?.root.position ?? {}
    const frame = this.#defeat(winner)
    if (this.#calm) {
      frame?.(FALL.time)
      this.#temple.mood(winner, 1)
      this.#renderer.shadowMap.needsUpdate = true
      this.#play(0, v => v.end(how))
      return
    }
    this.#focus = {x, z, k: 0.8}
    this.#watch({x, z}, king)
    const color = this.#sparkColor[winner]
    let [snapped, landed] = [false, false]
    this.#tween(FALL.time + 0.35, k => {
      const t = k * (FALL.time + 0.35)
      frame?.(t)
      this.#temple.mood(winner, ease(Math.min(1, t / 2.2)))
      if (t >= FALL.snap && !snapped) {
        snapped = true
        if (frame) this.#play(x, (v, pan) => v.snap(pan))
        this.#spark(x, 0.75, z, 26, 2.2, color)
      }
      if (t >= FALL.land && !landed) {
        landed = true
        if (frame && king) {
          this.#play(x, (v, pan) => v.topple(pan))
          const {position: p} = king.root
          this.#puff(p.x, p.z, 26, 1.5)
          this.#shake = 1.5
        }
        this.#play(0, v => v.end(how))
      }
    }, () => {
      this.#focus.k = 0
      this.#watch(null)
      this.#paint()
    })
  }

  #glow(x: number, y: number, z: number, size: number, power: number, color: THREE.Color) {
    this.#flash.position.set(x, y, z)
    this.#flash.scale.setScalar(size)
    this.#flash.material.color.copy(color)
    this.#flash.material.opacity = power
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
      this.#play(s.root.position.x, (v, pan) => v.promote(pan))
      this.#tween(0.7, k => {
        s.root.scale.setScalar(s.size * (0.2 + 0.8 * ease(k)))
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
    if (!this.#moving) this.#watch(s ? s.root.position : null, s || undefined, s ? (s.color === 'w' ? 'b' : 'w') : undefined)
    if (s) {
      this.#lift(s, 0.16, 2.2)
      this.#play(s.root.position.x, (v, pan) => v.lift(pan))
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
    this.#temple.alarm = check && !game.over
    if (!this.#moving && !this.#hush && this.#heard !== this.#news()) {
      this.#heard = this.#news()
      const end = game.ending()
      const how = !end ? null : !end.winner ? 'draw' : end.winner === this.o.me ? 'won' : 'lost'
      if (end?.winner && !this.#fallen) this.#finale(end.winner, how as 'won' | 'lost')
      else if (how) this.#play(0, v => v.end(how))
      else if (game.check) this.#play(0, v => v.check())
    }
    if (!this.#moving && !this.#hush && game.over) this.o.onEnd?.()
    for (const [sq, s] of this.#statues) {
      s.danger = check && s !== this.#fallen && s.type === 'k' && s.color === game.turn ? 1 : 0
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
      if (this.#intro) { // торопится: сразу к доске. Само касание не считаем: клетка под пальцем уже другая
        this.#intro = 0
        this.#place()
        return
      }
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
    const {game, me} = this.o
    const mine = (s: Square) => game.piece(s)?.color === me
    const options = this.#selected ? game.targets(this.#selected) : []
    const near = [...this.#statues].map(([sq, s]) => ({sq, x: s.root.position.x, z: s.root.position.z, height: this.#factory.shape(s.type).height * s.size}))
    // Точки ходов соревнуются с фигурами: иначе высокая фигура перехватит касание по клетке за ней
    for (const sq of new Set(options.map(m => m.to))) {
      const [x, z] = squareToXZ(sq)
      if (!this.#statues.has(sq)) near.push({sq, x, z, height: 0})
    }
    const statue = nearestStatue(this.#camera, {w: box.width, h: box.height}, clientX - box.left, clientY - box.top, near)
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
    this.#draw(0)
    const {calls, triangles} = this.#renderer.info.render
    this.#renderer.info.autoReset = true
    return {calls, triangles, ratio: this.#ratio, frameMs: this.frameMs, squares: [...this.#statues].map(([q, s]) => q + s.color + s.type).sort()}
  }

  // ---------- мелочи ----------

  #markTexture(kind: 'ring' | 'dot' | 'slab' | 'glow') {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.strokeStyle = g.fillStyle = '#fff'
    g.shadowColor = '#fff'
    g.shadowBlur = 12
    if (kind === 'glow') {
      const f = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      f.addColorStop(0, '#fff')
      f.addColorStop(0.25, '#fff8')
      f.addColorStop(1, '#fff0')
      g.shadowBlur = 0
      g.fillStyle = f
      g.fillRect(0, 0, 128, 128)
    } else if (kind === 'dot') {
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

  /** Пыль из-под постамента: расходится по плитам кольцом */
  #puff(x: number, z: number, count: number, power = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28
      const v = power * (0.7 + Math.random() * 1.3)
      this.#dust.emit(x + Math.cos(a) * 0.34, 0.06 + Math.random() * 0.06, z + Math.sin(a) * 0.34,
        Math.cos(a) * v, 0.05 + Math.random() * 0.25, Math.sin(a) * v, 0.2 + Math.random() * 0.22, 0.42, 0.7 + Math.random() * 0.8)
    }
  }
  #spark(x: number, y: number, z: number, count: number, speed: number, color: THREE.Color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28
      const up = Math.random() * 1.6 - 0.4
      const v = speed * (0.4 + Math.random() * 0.9)
      const r = 0.12
      this.#sparks.emit(x + Math.cos(a) * r, y + up * r, z + Math.sin(a) * r, Math.cos(a) * v, up * v, Math.sin(a) * v, 0.12 + Math.random() * 0.3, color)
    }
  }

  /** Первый удар не должен запинаться: шейдеры и куски готовим заранее, по одному виду за раз. Каждый вызов делает шаг и отвечает, сколько готово */
  #warmed: Statue | null = null
  #warm(): () => number {
    const s = (this.#warmed = this.#factory.make('p', 'w'))
    s.pose({x: 0, y: -60, z: 0, yaw: 0, pitch: 0, roll: 0, lean: 0, twist: 0, arm: 0, glow: 0})
    s.root.traverse(o => { o.frustumCulled = false })
    this.#scene.add(s.root)
    // По одной точке далеко за краем зала
    this.#dust.emit(99, 0, 0, 0, 0, 0, 1, 1, 0.5)
    this.#sparks.emit(99, 0, 0, 0, 0, 0, 0.5, this.#sparkColor.w)
    this.#grit.emit(99, 0, 0, 0, 0, 0, new THREE.Color(1, 1, 1))
    this.#scars.add(99, 0, 1, 1, this.#sparkColor.w)
    this.#wisps.burst(99, 0, 1, this.#sparkColor.w, 1)
    // Раскалённый скол: материал держим живым, чтобы его шейдер был готов к первому удару
    const shard = new THREE.Mesh(this.#factory.shape('p').body, s.hot({value: new THREE.Color()}))
    shard.frustumCulled = false
    s.root.add(shard)
    this.#swing.object.visible = this.#flash.visible = true
    this.#glow(99, 0, 0, 1, 1, this.#sparkColor.w)
    const types = ['p', 'n', 'b', 'r', 'q'] as const
    let i = 0
    return () => {
      if (this.#abort.signal.aborted || i === types.length) return 1
      if (!i) {
        if (!this.#tweens.size) this.#swing.object.visible = this.#flash.visible = false
        // Первый кадр рисует тени ещё без света, поэтому шейдер тени собираем ещё раз
        s.root.traverse(o => { if (o.customDepthMaterial) o.customDepthMaterial.needsUpdate = true })
        this.#renderer.shadowMap.needsUpdate = true
      } else s.root.visible = false // не удаляем: пока материал жив, шейдер не собирается заново на каждом ходу
      this.#factory.chunks(types[i++]!)
      return i / types.length
    }
  }

  dispose() {
    cancelAnimationFrame(this.#raf)
    this.#abort.abort()
    this.#resize.disconnect()
    this.#tweens.clear()
    this.#warmed?.dispose()
    this.#dust.dispose()
    this.#wisps.dispose()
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
    this.#post?.bloom.dispose()
    this.#shine.dispose()
    this.#post?.composer.dispose()
    this.#renderer.dispose()
    this.#renderer.forceContextLoss()
  }
}
