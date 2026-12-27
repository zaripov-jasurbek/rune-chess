import * as THREE from 'three'

/** Что отражается в золоте и серебре: тёмный зал, тёплый свет сверху, холодный просвет сзади и четыре огня. */
export const reflections = (renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget => {
  const hall = new THREE.Scene()
  hall.background = new THREE.Color(0x1a2030)
  const lamp = (x: number, y: number, z: number, w: number, h: number, color: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide}))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    hall.add(m)
  }
  lamp(-5, 6, 2, 7, 5, 0xffdcae, 5)
  lamp(5, 5, -6, 7, 4, 0x86aaff, 3)
  lamp(1, 6, 7, 8, 3, 0xffe8cc, 2.5)
  for (const x of [-7, 7]) for (const z of [-7, 7]) lamp(x, 1, z, 1.5, 3, 0xff8a3c, 6)
  lamp(0, -5, 0, 12, 12, 0x2a2320, 1)
  const maker = new THREE.PMREMGenerator(renderer)
  const out = maker.fromScene(hall, 0.03)
  maker.dispose()
  hall.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    o.geometry.dispose()
    ;(o.material as THREE.Material).dispose()
  })
  return out
}
