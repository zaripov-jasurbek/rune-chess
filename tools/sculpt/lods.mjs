// node tools/sculpt/lods.mjs   ->  дописывает в лёгкие файлы *-far.bin три упрощённых списка треугольников:
// для мелкой фигуры на экране, для тени и для слабых телефонов. Вершины у всех общие, поэтому файл почти не растёт.
import {readFileSync, writeFileSync} from 'node:fs'
import {MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])

/** Хвост файла: [индексов, байт] для мелкой копии, тени и слабых телефонов, затем все сжатые списки */
export const addLods = name => {
  const url = new URL(`../../public/figures/${name}-far.bin`, import.meta.url)
  const src = new Uint8Array(readFileSync(url))
  const [n, m, va, ib] = new Uint32Array(src.buffer, 0, 4)
  const f = new Float32Array(src.buffer, 16, 6)
  const raw = new Uint8Array(n * 12), list = new Uint8Array(m * 4)
  MeshoptDecoder.decodeVertexBuffer(raw, n, 12, src.subarray(40, 40 + va))
  MeshoptDecoder.decodeIndexBuffer(list, m, 4, src.subarray(40 + va, 40 + va + ib))
  const v = new DataView(raw.buffer), idx = new Uint32Array(list.buffer)
  const pos = new Float32Array(n * 3), look = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      pos[i * 3 + c] = f[c] + ((v.getUint16(i * 12 + c * 2, true) & 16383) / 16383) * (f[c + 3] - f[c])
      look[i * 4 + c] = v.getInt8(i * 12 + 6 + c) / 127
    }
    look[i * 4 + 3] = (v.getUint16(i * 12, true) >> 14) / 3
  }
  // Ладье мелкая копия не нужна: без частых треугольников пропадает плитка на площадке
  const pawn = name === 'p'
  const cut = (triangles, weight, error) => MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, look, 4, [weight, weight, weight, weight], null, triangles * 3, error, [])[0]
  const parts = [name === 'r' ? [] : cut(pawn ? 5500 : 13000, 0.35, 1), cut(pawn ? 1500 : 3000, 0, 0.02), cut(pawn ? 2800 : name === 'r' ? 7000 : 5000, 0.35, 1)].map(l => {
    const near = new Uint32Array(l)
    return {count: near.length, data: MeshoptEncoder.encodeIndexBuffer(new Uint8Array(near.buffer), near.length, 4)}
  })
  const head = Buffer.from(new Uint32Array(parts.flatMap(p => [p.count, p.data.length])).buffer)
  writeFileSync(url, Buffer.concat([src.subarray(0, 40 + va + ib), head, ...parts.map(p => p.data)]))
  console.log(name, `${m / 3} -> мелкая ${parts[0].count / 3 || 'нет'}, тень ${parts[1].count / 3}, слабый телефон ${parts[2].count / 3}`)
}
if (process.argv[1]?.endsWith('lods.mjs')) for (const name of ['p', 'n', 'b', 'r', 'q', 'k']) addLods(name)
