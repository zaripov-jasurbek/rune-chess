import type {Color} from 'chess.js'
import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {FBM, ghostRuneMaterial, runeTexture} from './stone'

const SPAN = 9.3 // какой квадрат стола помещается на картинке
const BAKE = /* glsl */ `
varying vec2 vUv;
${FBM}
// Жилы камня тянутся в одну сторону: вдоль них шум растянут, поперёк сжат, поэтому линии не сворачиваются в петли
vec3 grainwise(vec3 p, float turn){ float c = cos(turn), s = sin(turn); return vec3((p.x * c + p.z * s) * .34, p.y, (p.z * c - p.x * s) * 1.5); }
float veins(vec3 p, float w){ return smoothstep(w, 0., abs(n3(p) * .8 + n3(p * 2.7 + 4.) * .2 - .5)); }
void main(){
  vec2 at = (vUv - .5) * ${SPAN};
  bool field = max(abs(at.x), abs(at.y)) < 4.02;
  vec2 cell = floor(at + 4.);
  bool pale = field && mod(cell.x + cell.y, 2.) < .5; // a1 тёмная
  // У каждой плиты свой рисунок, рама идёт одним куском
  vec3 p = vec3(at.x, 0., at.y) * 1.15 + (field ? vec3(cell.x * 7.3 + 60., 0., cell.y * 11.9 + 90.) : vec3(0.));
  vec3 color = pale ? vec3(.138, .133, .114) : field ? vec3(.007, .0095, .016) : vec3(.0168, .0160, .0242);
  vec3 vein = pale ? vec3(.025, .023, .021) : field ? vec3(.205, .138, .054) : vec3(.332, .212, .072);
  float power = pale ? .65 : field ? .34 : .55;
  vec3 warp = vec3(n3(p * 1.7), n3(p * 1.7 + 9.), n3(p * 1.7 + 21.)) - .5;
  float cloud = fbm(p * 1.4 + warp);
  vec3 rough = (vec3(n3(p * 7.), n3(p * 7. + 9.), n3(p * 7. + 21.)) - .5) * .16; // край жилы рваный
  float turn = .75 + (field ? (h3(vec3(cell, 3.)) - .5) * .9 : 0.);
  vec3 q = grainwise(p + warp * .55 + rough, turn), twig = grainwise(p + warp * .5 + rough + 31., turn - 1.1);
  // Главная жила то толще, то тоньше, от неё отходят волосяные
  float line = max(veins(q * 1.1, .012 + .05 * smoothstep(.45, .75, cloud)), .5 * veins(twig * 1.5, .014)) * smoothstep(.3, .52, cloud);
  line = max(line, .3 * veins(q * 2.6 + 5., .02) * smoothstep(.45, .6, cloud));
  float haze = veins(q * 1.1, .2) * .16; // вокруг жилы камень слегка подкрашен
  float speck = n3(p * 46.) * .6 + n3(p * 90.) * .4;
  // Корень бережёт тёмные тона: в картинке всего 256 ступеней. Четвёртое число это матовость: полировка неровная, жилы глуше
  gl_FragColor = vec4(sqrt(mix(color * (.68 + .52 * cloud + .16 * speck), vein, max(line, haze) * power)), clamp(.3 + .26 * smoothstep(.3, .7, fbm(p * 2.3 + 40.)) + .16 * line, 0., 1.));
}`

/** Рисует мрамор всего стола один раз. Считать его в каждом кадре дорого: доска занимает пол-экрана. */
const bake = (renderer: THREE.WebGLRenderer) => {
  const out = new THREE.WebGLRenderTarget(2048, 2048, {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, depthBuffer: false})
  const paint = new THREE.ShaderMaterial({vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: BAKE, depthTest: false})
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint)
  sheet.frustumCulled = false
  renderer.setRenderTarget(out)
  renderer.render(sheet, new THREE.Camera())
  renderer.setRenderTarget(null)
  sheet.geometry.dispose()
  paint.dispose()
  return out
}

/** Полированный мрамор: цвет берётся с картинки по месту на столе */
const marble = (picture: THREE.Texture, env: THREE.Texture) => {
  const m = new THREE.MeshStandardMaterial({metalness: 0, envMap: env, envMapIntensity: 0.55})
  m.onBeforeCompile = s => {
    s.uniforms.uPicture = {value: picture}
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 at = vec4(position, 1.);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vAt = (modelMatrix * at).xz / ${SPAN} + .5;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt; uniform sampler2D uPicture;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 tone = texture2D(uPicture, vAt);
        diffuseColor.rgb = tone.rgb * tone.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tone.a;')
  }
  m.customProgramCacheKey = () => 'marble'
  return m
}

/** Профиль рамы, протянутый вокруг доски с угловыми стыками. Точки [от центра, высота] снаружи внутрь */
const molding = (profile: readonly (readonly [number, number])[]) => {
  const pos: number[] = []
  for (let side = 0; side < 4; side++) {
    const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side]! as [number, number]
    const at = (r: number, y: number, end: number) => [r * end * c + r * s, y, r * c - r * end * s]
    for (let i = 0; i + 1 < profile.length; i++) {
      const [[r0, y0], [r1, y1]] = [profile[i]!, profile[i + 1]!]
      const [a, b, d, e] = [at(r0, y0, -1), at(r0, y0, 1), at(r1, y1, 1), at(r1, y1, -1)]
      pos.push(...a, ...b, ...d, ...a, ...d, ...e)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.computeVertexNormals()
  return g
}
/** Полукруглый валик между двумя радиусами */
const bead = (outer: number, inner: number, y: number, high: number) =>
  molding(Array.from({length: 7}, (_, i) => {
    const a = (i / 6) * Math.PI
    return [(outer + inner) / 2 + (Math.cos(a) * (outer - inner)) / 2, y + Math.sin(a) * high] as const
  }))

const TOP = 0.045 // верх рамы
const EDGE = 4.27 // середина рамы, здесь стоят буквы
const LIGHT = {w: 0xff8a14, b: 0x2f9bff} as const

/** Доска: мраморные клетки, рама с золотыми кантами, камни по углам и руны на торце. */
export const makeTable = (me: Color, env: THREE.Texture, renderer: THREE.WebGLRenderer): THREE.Group => {
  const root = new THREE.Group()
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(g, m)
    mesh.receiveShadow = shadow
    mesh.renderOrder = -2 // после фигур, но до зала
    root.add(mesh)
    return mesh
  }
  const picture = bake(renderer)
  const polished = marble(picture.texture, env)
  polished.addEventListener('dispose', () => picture.dispose())
  const gold = new THREE.MeshStandardMaterial({color: 0xc9994a, roughness: 0.42, metalness: 1, envMap: env, envMapIntensity: 0.9})
  const bronze = new THREE.MeshStandardMaterial({color: 0x8a6a3c, roughness: 0.5, metalness: 1, envMap: env, envMapIntensity: 0.7})

  // Клетки. Между ними видна бронзовая подложка
  const slab = new RoundedBoxGeometry(0.978, 0.3, 0.978, 2, 0.016)
  const m = new THREE.Matrix4()
  const tiles = new THREE.InstancedMesh(slab, polished, 64)
  for (let i = 0; i < 64; i++) tiles.setMatrixAt(i, m.makeTranslation((i % 8) - 3.5, -0.15, 3.5 - (i >> 3)))
  tiles.receiveShadow = true
  tiles.renderOrder = -3
  root.add(tiles)
  add(new THREE.BoxGeometry(8.06, 0.2, 8.06).translate(0, -0.112, 0), bronze)

  add(molding([[4.58, -0.46], [4.58, -0.4], [4.5, -0.36], [4.5, -0.06], [4.47, 0.02], [4.44, TOP], [4.1, TOP], [4.06, 0.03], [4.01, -0.02], [4.01, -0.1]]), polished)
  for (const [outer, inner, y, high] of [[4.485, 4.425, 0.03, 0.035], [4.105, 4.03, 0.02, 0.04], [4.56, 4.47, -0.38, 0.05]] as const) add(bead(outer, inner, y, high), gold)

  // Углы: золотая розетка и камень цвета своей стороны
  const rosette = new THREE.LatheGeometry([[0.15, 0], [0.15, 0.02], [0.125, 0.04], [0.1, 0.03], [0.085, 0.045], [0.06, 0.05]].map(([r, y]) => new THREE.Vector2(r, y)), 24)
  const roses = new THREE.InstancedMesh(rosette, gold, 4)
  const cut = new THREE.OctahedronGeometry(0.075, 1)
  for (const side of ['w', 'b'] as const) {
    const z = side === 'w' ? EDGE : -EDGE
    const gems = new THREE.InstancedMesh(cut, new THREE.MeshStandardMaterial({color: 0x000000, emissive: LIGHT[side], emissiveIntensity: 1, roughness: 0.4, flatShading: true, envMap: env, envMapIntensity: 0.3}), 2)
    for (const i of [0, 1]) {
      const x = i ? EDGE : -EDGE
      roses.setMatrixAt(side === 'w' ? i : i + 2, m.makeTranslation(x, TOP, z))
      gems.setMatrixAt(i, m.makeTranslation(x, TOP + 0.05, z))
    }
    root.add(gems)
  }
  root.add(roses)

  // Руны на торце рамы: половина доски у белых янтарная, у чёрных синяя
  const signs = runeTexture(41, 16, '#000')
  for (const side of ['w', 'b'] as const) {
    const s = side === 'w' ? 1 : -1
    const glow = ghostRuneMaterial(new THREE.Color(LIGHT[side]).multiplyScalar(0.9), signs)
    const strip = (len: number, x: number, z: number, turn: number) => {
      const g = new THREE.PlaneGeometry(len, 0.2)
      const uv = g.getAttribute('uv') as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 0.26 / 16)
      add(g.rotateY(turn).translate(x, -0.205, z), glow, false)
    }
    strip(8.6, 0, 4.506 * s, s > 0 ? 0 : Math.PI)
    strip(4.3, 4.506, 2.15 * s, Math.PI / 2)
    strip(4.3, -4.506, 2.15 * s, -Math.PI / 2)
  }

  // Буквы и цифры, повёрнуты к игроку. Все на одной картинке
  const s = me === 'w' ? 1 : -1
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const g = c.getContext('2d')!
  g.font = '700 104px Georgia, "Times New Roman", serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const ink = g.createLinearGradient(0, 0, 0, 128)
  ink.addColorStop(0.2, '#ffe9b0')
  ink.addColorStop(0.8, '#c98f3c')
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const paint = new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false})
  ;['abcdefgh', '12345678'].forEach((row, r) => {
    for (let i = 0; i < 8; i++) {
      const k = me === 'w' ? i : 7 - i
      g.save()
      g.translate(i * 128 + 64, r * 128)
      g.fillStyle = ink
      g.fillText(row[i]!, 0, 68)
      g.restore()
      const plane = new THREE.PlaneGeometry(0.36, 0.36)
      const uv = plane.getAttribute('uv') as THREE.BufferAttribute
      for (let v = 0; v < 4; v++) uv.setXY(v, (k + uv.getX(v)) / 8, (1 - r + uv.getY(v)) / 2)
      plane.rotateX(-Math.PI / 2).rotateY(s > 0 ? 0 : Math.PI)
      const along = (i - 3.5) * s
      add(r ? plane.translate(-EDGE * s, TOP + 0.004, -along) : plane.translate(along, TOP + 0.004, EDGE * s), paint, false)
    }
  })
  return root
}
