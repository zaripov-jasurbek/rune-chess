// node tools/sculpt/build.mjs king [шаг]   ->  tools/figures/k.bin и лёгкая копия для доски public/figures/k-far.bin
import {writeFileSync} from 'node:fs'
import {addLods} from './lods.mjs'
import {build, encode} from './mesh.mjs'

const [name, step = '0.018'] = process.argv.slice(2)
const fig = (await import(`./${name}.mjs`)).default
const FAR = 20000
const sizes = {[fig.name]: fig.triangles, [fig.name + '-far']: fig.far ?? FAR}
const meshes = await build(name, {lo: fig.lo, hi: fig.hi, counts: Object.values(sizes), h: Number(step)})
Object.keys(sizes).forEach((file, i) => {
  const data = encode(meshes[i], fig.arm)
  writeFileSync(new URL(`../../${file.endsWith('-far') ? 'public' : 'tools'}/figures/${file}.bin`, import.meta.url), data)
  console.log(file, meshes[i].info, `${(data.length / 1024) | 0} КБ`)
})
addLods(fig.name)
