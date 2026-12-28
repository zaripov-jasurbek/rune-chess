// node tools/sculpt/rig.mjs   ->  заново размечает руки с оружием в готовых файлах, без долгой лепки
import {readFileSync, writeFileSync} from 'node:fs'
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer'
import {armWeight} from './mesh.mjs'

await MeshoptDecoder.ready
await MeshoptEncoder.ready
for (const who of ['king', 'queen', 'bishop', 'knight', 'pawn']) {
  const {name, arm} = (await import(`./${who}.mjs`)).default
  for (const file of [name, `${name}-far`]) {
    const url = new URL(`../../${file.endsWith('-far') ? 'public' : 'tools'}/figures/${file}.bin`, import.meta.url)
    const src = new Uint8Array(readFileSync(url))
    const [n, m, va, ib] = new Uint32Array(src.buffer, 0, 4)
    const f = new Float32Array(src.buffer, 16, 6)
    const raw = new Uint8Array(n * 12)
    MeshoptDecoder.decodeVertexBuffer(raw, n, 12, src.subarray(40, 40 + va))
    const v = new DataView(raw.buffer)
    let moving = 0
    for (let i = 0; i < n; i++) {
      const p = [0, 1, 2].map(c => f[c] + ((v.getUint16(i * 12 + c * 2, true) & 16383) / 16383) * (f[c + 3] - f[c]))
      const w = armWeight(arm, ...p)
      v.setUint8(i * 12 + 11, w)
      if (w) moving++
    }
    const a = MeshoptEncoder.encodeVertexBuffer(raw, n, 12)
    writeFileSync(url, Buffer.concat([Buffer.from(new Uint32Array([n, m, a.length, ib]).buffer), src.subarray(16, 40), a, src.subarray(40 + va)]))
    console.log(file, `${moving} из ${n} вершин`)
  }
}
