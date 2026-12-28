import type {Color, PieceSymbol} from 'chess.js'
import * as THREE from 'three'
import type {Pose} from './acts'
import {CLAY, type Detail} from './figure'
import {glowParts} from './glow'
import {type Chunk, shatter} from './shatter'
import {type Bend, bendShadow, contourMaterial, runeMaterial, runeTexture, stone, type StoneOptions} from './stone'
import {JOINT} from './swing'

type Pt = readonly [r: number, y: number]
type G = THREE.BufferGeometry

/** Кольцо рун на поверхности вращения. V растёт снизу вверх. */
const band = ([a, b]: [Pt, Pt], repeat = 1): G => {
  const g = new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], 32)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setX(i, -uv.getX(i) * repeat)
  return g
}
const COUNT = 12
/** Место в текстуре рун, где сплошной свет: сама стойка руны */
const SOLID_U = (0.5 - 0.12) / COUNT

type Shape = {body: G; runes: G; height: number; lite: boolean; fine: boolean}

/** Лента рун на постаменте вылепленных фигур, размеры из tools/sculpt/parts.mjs */
const clayBand = (type: PieceSymbol): [Pt, Pt] => {
  const r = (type === 'p' ? 2.02 : 2.29) * CLAY // у пешки постамент меньше
  return [[r, 0.5 * CLAY], [r, 1.0 * CLAY]]
}

/** Во сколько раз увеличить лепку. Рост на доске: пешка 0.9, ладья 1.1, конь 1.25, слон 1.45, ферзь 1.7, король 2 клетки */
export const SIZE: Record<PieceSymbol, number> = {p: 1, r: 1.04, n: 1.06, b: 1.01, q: 1.2, k: 1.17}

/** Крест короля и корона ферзя крупнее вылепленных: сверху фигуру узнают по ним. [откуда по высоте, вширь, вверх] */
const CROWN: Partial<Record<PieceSymbol, readonly [from: number, wide: number, tall: number]>> = {k: [9.75 * CLAY, 1.5, 1.15], q: [8.55 * CLAY, 1.35, 1.15]}
const crowned = (g: G, type: PieceSymbol) => {
  const crown = CROWN[type]
  if (!crown) return
  const [from, wide, tall] = crown
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const up = p.getY(i) - from
    if (up <= 0) continue
    const k = 1 + (wide - 1) * THREE.MathUtils.smoothstep(up, 0, 0.09)
    p.setXYZ(i, p.getX(i) * k, from + up * tall, p.getZ(i) * k)
  }
}
/** Низ фигуры темнее верха: светлая голова передней видна на тёмном подоле задней */
const grounded = (g: G, height: number) => {
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const ao = g.getAttribute('aAo') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) ao.setX(i, ao.getX(i) * (0.5 + 0.5 * THREE.MathUtils.smoothstep(p.getY(i), 0.08, height * 0.72)))
}
/** Чем важнее фигура, тем ярче на ней металл: пешка в бронзе, король в чистом золоте */
const RICH: Record<PieceSymbol, number> = {p: 0.6, r: 0.64, n: 0.68, b: 0.75, q: 1, k: 1.08}
const CONTOUR = {w: 0x120a04, b: 0x0a1224} as const

export const LOOK = {
  w: {rune: 0xff8a14},
  b: {rune: 0x2f9bff}
} as const
/** Ниже скольких пикселей ростом фигуре хватает лёгкой копии */
const SMALL = 190
const DANGER = new THREE.Color(0xff2a12)

/** Одна фигура: каменное тело и светящиеся руны с собственной яркостью. */
export class Statue {
  readonly root = new THREE.Group()
  /** 0 погасла, 1 покой, 2+ вспышка */
  glow = 1
  danger = 0
  readonly phase = Math.random() * 6.28
  #rune: THREE.MeshBasicMaterial
  #base: THREE.Color
  #body: THREE.Mesh
  #contour: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  #bend: Bend
  #moving = false
  #blade: THREE.Mesh | null = null
  /** Насколько повернулась к выбранной фигуре: сейчас и куда тянется */
  #turned = 0
  #seen = 0
  gaze = 0
  /** Угол покоя: соперники смотрят друг на друга, коня чуть разворачиваем, чтобы был виден профиль. */
  readonly yaw: number

  constructor(
    readonly type: PieceSymbol, readonly color: Color, shape: Shape,
    readonly stone: THREE.Material, private look: StoneOptions, rune: THREE.ColorRepresentation, signs: THREE.Texture
  ) {
    const mesh = (this.#body = new THREE.Mesh(shape.body, stone))
    mesh.castShadow = mesh.receiveShadow = true
    const [y, z] = JOINT[type] ?? [0, 0]
    this.#bend = {pose: {value: new THREE.Vector3()}, joint: {value: new THREE.Vector2(y * CLAY, -z * CLAY)}}
    this.#rune = runeMaterial(rune, signs, this.#bend) // камни и надписи гнутся вместе с телом
    this.#base = new THREE.Color(rune)
    const runes = new THREE.Mesh(shape.runes, this.#rune)
    this.#contour = new THREE.Mesh(shape.body, contourMaterial(CONTOUR[color], 0.014, this.#bend))
    this.#contour.renderOrder = -3.5
    this.#contour.visible = !shape.lite // у лёгкой графики край темнит сам камень
    this.root.add(mesh, runes, this.#contour)
    // Сначала фигуры: они закрывают доску и зал, и закрытое не считается зря
    mesh.renderOrder = -4
    const detail = shape.body.userData.detail as Detail | undefined
    if (detail) {
      // Издали треугольники мельче пикселя, хватает лёгкой копии. Тени нужен только силуэт
      mesh.onBeforeRender = (r, _, camera) => {
        const far = camera.position.distanceTo(this.root.position) * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360)
        const pixels = (shape.height * this.root.scale.y * r.domElement.height) / 2 / far
        const near = this.#moving || pixels > SMALL
        // У слабого телефона стоящие фигуры проще
        shape.body.setDrawRange(...(shape.lite && !shape.fine ? (near ? detail.small : detail.lite) : near ? detail.full : detail.small))
      }
      this.#contour.onBeforeRender = () => shape.body.setDrawRange(...detail.shade) // контуру, как и тени, нужен только силуэт
      mesh.onBeforeShadow = () => shape.body.setDrawRange(...detail.shade)
    }
    this.root.name = 'фигуры'
    this.root.scale.setScalar(SIZE[type])
    this.root.rotation.order = 'YXZ'
    this.root.rotation.y = this.yaw = this.face + (type === 'n' ? 1.15 : 0)
  }
  /** Куда смотрит вражеская сторона */
  get face() {
    return this.color === 'w' ? 0 : Math.PI
  }

  get size() {
    return SIZE[this.type]
  }
  /** Угол, под которым фигура стоит прямо сейчас */
  get facing() {
    return this.yaw + this.#turned
  }
  /** Ставит позу. На время движения камень подменяется гнущимся. */
  pose(p: Pose) {
    if (!this.#moving) {
      this.#moving = true
      this.#body.material = stone({...this.look, bend: this.#bend})
      this.#body.customDepthMaterial = bendShadow(this.#bend)
    }
    this.#bend.pose.value.set(p.lean, p.twist, p.arm)
    // Наклон идёт через край постамента, он не должен уходить в плиту
    const edge = 0.33 * this.size * (Math.abs(Math.sin(p.pitch)) + Math.abs(Math.sin(p.roll)))
    this.root.position.set(p.x, p.y + edge, p.z)
    this.root.rotation.set(-p.pitch, p.yaw, -p.roll)
    this.glow = p.glow
  }
  /** Камень для осколков: на сколах он раскалён */
  hot(heat: {value: THREE.Color}) {
    return stone({...this.look, heat})
  }
  /** Где статуя окажется в этой позе (для следа от клинка) */
  static place(p: Pose, type: PieceSymbol) {
    const s = SIZE[type]
    return new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.pitch, p.yaw, -p.roll, 'YXZ')), new THREE.Vector3(s, s, s))
  }
  /** Движение закончено: обычный камень, ровная стойка */
  relax() {
    if (this.#moving) {
      ;(this.#body.material as THREE.Material).dispose()
      this.#body.customDepthMaterial?.dispose()
      this.#body.customDepthMaterial = undefined
      this.#body.material = this.stone
      this.#bend.pose.value.set(0, 0, 0)
      this.#moving = false
    }
    this.root.position.y = 0
    this.#turned = this.gaze = 0
    this.root.rotation.set(0, this.yaw, 0)
    this.glow = 1
  }

  /** Клинок короля отламывается у гарды: дальше он летит сам. null, если его нельзя отделить */
  snap(): THREE.Mesh | null {
    const g = this.#body.geometry
    const arm = g.getAttribute('aArm') as THREE.BufferAttribute | undefined
    const detail = g.userData.detail as Detail | undefined
    if (this.type !== 'k' || !arm || !detail || !g.index || this.#blade) return null
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const [body, blade]: [number[], number[]] = [[], []]
    const [from, count] = detail.full
    for (let i = from; i < from + count; i += 3) {
      const t = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)]
      ;(t.every(v => arm.getX(v) > 0.9 && pos.getY(v) < 4.85 * CLAY) ? blade : body).push(...t)
    }
    if (!blade.length) return null
    const part = (index: number[]) => {
      const p = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(g.attributes)) p.setAttribute(name, a)
      p.setIndex(index)
      return p
    }
    this.root.updateMatrixWorld()
    this.#blade = new THREE.Mesh(part(blade), this.stone)
    this.#blade.castShadow = true
    // Крутится клинок вокруг своей середины, а не вокруг ног короля
    this.#blade.geometry.setAttribute('position', pos.clone())
    this.#blade.geometry.translate(0, -3.2 * CLAY, 1.28 * CLAY)
    this.#blade.position.set(0, 3.2 * CLAY, -1.28 * CLAY).applyMatrix4(this.root.matrixWorld)
    this.#blade.quaternion.copy(this.root.quaternion)
    this.#blade.scale.copy(this.root.scale)
    this.#body.geometry = this.#contour.geometry = part(body)
    // Надпись была на клинке, без него она висела бы в воздухе
    const runes = this.root.children[1] as THREE.Mesh
    const held = runes.geometry.getAttribute('aArm')
    const lit: number[] = []
    const idx = runes.geometry.index!
    for (let i = 0; i < idx.count; i += 3) if (held.getX(idx.getX(i)) < 0.5) lit.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
    const rest = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(runes.geometry.attributes)) rest.setAttribute(name, a)
    rest.setIndex(lit)
    runes.geometry = rest
    return this.#blade
  }

  /** Возвращает true, если фигура поворачивается и её тень надо перерисовать */
  update(time: number) {
    const dt = Math.min(0.1, Math.max(0, time - this.#seen))
    this.#seen = time
    let turning = false
    if (!this.#moving) {
      const step = (this.gaze - this.#turned) * (1 - Math.exp(-dt * 6))
      turning = Math.abs(step) > 1e-4
      this.#turned = turning ? this.#turned + step : this.gaze
      // Едва заметно дышит, а король под шахом дрожит
      const fear = this.danger ? 0.022 * Math.sin(time * 38) * (0.55 + 0.45 * Math.sin(time * 5)) : 0
      this.root.rotation.set(fear * 0.5, this.facing + 0.022 * Math.sin(time * 0.8 + this.phase), fear)
    }
    const flicker = 0.86 + 0.1 * Math.sin(time * 1.7 + this.phase) + 0.04 * Math.sin(time * 5.3 + this.phase * 3)
    const alarm = this.danger * (0.6 + 0.4 * Math.sin(time * 6))
    this.#rune.color.copy(this.#base).lerp(DANGER, Math.min(1, this.danger))
      .multiplyScalar((this.glow * flicker + alarm) * 1.9)
    return turning
  }
  dispose() {
    this.relax()
    this.#rune.dispose()
    this.#contour.material.dispose()
  }
}

/** Геометрия и материалы общие, их создаём один раз. */
export class StatueFactory {
  readonly #clayLook: Record<Color, StoneOptions>
  /** Камень свой у каждого вида: отличается блеск металла */
  readonly #clay = new Map<string, {stone: THREE.MeshStandardMaterial; look: StoneOptions}>()
  /** env: что отражается в металле */
  constructor(private sculpted: ReadonlyMap<string, THREE.BufferGeometry>, env: THREE.Texture | null = null, private lite = false) {
    const clay = {scale: 2.6, bump: 0.02, crack: 0, ao: true, env, lite}
    this.#clayLook = {
      w: {...clay, color: 0xd6cbb2, roughness: 0.55, metal: 0xffbe4e, rim: 0x3a2a14},
      b: {...clay, color: 0x27304a, roughness: 0.36, metal: 0xe4ecff, rim: 0x4a6aa8}
    }
  }
  #chunks = new Map<PieceSymbol, Chunk[]>()
  #shapes = new Map<PieceSymbol, Shape>()
  #texture = runeTexture(7, COUNT)

  #fine = false
  /** Подробные фигуры в лёгкой графике */
  set fine(on: boolean) {
    this.#fine = on
    for (const s of this.#shapes.values()) s.fine = on
  }

  shape(type: PieceSymbol) {
    let s = this.#shapes.get(type)
    if (s) return s
    const body = this.sculpted.get(type)!
    crowned(body, type)
    body.computeBoundingBox()
    const height = body.boundingBox!.max.y
    grounded(body, height)
    const runes = glowParts(type, band(clayBand(type)), SOLID_U)
    crowned(runes, type)
    s = {body, runes, height, lite: this.lite, fine: this.#fine}
    this.#shapes.set(type, s)
    return s
  }
  make(type: PieceSymbol, color: Color) {
    const shape = this.shape(type)
    const {stone: body, look} = this.#material(type, color)
    return new Statue(type, color, shape, body, look, LOOK[color].rune, this.#texture)
  }
  #material(type: PieceSymbol, color: Color) {
    let m = this.#clay.get(color + type)
    if (!m) {
      const base = this.#clayLook[color]
      const look = {...base, metal: new THREE.Color(base.metal).multiplyScalar(RICH[type])}
      this.#clay.set(color + type, (m = {stone: stone(look), look}))
    }
    return m
  }
  /** Куски расколотой фигуры, считаем один раз на вид */
  chunks(type: PieceSymbol) {
    let c = this.#chunks.get(type)
    if (!c) this.#chunks.set(type, (c = shatter(this.shape(type).body, type === 'p' ? 20 : 32)))
    return c
  }
  dispose() {
    for (const s of this.#shapes.values()) {
      s.body.dispose()
      s.runes.dispose()
    }
    for (const c of [...this.#chunks.values()].flat()) c.geometry.dispose()
    this.#texture.dispose()
    for (const m of this.#clay.values()) m.stone.dispose()
  }
}
