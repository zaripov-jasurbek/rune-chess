import * as THREE from 'three'

const NOISE = /* glsl */ `
varying vec3 vStone;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ return n3(p) * .55 + n3(p * 2.1 + 7.) * .28 + n3(p * 4.3 + 3.) * .17; }
uniform float uCrack;
float stoneHeight(vec3 p){
  float crack = smoothstep(.035, .0, abs(fbm(p * 1.3 + 11.) - .5));
  return mix(.5, fbm(p * 3.), .75) - crack * uCrack;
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
}

/** Старый камень: пятна, рельеф и трещины считаются в шейдере, без загрузки текстур. */
export const stone = ({color, scale = 3, bump = 0.05, roughness = 0.85, crack = 0.4, world = false, ao = false}: StoneOptions) => {
  const m = new THREE.MeshStandardMaterial({color, roughness, metalness: 0.04})
  m.onBeforeCompile = s => {
    s.uniforms.uCrack = {value: crack}
    s.uniforms.uStone = {value: new THREE.Vector2(scale, bump)}
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vStone;${ao ? 'attribute vec2 aAo; varying vec2 vAo;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${world ? `
        vec4 sp = vec4(position, 1.);
        #ifdef USE_INSTANCING
          sp = instanceMatrix * sp;
        #endif
        vStone = (modelMatrix * sp).xyz;` : 'vStone = position;'}${ao ? 'vAo = aAo;' : ''}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec2 uStone;\n${ao ? 'varying vec2 vAo;' : ''}\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sh = stoneHeight(vStone * uStone.x);
        ${ao ? `// Зерно видно только вблизи, издали они рябили бы
        vec3 gp = vStone * 120.;
        float near = 1. - smoothstep(.25, .8, length(fwidth(gp)));
        float grain = near > 0. ? (n3(gp) * .6 + n3(gp * 2.3) * .4 - .5) * near : 0.;
        sh += grain * .07;` : ''}
        diffuseColor.rgb *= clamp(.45 + sh * 1.05, .22, 1.35);
        ${ao ? 'diffuseColor.rgb *= mix(.1, 1.12, vAo.x * vAo.x * (3. - 2. * vAo.x));\n        float worn = vAo.y * 2. - 1.;\n        diffuseColor.rgb *= 1. + .5 * max(worn, 0.) - .45 * max(-worn, 0.);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          float hx = dFdx(sh) * uStone.y, hy = dFdy(sh) * uStone.y;
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 bent = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
          // Грань меньше пикселя: рельеф не считаем, иначе вылетают белые точки
          float size = dot(bent, bent);
          if (abs(det) > 1e-12 && size > 1e-24) normal = bent / sqrt(size);
        }`)
      // Камень сам не светится. Одна бракованная точка на ребре иначе раздувается свечением во вспышку.
      .replace('#include <opaque_fragment>', `
        if (!(dot(outgoingLight, vec3(1.)) < 1e4)) outgoingLight = diffuseColor.rgb * .3;
        outgoingLight = clamp(outgoingLight, 0., .85);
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
  m.customProgramCacheKey = () => `stone${world}${ao}`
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

export const runeMaterial = (color: THREE.ColorRepresentation, map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({color, map})

/** Та же лента, но без тёмной подложки: знаки висят в воздухе. */
export const ghostRuneMaterial = (color: THREE.ColorRepresentation, map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({color, map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false})
