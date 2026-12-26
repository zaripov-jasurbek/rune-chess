// node tools/sculpt/build.mjs king [шаг]   ->  public/figures/k.bin и лёгкая копия для доски k-far.bin
import {writeFileSync} from 'node:fs'
import {build, encode} from './mesh.mjs'

const [name, step = '0.026'] = process.argv.slice(2)
const fig = (await import(`./${name}.mjs`)).default
const FAR = 12000
const sizes = {[fig.name]: fig.triangles, [fig.name + '-far']: fig.far ?? FAR}
const meshes = await build(name, {lo: fig.lo, hi: fig.hi, counts: Object.values(sizes), h: Number(step)})
Object.keys(sizes).forEach((file, i) => {
  const data = encode(meshes[i])
  writeFileSync(new URL(`../../public/figures/${file}.bin`, import.meta.url), data)
  console.log(file, meshes[i].info, `${(data.length / 1024) | 0} КБ`)
})
