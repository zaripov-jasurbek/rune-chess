// node tools/sculpt/build.mjs king [шаг]   ->  public/figures/k.bin
import {writeFileSync} from 'node:fs'
import {build, encode} from './mesh.mjs'

const [name, step = '0.026'] = process.argv.slice(2)
const fig = (await import(`./${name}.mjs`)).default
const mesh = await build(name, {lo: fig.lo, hi: fig.hi, triangles: fig.triangles, h: Number(step)})
const file = encode(mesh)
writeFileSync(new URL(`../../public/figures/${fig.name}.bin`, import.meta.url), file)
console.log(name, mesh.info, `${(file.length / 1024) | 0} КБ`)
