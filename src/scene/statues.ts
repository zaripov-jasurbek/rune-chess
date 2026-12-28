import type {Color, PieceSymbol} from 'chess.js'
import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Pose} from './acts'
import {CLAY, type Detail} from './figure'
import {glowParts} from './glow'
import {type Chunk, shatter} from './shatter'
import {type Bend, bendShadow, contourMaterial, runeMaterial, runeTexture, stone, type StoneOptions} from './stone'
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

type Shape = {body: G; runes: G; height: number; sculpted?: true; lite?: boolean; fine?: boolean}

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
    this.#contour.visible = !(shape.lite && shape.sculpted) // у лёгкой графики край темнит сам камень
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
    return stone({...this.look, heat: this.look.ao ? heat : undefined})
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
  constructor(private sculpted: ReadonlyMap<string, THREE.BufferGeometry> = new Map(), env: THREE.Texture | null = null, private lite = false) {
    const clay = {scale: 2.6, bump: 0.02, crack: 0, ao: true, env, lite}
    this.#clayLook = {
      w: {...clay, color: 0xd6cbb2, roughness: 0.55, metal: 0xffbe4e, rim: 0x3a2a14},
      b: {...clay, color: 0x27304a, roughness: 0.36, metal: 0xe4ecff, rim: 0x4a6aa8}
    }
  }
  #bodyLook = {
    w: {color: LOOK.w.stone, scale: 2.6, bump: 0.03, crack: 0.16},
    b: {color: LOOK.b.stone, scale: 2.6, bump: 0.03, crack: 0.12, roughness: 0.42}
  }
  #chunks = new Map<PieceSymbol, Chunk[]>()
  #shapes = new Map<PieceSymbol, Shape>()
  #texture = runeTexture(7, COUNT)
  #body = {w: stone(this.#bodyLook.w), b: stone(this.#bodyLook.b)}

  #fine = false
  /** Подробные фигуры в лёгкой графике */
  set fine(on: boolean) {
    this.#fine = on
    for (const s of this.#shapes.values()) s.fine = on
  }

  shape(type: PieceSymbol) {
    let s = this.#shapes.get(type)
    if (s) return s
    const body = this.sculpted.get(type)
    if (body) {
      crowned(body, type)
      body.computeBoundingBox()
      grounded(body, body.boundingBox!.max.y)
      const runes = glowParts(type, band(clayBand(type)), SOLID_U)
      crowned(runes, type)
      s = {body, runes, height: body.boundingBox!.max.y, sculpted: true, lite: this.lite, fine: this.#fine}
    } else s = BUILD[type]()
    this.#shapes.set(type, s)
    return s
  }
  make(type: PieceSymbol, color: Color) {
    const shape = this.shape(type)
    const {stone: body, look} = shape.sculpted ? this.#material(type, color) : {stone: this.#body[color], look: this.#bodyLook[color]}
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
    for (const c of ['w', 'b'] as const) this.#body[c].dispose()
    for (const m of this.#clay.values()) m.stone.dispose()
  }
}
