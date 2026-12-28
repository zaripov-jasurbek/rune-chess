import * as THREE from 'three'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import {Grade} from './grade'

/** Свечение и цвет кадра высокой графики. Лёгкая рисует сразу на экран и этот файл не скачивает */
export class Post {
  #composer: EffectComposer
  #bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.45, 0.9)

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.#composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4}))
    for (const pass of [new RenderPass(scene, camera), this.#bloom, new Grade()]) this.#composer.addPass(pass)
  }
  resize(w: number, h: number, ratio: number) {
    this.#composer.setPixelRatio(ratio)
    this.#composer.setSize(w, h)
    this.#bloom.setSize((w * ratio) / 2, (h * ratio) / 2)
  }
  render(dt: number) {
    this.#composer.render(dt)
  }
  dispose() {
    this.#bloom.dispose()
    this.#composer.dispose()
  }
}
