// Рецепты звуков: каждый собран из слоёв настоящих записей (откуда они, см. README.md рядом).
// Слой: [файл, {rate: скорость, меньше 1 тяжелее и ниже; g: громкость, дБ; d: задержка, с; from, dur: кусок записи, с; hp, lp: срезать низ и верх, Гц; rev: задом наперёд; drive, post: насыщение и срез верха после него}]
const all = await (await fetch('/list')).json()
const W = n => all.find(f => f.startsWith('medieval') && f.endsWith('_1_of_2/out/' + n + '.wav')) ?? all.find(f => f.startsWith('medieval') && f.endsWith('/' + n + '.wav'))
const F = n => all.find(f => f.replace(/\.(ogg|wav)$/, '').endsWith('/' + n) || f.replace(/\.(ogg|wav)$/, '').endsWith('/bfh1_' + n) || f.replace(/\.(ogg|wav)$/, '').endsWith('/sfx100v2_' + n))
const SK = 'Norse Sword Katana Blade on Blade', MN = 'Mace Norse Sword Blade', HB = 'Axe Norse Sword Haft on Blade', AS = 'Axe Spear Blade on Blade', SN = 'Sabre Norse Sword Blade on Blade'

const rubble = (k, seed) => [ // осыпь после раскола, k крупнее. Сначала густо, к концу одиночные камни
  ['rock_falling_01', {rate: 0.62 / k, g: 1, d: 0.10 + seed * 0.03, hp: 90}], ['rock_breaking_02', {rate: 0.66 / k, g: 1, d: 0.22, hp: 150, lp: 9000}],
  [['stones_02', 'rock_falling_03', 'falling_06'][seed], {rate: 0.55 / k, g: -2, d: 0.40, lp: 7000}], ['rock_falling_03', {rate: 0.48 / k, g: -3, d: 0.75, lp: 6500}],
  [['rock_falling_09', 'rock_falling_05', 'rock_falling_07'][seed], {rate: 0.5 / k, g: -5, d: 1.15, lp: 6000}], ['rock_falling_01', {rate: 0.75 / k, g: -8, d: 1.5 + seed * 0.12, lp: 6000}],
  [['rock_falling_05', 'stones_01', 'rock_falling_04'][seed], {rate: 0.6 / k, g: -11, d: 2.15, lp: 6000}]
]
const crush = (k, seed) => [
  // Толчок: низ с насыщением, его призвуки слышно и в маленьком динамике
  ['cannon_02', {rate: 0.44 / k, g: -8, lp: 300, drive: 6, post: 1100}], ['bang_03', {from: 0.068, rate: 0.62 / k, g: -1, lp: 420}], ['thunder_01', {from: 0.95, dur: 1.5, rate: 0.85 / k, g: -9, lp: 500}],
  [['cannon_01', 'cannon_04', 'bang_01'][seed], {from: [0.045, 0.012, 0.015][seed], rate: 0.72 / k, g: -3, lp: 5200}], ['hit_07', {from: 0.06, rate: 0.6 / k, g: -8, lp: 900}],
  // Треск
  ['rock_breaking_01', {rate: 0.58 / k, g: 6}], ['rock_breaking_01', {rate: 0.92 - seed * 0.09, g: 8, hp: 300}], ['hit_10', {rate: 0.62 + seed * 0.08, g: 5, hp: 500, lp: 9000}], ['rock_falling_05', {rate: 0.8 - seed * 0.07, g: 3, hp: 600}], [['hit_06', 'hit_08', 'hit_03'][seed], {rate: 0.62 / k, g: -2}],
  // Глыбы падают вдогонку
  ['hit_06', {rate: 0.52 / k, g: -4, d: 0.26 + seed * 0.03, lp: 3500}], ['item_stone_01', {from: 0.24, rate: 0.5 / k, g: -2, d: 0.47 - seed * 0.03}], ['hit_08', {rate: 0.56 / k, g: -3, d: 0.80 + seed * 0.05, lp: 3000}],
  ['falling_05', {rate: 0.55 / k, g: -8, d: 0.05, lp: 5500}], ...rubble(k, seed)
]
const S3 = ['stones_01', 'stones_02', 'stones_03'].map(n => all.find(f => f.endsWith('sfx100v2_' + n + '.ogg')))
const three = f => [0, 1, 2].map(f), two = f => [0, 1].map(f)
const exact = n => all.find(f => f.endsWith('/' + n + '.ogg')) // в разных наборах есть одинаковые короткие имена
const HOOF = {knock: exact('sfx100v2_hit_02'), body: exact('bfh1_wood_hit_03'), jingle: exact('bfh1_metal_falling_05')}
/** Удар каменного копыта: сухой стук, тело и щелчок о плиту */
const hoof = (d, g, r) => [[HOOF.knock, {from: 0.024, rate: 0.8 * r, g, d}], [HOOF.body, {rate: 0.72 * r, g: g - 2, d}], ['rock_hit_01', {rate: 0.52 * r, g: g - 7, d, lp: 6500}]]
// имя: [громкость, дБ; варианты; хвост, с]
export const recipes = {
  stepLight: [-25, three(i => [[S3[i], {rate: 0.5, g: -7, lp: 3800, dur: 0.4}], ['hit_08', {rate: 0.82 + i * 0.07, g: 0, lp: 3500}], ['rock_hit_01', {rate: 0.42 + i * 0.05, g: -7}]])],
  stepHeavy: [-21, three(i => [['hit_06', {rate: 0.66 + i * 0.05, g: 0, lp: 3500}], ['hit_02', {from: 0.05, rate: 0.85, g: -5, lp: 400}], [S3[i], {rate: 0.4, g: -9, lp: 3000, dur: 0.5}]])],
  landLight: [-21, two(i => [['hit_08', {rate: 0.72 + i * 0.08, g: 0}], ['hit_06', {rate: 0.9, g: -4, lp: 3500}], [S3[i], {rate: 0.52, g: -9, d: 0.015, lp: 5000}], ['rock_falling_05', {rate: 0.62, g: -17, d: 0.05, lp: 4500}]])],
  landMid: [-18, two(i => [['hit_06', {rate: 0.68 + i * 0.07, g: 0}], ['hit_07', {from: 0.06, rate: 0.85, g: -3, lp: 1200}], ['rock_falling_02', {rate: 0.6, g: -1}], [S3[i + 1], {rate: 0.45, g: -13, d: 0.04, lp: 4500}]])],
  landHeavy: [-15, two(i => [['hit_02', {from: 0.05, rate: 0.72, g: 0, lp: 700}], ['hit_07', {from: 0.06, rate: 0.62 + i * 0.05, g: -2}], ['item_stone_01', {from: 0.24, rate: 0.55, g: 2}], ['bang_03', {from: 0.068, rate: 0.6, g: -8, lp: 300}], ['rock_falling_01', {rate: 0.5, g: -13, d: 0.09, lp: 3500}], [S3[i], {rate: 0.4, g: -12, d: 0.03, lp: 4000}]])],
  grind: [-20, [[['scrape-1', {rate: 0.5, g: 0}], ['scrape-2', {rate: 0.55, g: -1, d: 0.9}], ['scrape-1', {rate: 0.62, g: -2, d: 2.0, from: 0.1}], ['scrape-7', {rate: 0.4, g: -13, hp: 700, lp: 4500}], ['rock_falling_03', {rate: 0.42, g: -10, d: 0.3, lp: 3500}], ['rock_falling_01', {rate: 0.45, g: -10, d: 1.5, lp: 3000}]]], 3.2],
  fly: [-27, two(i => [['air_01', {rate: 0.42 + i * 0.06, g: 0, lp: 2600, from: 0.1}], ['spell_fire_06', {rate: 0.4, g: 2, lp: 900}], ['air_02', {rate: 0.4, g: -4, d: 0.4, lp: 2000}]]), 1.9],
// Конь: толчок задними копытами, звяканье сбруи и низкий гул воздуха, потом две пары копыт о плиту
  leap: [-18, three(i => [...hoof(0, 0, 1 - i * 0.05), ...hoof(0.07 + i * 0.012, -2, 1.08 - i * 0.04), ['hit_06', {rate: 0.62 + i * 0.04, g: -3, lp: 1800}], ['scrape-1', {from: 0.3 + i * 0.1, dur: 0.14, rate: 0.6, g: -9, lp: 2200}],
    [S3[i], {rate: 0.48, g: -15, d: 0.04, lp: 4000}], ['spell_fire_07', {rate: 0.46, g: -3, d: 0.06, lp: 900}], ['chain_03', {rate: 0.42 + i * 0.03, g: -17, d: 0.10, lp: 5200}], [HOOF.jingle, {rate: 0.5, g: -21, d: 0.30, lp: 5000}]]), 0.95],
  landHoof: [-15.5, three(i => [...hoof(0, 0, 1 - i * 0.04), ...hoof(0.045 + i * 0.01, -2, 1.07), ...hoof(0.135, -1, 0.9 + i * 0.03), ...hoof(0.18 + i * 0.015, -3, 1.02), ['hit_06', {rate: 0.6 + i * 0.05, g: 1, d: 0.01}], ['hit_07', {from: 0.06, rate: 0.74, g: -3, lp: 1000}],
    ['bang_03', {from: 0.068, rate: 0.62, g: -9, lp: 280}], [S3[i], {rate: 0.46, g: -11, d: 0.05, lp: 4500}], ['rock_falling_05', {rate: 0.55, g: -13, d: 0.14, lp: 4500}], ['chain_02', {rate: 0.44, g: -16, d: 0.05, lp: 5000}]]), 1.3],
  swingLight: [-20, two(i => [['air_03', {rate: 0.72 - i * 0.1, g: 0, lp: 7000}], [['blade_01', 'blade_03'][i], {rate: 0.62, g: -13, lp: 6500}]])],
  swingHeavy: [-18, two(i => [['air_03', {rate: 0.44 + i * 0.05, g: 0, lp: 5500}], ['air_02', {rate: 0.75, g: -4, lp: 4500, dur: 0.45}], ['blade_02', {rate: 0.5, g: -14, lp: 5500}]])],
  metalLight: [-19, two(i => [[W([SK, SN][i]), {from: [1.029, 0.974][i], dur: 0.62, rate: 0.8, g: 0, lp: 8500}], [W(HB), {from: [2.61, 3.254][i], dur: 0.3, rate: 0.8, g: -3, lp: 6000}]])],
  metalHeavy: [-16, two(i => [[W(HB), {from: [1.039, 1.857][i], dur: 0.7, rate: 0.62, g: 0, lp: 6500}], [W(MN), {from: 3.658, dur: 1.4, rate: 0.6, g: -5, lp: 6500}], [W([AS, SK][i]), {from: [1.223, 14.847][i], dur: 1, rate: 0.52, g: -5, lp: 5500}]])],
  crushLight: [-10.5, three(i => crush(0.85, i)), 3],
  crushHeavy: [-8, three(i => crush(1.18, i)), 4.2],
  charge: [-19, [[['cannon_01', {rate: 0.62, g: 0, rev: 1, end: 1.3}], ['spell_fire_06', {rate: 0.55, g: 14, rev: 1, end: 1.3, lp: 5000}], ['spell_fire_05', {rate: 0.75, g: 18, end: 1.3}], ['rock_falling_03', {rate: 0.62, g: -9, rev: 1, end: 1.3, lp: 5000}]]], 1.3],
  cast: [-18, [[['spell_fire_07', {rate: 0.7, g: 16}], ['air_02', {rate: 0.62, g: -3, lp: 5000}], ['fw_06', {rate: 0.9, g: -10, lp: 1500}]]]],
  burst: [-11, two(i => [['cannon_02', {rate: 0.5, g: -12, lp: 350, drive: 5, post: 1200}], ['fw_06', {rate: 0.62 + i * 0.08, g: 0}], ['spell_fire_03', {rate: 0.7, g: 14, from: 0.25, lp: 7000}], ['cannon_02', {rate: 0.58, g: -3, lp: 1500}], ['spell_fire_06', {rate: 0.5, g: 9, d: 0.08}]]), 2.2],
  lift: [-29, three(i => [[S3[i], {rate: 0.6, g: 0, lp: 5000}], ['scrape-1', {from: 0.3 + i * 0.1, dur: 0.22, rate: 0.7, g: -2, lp: 2500}]])],
  promote: [-15, [[['rock_falling_03', {rate: 0.6, g: -4, rev: 1, end: 1.2}], ['cannon_01', {rate: 0.7, g: -4, rev: 1, end: 1.2}], ['fw_06', {rate: 0.55, g: 0, d: 1.2}], ['hit_02', {from: 0.05, rate: 0.6, g: 0, d: 1.2}], [W(MN), {from: 3.658, dur: 1.4, rate: 0.36, g: -9, d: 1.2, lp: 3500}], ['spell_fire_03', {rate: 0.6, g: 10, d: 1.15}]]], 4],
  check: [-16, [[['hit_02', {from: 0.05, rate: 0.55, g: 0}], ['bang_03', {from: 0.068, rate: 0.5, g: -3, lp: 500}], [W(MN), {from: 3.658, dur: 1.4, rate: 0.3, g: 1, lp: 3000}], [W(AS), {from: 1.223, dur: 1, rate: 0.27, g: -2, lp: 2500}], ['hit_02', {from: 0.05, rate: 0.52, g: -3, d: 0.62}], ['bang_03', {from: 0.068, rate: 0.48, g: -6, d: 0.62, lp: 500}]]], 3.6],
  won: [-13, [[['fw_06', {rate: 0.42, g: 0}], ['hit_02', {from: 0.05, rate: 0.48, g: 0}], [W(MN), {from: 3.658, dur: 1.4, rate: 0.25, g: 3, lp: 3500}], [W(SK), {from: 14.847, dur: 1.2, rate: 0.25, g: 0, lp: 3000}], ['fw_04', {rate: 0.45, g: -9, d: 0.25, lp: 2500}], ['hit_02', {from: 0.05, rate: 0.48, g: -2, d: 1.1}], ['bang_03', {from: 0.068, rate: 0.45, g: -2, d: 1.1}], [W(MN), {from: 0.595, dur: 0.5, rate: 0.25, g: 0, d: 1.1, lp: 3000}]]], 5.5],
  lost: [-14, [[['thunder_01', {from: 0.7, rate: 0.75, g: 0}], ['cannon_02', {rate: 0.45, g: -3, lp: 1200}], ['rock_falling_01', {rate: 0.45, g: -9, d: 0.7, lp: 3000}], [W(AS), {from: 1.223, dur: 1, rate: 0.2, g: -5, lp: 1800}], ['rock_breaking_02', {rate: 0.4, g: -14, d: 1.6, lp: 2500}]]], 5.5],
  draw: [-16, [[['hit_02', {from: 0.05, rate: 0.5, g: 0}], [W(MN), {from: 3.658, dur: 1.4, rate: 0.28, g: 0, lp: 2500}], ['air_01', {rate: 0.35, g: -12, lp: 1200}]]], 4]
}

const SR = 44100, dB = v => 10 ** (v / 20)
const layer = async (ctx, out, [name, o], over = {}) => {
  o = {...o, ...over}
  const file = name && (name.includes('/') ? name : F(name))
  if (!file) throw new Error('Нет записи ' + name)
  let b = await load(file)
  if (o.rev) { const r = new AudioBuffer({length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate}); for (let c = 0; c < b.numberOfChannels; c++) r.copyToChannel(b.getChannelData(c).slice().reverse(), c); b = r }
  const rate = o.rate ?? 1, from = o.from ?? 0, dur = Math.min(o.dur ?? 99, b.duration - from) / rate
  const s = ctx.createBufferSource(), g = ctx.createGain()
  s.buffer = b; s.playbackRate.value = rate
  let at = o.d ?? 0, skip = from
  if (o.end) { at = o.end - dur; if (at < 0) { skip += -at * rate; at = 0 } }
  const v = dB(o.g ?? 0), stop = at + dur - (skip - from) / rate
  g.gain.setValueAtTime(o.rev ? 0 : v, at); if (o.rev) g.gain.linearRampToValueAtTime(v, at + 0.05)
  g.gain.setValueAtTime(v, Math.max(at + 0.05, stop - 0.09)); g.gain.linearRampToValueAtTime(0, stop)
  let n = s
  for (const [k, type] of [['hp', 'highpass'], ['lp', 'lowpass']]) if (o[k]) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = o[k]; n.connect(f); n = f }
  if (o.drive) { const w = ctx.createWaveShaper(), f = ctx.createBiquadFilter(); w.curve = Float32Array.from({length: 1025}, (_, i) => Math.tanh((i / 512 - 1) * o.drive)); w.oversample = '2x'; f.type = 'lowpass'; f.frequency.value = o.post ?? 2000; n.connect(w).connect(f); n = f }
  n.connect(g).connect(out); s.start(at, skip); s.stop(stop + 0.01)
}
/** Все слои вместе, лёгкое сжатие и насыщение, затем ровно та громкость, что в рецепте */
export const mixdown = async (layers, loud, time) => {
  const ctx = new OfflineAudioContext(1, SR * 7, SR), bus = ctx.createDynamicsCompressor()
  Object.assign(bus.threshold, {value: -16}); bus.ratio.value = 3; bus.attack.value = 0.004; bus.release.value = 0.12
  bus.connect(ctx.destination)
  for (const l of layers) await layer(ctx, bus, l)
  let d = (await ctx.startRendering()).getChannelData(0)
  const lag = 264; d = d.slice(lag) // сжатие задерживает звук на 6 мс
  const w = 2205, level = x => { let m = 0; for (let i = 0; i + w < x.length; i += w >> 1) { let s = 0; for (let k = 0; k < w; k++) s += x[i + k] ** 2; m = Math.max(m, s / w) } return Math.sqrt(m) }
  for (let pass = 0; pass < 3; pass++) { const k = dB(loud) / level(d); for (let i = 0; i < d.length; i++) { const v = d[i] * k; d[i] = Math.abs(v) < 0.6 ? v : Math.sign(v) * (0.6 + 0.36 * Math.tanh((Math.abs(v) - 0.6) / 0.36)) } }
  let end = d.length - 1; while (end && Math.abs(d[end]) < 0.0012) end--
  end = Math.min(end, time ? time * SR : end); const fade = Math.min(end, 0.12 * SR)
  d = d.slice(0, end); for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return d
}
/** Зал: ветер и капли подземелья и живой огонь, края сведены для бесшовного круга */
export const hallLoop = async (time = 26, cross = 3) => {
  const ctx = new OfflineAudioContext(2, SR * (time + cross), SR)
  const play = async (f, from, g, filters) => { const s = ctx.createBufferSource(), v = ctx.createGain(); s.buffer = await load(F(f)); v.gain.value = dB(g); let n = s; for (const [t, q] of filters) { const b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = q; n.connect(b); n = b } n.connect(v).connect(ctx.destination); s.start(0, from) }
  await play('dungeon_ambient_1_0', 60, -13, [['highpass', 45], ['lowpass', 5000]])
  await play('fire', 0.2, 2, [['highpass', 330], ['highpass', 330], ['lowpass', 9000]])
  const b = await ctx.startRendering(), n = time * SR, c = cross * SR
  return [0, 1].map(k => { const d = b.getChannelData(k), o = d.slice(0, n); for (let i = 0; i < c; i++) { const t = i / c; o[i] = d[i] * Math.sin(t * Math.PI / 2) + d[n + i] * Math.cos(t * Math.PI / 2) } return o })
}
export const buildAll = async () => { const out = {}; for (const [n, [loud, vars, time]] of Object.entries(recipes)) out[n] = await Promise.all(vars.map(v => mixdown(v, loud, time))); return out }

/** AAC понимают все браузеры. Перед звуком щелчок-метка: по нему игра узнаёт, сколько тишины добавил кодировщик */
export const MARK = 0.1, LEAD = 0.4
export const encode = async (channels, bitrate) => {
  const n = channels[0].length, out = [], N = channels.length
  const enc = new AudioEncoder({output: c => { const b = new Uint8Array(c.byteLength); c.copyTo(b); out.push(b) }, error: e => { throw e }})
  enc.configure({codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: N, bitrate})
  for (let i = 0; i < n; i += 8192) {
    const m = Math.min(8192, n - i), data = new Float32Array(m * N)
    channels.forEach((d, c) => data.set(d.subarray(i, i + m), c * m))
    enc.encode(new AudioData({format: 'f32-planar', sampleRate: SR, numberOfFrames: m, numberOfChannels: N, timestamp: Math.round(i / SR * 1e6), data}))
  }
  await enc.flush()
  // Заголовок ADTS перед каждым кадром: AAC-LC, 44100 Гц
  const parts = out.map(b => { const len = b.length + 7, h = new Uint8Array(len); h.set([0xff, 0xf1, 0x50 | (N >> 2), ((N & 3) << 6) | (len >> 11), (len >> 3) & 255, ((len & 7) << 5) | 0x1f, 0xfc]); h.set(b, 7); return h })
  return new Blob(parts)
}
export const pack = (bank, hall) => {
  const index = {}, gap = 0.06 * SR; let at = LEAD * SR
  for (const [n, v] of Object.entries(bank)) index[n] = v.map(d => { const r = [Math.round(at) / SR, d.length / SR].map(x => +x.toFixed(5)); at += d.length + gap; return r })
  const all = new Float32Array(Math.ceil(at) + 4096); all[MARK * SR] = 0.95
  for (const [n, v] of Object.entries(bank)) v.forEach((d, i) => all.set(d, Math.round(index[n][i][0] * SR)))
  const p = 0.2 * SR, L = hall[0].length
  const loop = hall.map(d => { const o = new Float32Array(LEAD * SR + p + L + p + 4096); o[MARK * SR] = 0.95; o.set(d.subarray(L - p), LEAD * SR); o.set(d, LEAD * SR + p); o.set(d.subarray(0, p), LEAD * SR + p + L); return o })
  return {all, loop, index: {mark: MARK, hall: [LEAD + 0.2, L / SR], sounds: index}}
}
