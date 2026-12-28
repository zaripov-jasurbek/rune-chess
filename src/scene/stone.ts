import * as THREE from 'three'

/** Шум для каменных шейдеров */
export const FBM = /* glsl */ `
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ return n3(p) * .55 + n3(p * 2.1 + 7.) * .28 + n3(p * 4.3 + 3.) * .17; }
`
const NOISE = /* glsl */ `
varying vec3 vStone;
${FBM}
uniform float uCrack;
float crackLine = 1.; // расстояние до трещины, пригодится скале под доской
float stoneHeight(vec3 p){
  #ifdef LITE
    #ifdef CRACKED
      crackLine = abs(n3(p * 1.3 + 11.) - .5);
      return mix(.5, n3(p * 3.), .5) - smoothstep(.035, .0, crackLine) * uCrack;
    #else
      return .5;
    #endif
  #endif
  float h = mix(.5, fbm(p * 3.), .75);
  #ifdef CRACKED
    crackLine = abs(fbm(p * 1.3 + 11.) - .5);
    h -= smoothstep(.035, .0, crackLine) * uCrack;
  #endif
  return h;
}
`

export type StoneOptions = {
  color: THREE.ColorRepresentation
  scale?: number
  bump?: number
  roughness?: number
  /** Насколько заметны трещины, 0..1 */
  crack?: number
  /** Узор по мировым координатам: для неподвижных предметов, чтобы копии не повторялись. */
  world?: boolean
  /** Затенение щелей и кривизна, посчитанные при лепке (атрибут aAo) */
  ao?: boolean
  /** Цвет металла там, где он размечен при лепке (aAo.z), и что в нём отражается */
  metal?: THREE.ColorRepresentation
  env?: THREE.Texture | null
  /** Светлая кромка на гранях, которые уходят от взгляда: отделяет фигуру от доски */
  rim?: THREE.ColorRepresentation
  /** Жар на сколах расколотой фигуры, общий для всех её кусков */
  heat?: {value: THREE.Color}
  /** Для слабых телефонов: без зерна и рельефа, шум проще */
  lite?: boolean
  /** Гнущийся камень: для фигуры, которая сейчас ходит или бьёт */
  bend?: Bend
}

/** Поза тела: pose = наклон вперёд, поворот плеч, подъём руки; joint = высота и глубина плеча */
export type Bend = {pose: {value: THREE.Vector3}; joint: {value: THREE.Vector2}}

const BEND_VERT = /* glsl */ `
attribute float aArm; uniform vec3 uPose; uniform vec2 uJoint; varying vec3 vRest, vBent;
// a > 0: то, что впереди (-z), поднимается
vec3 raise(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.z * c + v.y * s); }
// solid: 1 для точки, 0 для нормали. Постамент (вес 0) не гнётся.
vec3 bend(vec3 v, float solid){
  float w = max(smoothstep(.2, .75, position.y), aArm);
  vec3 joint = vec3(0., uJoint) * solid, hip = vec3(0., .2, 0.) * solid;
  v = raise(v - joint, uPose.z * aArm) + joint - hip;
  float c = cos(uPose.y * w), s = sin(uPose.y * w);
  v = vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
  return raise(v, -uPose.x * w) + hip;
}`
// Рука и меч вылеплены заодно с телом. Растянутые между ними треугольники не рисуем.
const BEND_FRAG = /* glsl */ `
{
  vec3 bx = dFdx(vBent), by = dFdy(vBent), rx = dFdx(vRest), ry = dFdy(vRest);
  if (dot(bx, bx) > 6. * dot(rx, rx) + 1e-12 || dot(by, by) > 6. * dot(ry, ry) + 1e-12) discard;
}`

const addBend = (m: THREE.Material, {pose, joint}: Bend) => {
  const inner = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r)
    s.uniforms.uPose = pose
    s.uniforms.uJoint = joint
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_VERT}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = bend(objectNormal, 0.);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; transformed = vBent = bend(transformed, 1.);')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest, vBent;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${BEND_FRAG}`)
  }
}

/** Тень гнущейся фигуры: тот же изгиб, что у самого камня */
export const bendShadow = (b: Bend) => {
  const m = new THREE.MeshDepthMaterial({side: THREE.DoubleSide})
  addBend(m, b)
  m.customProgramCacheKey = () => 'bendShadow'
  return m
}

/** Старый камень: пятна, рельеф и трещины считаются в шейдере, без загрузки текстур. */
export const stone = ({color, scale = 3, bump = 0.05, roughness = 0.85, crack = 0.4, world = false, ao = false, metal = 0xffffff, env = null, rim = 0, heat, lite = false, bend}: StoneOptions) => {
  const m = new THREE.MeshStandardMaterial({color, roughness, metalness: 0.04, envMap: env, envMapIntensity: 0.9})
  m.onBeforeCompile = s => {
    s.uniforms.uCrack = {value: crack}
    if (ao) {
      s.uniforms.uMetal = {value: new THREE.Color(metal)}
      s.uniforms.uRim = {value: new THREE.Color(rim)}
    }
    if (heat) s.uniforms.uHeat = heat
    s.uniforms.uStone = {value: new THREE.Vector2(scale, bump)}
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vStone;${ao ? 'attribute vec3 aAo; varying vec3 vAo;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${world ? `
        vec4 sp = vec4(position, 1.);
        #ifdef USE_INSTANCING
          sp = instanceMatrix * sp;
        #endif
        vStone = (modelMatrix * sp).xyz;` : 'vStone = position;'}${ao ? 'vAo = aAo;' : ''}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${crack ? '#define CRACKED' : ''}\n${lite ? '#define LITE' : ''}\nuniform vec2 uStone;\n${ao ? 'varying vec3 vAo; uniform vec3 uMetal, uRim;' : ''}${heat ? 'uniform vec3 uHeat;' : ''}\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sh = stoneHeight(vStone * uStone.x);
        ${ao && !lite ? `// Зерно видно только вблизи, издали они рябили бы
        vec3 gp = vStone * 120.;
        float near = 1. - smoothstep(.25, .8, length(fwidth(gp)));
        float grain = near > 0. ? (n3(gp) * .6 + n3(gp * 2.3) * .4 - .5) * near : 0.;
        sh += grain * .07;` : ''}
        diffuseColor.rgb *= clamp(.45 + sh * 1.05, .22, 1.35);
        ${ao ? `float open = vAo.x * vAo.x * (3. - 2. * vAo.x), worn = vAo.y * 2. - 1.;
        float metal = smoothstep(.35, .65, vAo.z);
        // Металл в щелях темнеет, на рёбрах протёрт до блеска
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(.16, 1.12, open), uMetal * mix(.25, 1., open), metal);
        diffuseColor.rgb *= 1. + .5 * max(worn, 0.) - .45 * max(-worn, 0.);` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${ao ? '\nroughnessFactor = mix(roughnessFactor, .34, metal);' : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>${ao ? '\nmetalnessFactor = mix(metalnessFactor, 1., metal);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${lite ? '' : `{
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          float hx = dFdx(sh) * uStone.y, hy = dFdy(sh) * uStone.y;
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 bent = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
          // Грань меньше пикселя: рельеф не считаем, иначе вылетают белые точки
          float size = dot(bent, bent);
          if (abs(det) > 1e-12 && size > 1e-24) normal = bent / sqrt(size);
        }`}`)
      // Камень сам не светится. Одна бракованная точка на ребре иначе раздувается свечением во вспышку.
      .replace('#include <opaque_fragment>', `
        ${ao ? `// Делить на длину нормали нельзя без запаса: на тонкой кромке она нулевая, и «не число» свечение разносит на весь экран
        float graze = 1. - clamp(dot(vNormal, vViewPosition) / max(length(vNormal) * length(vViewPosition), 1e-4), 0., 1.);
        outgoingLight += uRim * graze * graze * graze * open;` : ''}
        if (!(dot(outgoingLight, vec3(1.)) < 1e4)) outgoingLight = diffuseColor.rgb * .3;
        outgoingLight = clamp(outgoingLight, 0., .85);
        ${ao && lite ? 'outgoingLight *= mix(.3, 1., smoothstep(1., .72, graze)); // тёмный край вместо отдельного контура' : ''}
        ${heat ? `// Скол помечен отрицательной долей металла (shatter.ts): раскалённые жилы гаснут последними
        float hot = smoothstep(-.3, -.9, vAo.z);
        outgoingLight += uHeat * hot * (.25 + 1.5 * smoothstep(.5, .7, sh));` : ''}
        #include <opaque_fragment>`)
  }
  if (ao) {
    // Издали мелкая лепка искрит: чем сильнее нормаль меняется внутри пикселя, тем матовее камень
    const inner = m.onBeforeCompile
    m.onBeforeCompile = (sh, r) => {
      inner.call(m, sh, r)
      // На тонкой кромке встречные нормали гасят друг друга: берём нормаль грани
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (!(dot(vNormal, vNormal) > .02)) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        vec3 nvx = dFdx(vNormal), nvy = dFdy(vNormal);
        material.roughness = min(1., sqrt(material.roughness * material.roughness + min(.8, 2. * (dot(nvx, nvx) + dot(nvy, nvy)))));`)
    }
  }
  if (bend) {
    addBend(m, bend)
    m.side = THREE.DoubleSide // за отведённой рукой видно нутро статуи
  }
  m.customProgramCacheKey = () => `stone${world}${ao}${!!bend}${!!crack}${!!heat}${lite}`
  return m
}

/** Лента рун: белые знаки на чёрном, цвет задаёт материал. */
export const runeTexture = (seed: number, count = 12, back = '#343434') => {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 96
  const g = c.getContext('2d')!
  let s = seed
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  g.fillStyle = back // подложка слегка тлеет цветом рун
  g.fillRect(0, 0, c.width, c.height)
  g.lineWidth = 9
  g.lineCap = 'square'
  g.strokeStyle = '#fff'
  const step = c.width / count
  for (let i = 0; i < count; i++) {
    const x = i * step + step / 2
    const w = step * 0.24
    // Выдуманные знаки: стойка и две-три косые черты
    g.beginPath()
    g.moveTo(x - w * 0.5, 14)
    g.lineTo(x - w * 0.5, 82)
    for (let k = 0; k < 2 + (rnd() > 0.6 ? 1 : 0); k++) {
      const y = 16 + rnd() * 44
      const d = rnd() > 0.5 ? 20 : -14
      g.moveTo(x - w * 0.5, y)
      g.lineTo(x + w, y + d)
    }
    if (rnd() > 0.65) {
      g.moveTo(x + w, 14)
      g.lineTo(x + w, 82)
    }
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}

/**
 * Руны и камни статуи одним материалом. aLit: 0 обычная яркость, от -1 до 1 темнее или светлее,
 * -2 надпись без подложки: знаки прибавляются к камню под ними.
 */
export const runeMaterial = (color: THREE.ColorRepresentation, map: THREE.Texture, bend: Bend) => {
  const m = new THREE.MeshBasicMaterial({
    color, map, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  })
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLit; varying float vLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLit;')
      .replace('#include <map_fragment>', `
        vec3 sign = texture2D(map, vMapUv).rgb;
        bool bare = vLit < -1.5;
        diffuseColor.rgb *= bare ? max(sign - .21, 0.) * 1.27 : sign * (1. + vLit);
        // Самая светлая грань камня ловит блик
        if (!bare) diffuseColor.rgb += dot(diffuseColor.rgb, vec3(.2)) * smoothstep(.3, .6, vLit);
        diffuseColor.a = bare ? 0. : 1.;`)
  }
  addBend(m, bend)
  m.customProgramCacheKey = () => 'rune'
  return m
}

/** Тёмный контур: та же фигура чуть толще и вывернутая наизнанку. Отделяет фигуры одного цвета друг от друга */
export const contourMaterial = (color: THREE.ColorRepresentation, width: number, bend: Bend) => {
  const m = new THREE.MeshBasicMaterial({color, side: THREE.BackSide})
  addBend(m, bend)
  const inner = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r)
    s.uniforms.uWidth = {value: width}
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWidth;')
      .replace('transformed = vBent = bend(transformed, 1.);', 'transformed = vBent = bend(transformed, 1.) + normalize(bend(normal, 0.)) * uWidth;')
      // Отодвигаем вдоль взгляда: на экране место то же, но сквозь саму фигуру контур не проступает
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = projectionMatrix * vec4(mvPosition.xyz * (1. - .2 / mvPosition.z), 1.);')
  }
  m.customProgramCacheKey = () => 'contour'
  return m
}

/** Та же лента, но без тёмной подложки: знаки висят в воздухе. */
export const ghostRuneMaterial = (color: THREE.ColorRepresentation, map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({color, map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false})
