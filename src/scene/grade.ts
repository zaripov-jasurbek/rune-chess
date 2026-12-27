import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'

/** Последний шаг кадра: тени уходят в холодный синий, свет в тёплый, углы чуть темнее */
export class Grade extends OutputPass {
  constructor() {
    super()
    const end = this.material.fragmentShader.lastIndexOf('}')
    this.material.fragmentShader = `${this.material.fragmentShader.slice(0, end)}
      {
        vec3 c = gl_FragColor.rgb;
        float light = dot(c, vec3(.299, .587, .114));
        c += mix(vec3(-.008, .0, .016), vec3(.018, .006, -.014), smoothstep(.12, .75, light)) * smoothstep(0., .12, light);
        c = mix(c, c * c * (3. - 2. * c), .14); // мягкая прибавка контраста
        vec2 d = vUv - .5;
        gl_FragColor.rgb = c * (1. - .42 * smoothstep(.16, .5, dot(d, d)));
      }
    }`
  }
}
