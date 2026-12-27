import type {Color, PieceSymbol} from 'chess.js'
import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Pose} from './acts'
import {CLAY, type Detail} from './figure'
import {glowParts} from './glow'
import {type Chunk, shatter} from './shatter'
import {type Bend, bendShadow, runeMaterial, runeTexture, stone, type StoneOptions} from './stone'
import {JOINT} from './swing'

type Pt = readonly [r: number, y: number]
type G = THREE.BufferGeometry

const place = (g: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): G => {
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)))
  return g
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const lathe = (pts: readonly Pt[], seg = 28) =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)
const ball = (r: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz)
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg)
const rod = (r: number, h: number, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg)

const merge = (parts: G[]): G => {
  // Плоские и гладкие детали вместе: у всех должны быть одинаковые атрибуты.
  const out = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)))
  parts.forEach(p => p.dispose())
  return out!
}

/** Постамент общий для всех: по его боку идёт главная лента рун. */
const BASE: Pt[] = [[0, 0], [0.4, 0], [0.41, 0.03], [0.41, 0.07], [0.395, 0.085], [0.305, 0.215], [0.28, 0.25], [0.2, 0.27]]
const BASE_BAND: [Pt, Pt] = [[0.396, 0.092], [0.313, 0.212]]

/** Кольцо рун на поверхности вращения. V растёт снизу вверх. */
const band = ([a, b]: [Pt, Pt], repeat = 1): G => {
  const g = new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], 32)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setX(i, -uv.getX(i) * repeat)
  return g
}
/** Светящаяся деталь без рисунка: берём из текстуры самую стойку руны. */
const solid = (g: G): G => {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, SOLID_U, 0.5)
  return g
}
const COUNT = 12
const SOLID_U = (0.5 - 0.12) / COUNT

type Shape = {body: G; runes: G; height: number; sculpted?: true}

/** Лента рун на постаменте вылепленных фигур, размеры из tools/sculpt/parts.mjs */
const clayBand = (type: PieceSymbol): [Pt, Pt] => {
  const r = (type === 'p' ? 2.02 : 2.29) * CLAY // у пешки постамент меньше
  return [[r, 0.5 * CLAY], [r, 1.0 * CLAY]]
}

const pawn = (): Shape => ({
  height: 0.92,
  body: merge([
    lathe(BASE),
    lathe([[0.25, 0.24], [0.17, 0.38], [0.125, 0.52], [0.185, 0.6], [0.17, 0.64], [0.07, 0.68]]),
    ball(0.12, 1, 1.12, 1).translate(0, 0.77, 0),
    lathe([[0.15, 0.76], [0.14, 0.84], [0.05, 0.92], [0, 0.93]], 20), // шлем
    place(box(0.03, 0.09, 0.27), 0, 0.89, 0), // гребень
    place(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 20), 0, 0.45, -0.24, Math.PI / 2 - 0.12), // щит
    place(rod(0.016, 0.8), 0.25, 0.6, -0.02),
    place(cone(0.04, 0.12, 4), 0.25, 1.05, -0.02) // копьё
  ]),
  runes: merge([band(BASE_BAND), solid(place(box(0.13, 0.018, 0.02), 0, 0.785, -0.135))])
})

const rook = (): Shape => {
  const parts: G[] = [
    lathe(BASE),
    lathe([[0.3, 0.24], [0.26, 0.34], [0.24, 0.72], [0.31, 0.8], [0.32, 0.9], [0.24, 0.9], [0.22, 0.84], [0, 0.84]], 24)
  ]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    parts.push(place(box(0.15, 0.14, 0.09), Math.sin(a) * 0.275, 0.96, Math.cos(a) * 0.275, 0, a))
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    parts.push(place(box(0.09, 0.46, 0.09), Math.sin(a) * 0.26, 0.48, Math.cos(a) * 0.26, 0, a)) // контрфорсы
  }
  const glow: G[] = [band(BASE_BAND), band([[0.262, 0.5], [0.256, 0.6]]),
    solid(place(new THREE.TorusGeometry(0.15, 0.02, 6, 24), 0, 0.86, 0, Math.PI / 2))]
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    glow.push(solid(place(box(0.04, 0.12, 0.02), Math.sin(a) * 0.247, 0.69, Math.cos(a) * 0.247, 0, a))) // бойницы
  }
  return {height: 1.03, body: merge(parts), runes: merge(glow)}
}

const knight = (): Shape => {
  // Профиль головы: морда смотрит в сторону +x
  const s = new THREE.Shape()
  s.moveTo(-0.24, 0.24)
  s.bezierCurveTo(-0.32, 0.55, -0.26, 0.85, -0.1, 1.0)
  s.lineTo(-0.07, 1.16)
  s.lineTo(0.02, 1.03)
  s.bezierCurveTo(0.14, 0.99, 0.22, 0.88, 0.33, 0.78)
  s.lineTo(0.35, 0.67)
  s.lineTo(0.28, 0.62)
  s.bezierCurveTo(0.18, 0.67, 0.1, 0.7, 0.05, 0.66)
  s.bezierCurveTo(0.08, 0.5, 0.2, 0.42, 0.24, 0.24)
  s.closePath()
  const head = new THREE.ExtrudeGeometry(s, {depth: 0.15, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10})
  head.translate(0, 0, -0.075)
  const parts: G[] = [lathe(BASE), head]
  for (let i = 0; i < 6; i++) {
    const t = i / 5
    parts.push(place(box(0.12, 0.11, 0.07), -0.31 + t * t * 0.17, 0.42 + t * 0.56, 0, 0, 0, 0.5 - t * 0.9)) // грива
  }
  const glow: G[] = [band(BASE_BAND)]
  for (let i = 0; i < 6; i++) {
    const t = i / 5
    glow.push(solid(place(box(0.03, 0.1, 0.035), -0.375 + t * t * 0.19, 0.43 + t * 0.57, 0, 0, 0, 0.5 - t * 0.9))) // гребень гривы
  }
  for (const z of [-1, 1]) {
    glow.push(solid(place(ball(0.034), 0.1, 0.88, z * 0.12)))
    const plate = new THREE.PlaneGeometry(0.36, 0.1)
    const uv = plate.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.25)
    glow.push(place(plate, -0.03, 0.42, z * 0.131, 0, z < 0 ? Math.PI : 0))
  }
  // Поворачиваем мордой вперёд (-z)
  return {height: 1.14, body: merge(parts).rotateY(Math.PI / 2), runes: merge(glow).rotateY(Math.PI / 2)}
}

const bishop = (): Shape => ({
  height: 1.24,
  body: merge([
    lathe(BASE),
    lathe([[0.26, 0.24], [0.16, 0.46], [0.115, 0.7], [0.19, 0.81], [0.12, 0.88], [0.08, 0.9]]),
    lathe([[0.09, 0.88], [0.155, 0.96], [0.15, 1.04], [0.08, 1.17], [0, 1.27]], 20), // митра
    place(box(0.33, 0.1, 0.13), 0, 0.77, 0),
    place(rod(0.018, 1.02), 0.27, 0.74, -0.06),
    place(new THREE.TorusGeometry(0.06, 0.016, 6, 14), 0.27, 1.27, -0.06)
  ]),
  runes: merge([
    band(BASE_BAND), band([[0.176, 0.44], [0.152, 0.54]]),
    solid(place(ball(0.034), 0.27, 1.27, -0.06)), // камень посоха
    ...[-1, 1].flatMap(z => [
      solid(place(box(0.032, 0.2, 0.02), 0, 1.07, z * 0.125, -z * 0.42)),
      solid(place(box(0.13, 0.032, 0.02), 0, 1.09, z * 0.122, -z * 0.42))
    ])
  ])
})

const crownRing = (n: number, r: number, y: number, h: number, w: number) =>
  Array.from({length: n}, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return place(cone(w, h, 4), Math.sin(a) * r, y, Math.cos(a) * r, Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3)
  })

const queen = (): Shape => ({
  height: 1.36,
  body: merge([
    lathe(BASE),
    lathe([[0.28, 0.24], [0.19, 0.42], [0.12, 0.66], [0.11, 0.76], [0.19, 0.9], [0.13, 0.97], [0.07, 1.0]]),
    ball(0.12, 1, 1.15, 1).translate(0, 1.09, 0),
    lathe([[0.13, 1.12], [0.18, 1.22], [0.15, 1.22], [0.11, 1.16]], 20),
    ...crownRing(8, 0.175, 1.29, 0.18, 0.038),
    place(box(0.07, 0.34, 0.08), 0.17, 0.78, -0.07, 0.45, 0, 0.28), place(box(0.07, 0.34, 0.08), -0.17, 0.78, -0.07, 0.45, 0, -0.28)
  ]),
  runes: merge([
    band(BASE_BAND), band([[0.186, 0.45], [0.157, 0.55]]),
    solid(place(ball(0.055), 0, 0.72, -0.24)), // сгусток силы в руках
    ...Array.from({length: 8}, (_, i) =>
      solid(place(ball(0.03), Math.sin((i / 4) * Math.PI) * 0.2, 1.38, Math.cos((i / 4) * Math.PI) * 0.2)))
  ])
})

const king = (): Shape => ({
  height: 1.6,
  body: merge([
    lathe(BASE),
    lathe([[0.29, 0.24], [0.2, 0.45], [0.16, 0.72], [0.24, 0.92], [0.16, 1.0], [0.08, 1.02]]),
    place(box(0.52, 0.12, 0.22), 0, 0.92, 0), // плечи
    ball(0.13, 1, 1.12, 1).translate(0, 1.12, 0),
    lathe([[0.135, 1.16], [0.17, 1.29], [0.14, 1.29], [0.12, 1.24], [0, 1.26]], 20),
    ...crownRing(5, 0.155, 1.33, 0.12, 0.045),
    place(box(0.05, 0.56, 0.025), 0, 0.53, -0.29), place(box(0.2, 0.035, 0.045), 0, 0.81, -0.29),
    place(box(0.03, 0.12, 0.03), 0, 0.88, -0.29), // меч остриём вниз
    place(box(0.08, 0.3, 0.09), 0.2, 0.83, -0.14, 0.9, 0, -0.4), place(box(0.08, 0.3, 0.09), -0.2, 0.83, -0.14, 0.9, 0, 0.4)
  ]),
  runes: merge([
    band(BASE_BAND), band([[0.19, 0.54], [0.17, 0.65]]),
    solid(place(box(0.014, 0.46, 0.03), 0, 0.53, -0.29)),
    solid(place(box(0.13, 0.018, 0.02), 0, 1.13, -0.135)), solid(place(box(0.055, 0.34, 0.055), 0, 1.44, 0)), solid(place(box(0.24, 0.055, 0.055), 0, 1.49, 0))
  ])
})

const BUILD = {p: pawn, r: rook, n: knight, b: bishop, q: queen, k: king}

export const SIZE = 1.1

export const LOOK = {
  w: {stone: 0xbb9a63, rune: 0xff8a14},
  b: {stone: 0x3b4560, rune: 0x2f9bff}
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
  #bend: Bend
  #moving = false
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
    this.root.add(mesh, runes)
    // Сначала фигуры: они закрывают доску и зал, и закрытое не считается зря
    mesh.renderOrder = -4
    const detail = shape.body.userData.detail as Detail | undefined
    if (detail) {
      // Издали треугольники мельче пикселя, хватает лёгкой копии. Тени нужен только силуэт
      mesh.onBeforeRender = (r, _, camera) => {
        const far = camera.position.distanceTo(this.root.position) * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360)
        const pixels = (shape.height * this.root.scale.y * r.domElement.height) / 2 / far
        shape.body.setDrawRange(...(this.#moving || pixels > SMALL ? detail.full : detail.small))
      }
      mesh.onBeforeShadow = () => shape.body.setDrawRange(...detail.shade)
    }
    this.root.name = 'фигуры'
    this.root.scale.setScalar(SIZE)
    this.root.rotation.order = 'YXZ'
    this.root.rotation.y = this.yaw = this.face + (type === 'n' ? 1.15 : 0)
  }
  /** Куда смотрит вражеская сторона */
  get face() {
    return this.color === 'w' ? 0 : Math.PI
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
    const edge = 0.33 * SIZE * (Math.abs(Math.sin(p.pitch)) + Math.abs(Math.sin(p.roll)))
    this.root.position.set(p.x, p.y + edge, p.z)
    this.root.rotation.set(-p.pitch, p.yaw, -p.roll)
    this.glow = p.glow
  }
  /** Где статуя окажется в этой позе (для следа от клинка) */
  static place(p: Pose) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.pitch, p.yaw, -p.roll, 'YXZ')), new THREE.Vector3(SIZE, SIZE, SIZE))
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
    this.root.rotation.set(0, this.yaw, 0)
    this.glow = 1
  }

  update(time: number) {
    const flicker = 0.86 + 0.1 * Math.sin(time * 1.7 + this.phase) + 0.04 * Math.sin(time * 5.3 + this.phase * 3)
    const alarm = this.danger * (0.6 + 0.4 * Math.sin(time * 6))
    this.#rune.color.copy(this.#base).lerp(DANGER, Math.min(1, this.danger))
      .multiplyScalar((this.glow * flicker + alarm) * 1.9)
  }
  dispose() {
    this.relax()
    this.#rune.dispose()
  }
}

/** Геометрия и материалы общие, их создаём один раз. */
export class StatueFactory {
  readonly #clayLook: Record<Color, StoneOptions>
  readonly #clay: Record<Color, THREE.MeshStandardMaterial>
  /** env: что отражается в металле */
  constructor(private sculpted: ReadonlyMap<string, THREE.BufferGeometry> = new Map(), env: THREE.Texture | null = null) {
    const clay = {scale: 2.6, bump: 0.02, crack: 0, ao: true, env}
    this.#clayLook = {
      w: {...clay, color: 0xb8a987, roughness: 0.7, metal: 0xffc45c},
      b: {...clay, color: 0x5a6da3, roughness: 0.45, metal: 0xe4ecff}
    }
    this.#clay = {w: stone(this.#clayLook.w), b: stone(this.#clayLook.b)}
  }
  #bodyLook = {
    w: {color: LOOK.w.stone, scale: 2.6, bump: 0.03, crack: 0.16},
    b: {color: LOOK.b.stone, scale: 2.6, bump: 0.03, crack: 0.12, roughness: 0.42}
  }
  #chunks = new Map<PieceSymbol, Chunk[]>()
  #shapes = new Map<PieceSymbol, Shape>()
  #texture = runeTexture(7, COUNT)
  #body = {w: stone(this.#bodyLook.w), b: stone(this.#bodyLook.b)}

  shape(type: PieceSymbol) {
    let s = this.#shapes.get(type)
    if (s) return s
    const body = this.sculpted.get(type)
    if (body) {
      body.computeBoundingBox()
      s = {body, runes: glowParts(type, band(clayBand(type)), SOLID_U), height: body.boundingBox!.max.y, sculpted: true}
    } else s = BUILD[type]()
    this.#shapes.set(type, s)
    return s
  }
  make(type: PieceSymbol, color: Color) {
    const shape = this.shape(type)
    const [body, look] = shape.sculpted ? [this.#clay, this.#clayLook] : [this.#body, this.#bodyLook]
    return new Statue(type, color, shape, body[color], look[color], LOOK[color].rune, this.#texture)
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
    for (const c of ['w', 'b'] as const) {
      this.#body[c].dispose()
      this.#clay[c].dispose()
    }
  }
}
