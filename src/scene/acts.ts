import type {PieceSymbol} from 'chess.js'

/** Поза статуи в один миг. Углы в радианах, нули это покой. */
export type Pose = {
  x: number; y: number; z: number
  yaw: number
  /** Наклон всей статуи с постаментом: вперёд и вправо */
  pitch: number; roll: number
  /** Постамент стоит, гнётся тело: наклон вперёд, поворот плеч, подъём руки с оружием */
  lean: number; twist: number; arm: number
  glow: number
}
export type Point = readonly [x: number, z: number]
export type Cue = 'step' | 'slam' | 'hit'
export type Act = {
  /** Длительность в секундах */
  time: number
  pose: (t: number) => Pose
  /** Что делает жертва до удара. guard: от 0 до 1, повернулась к врагу и закрылась */
  victim?: (t: number) => {y: number; lean: number; shiver: number; glow: number; guard: number; sway: number}
  /** Когда клинок летит к цели: за ним тянется след */
  swing?: readonly [from: number, hit: number]
  /** Колдовство: сгусток света в точке sparks и кольцо при ударе */
  magic?: boolean
  /** Разовые события: шаг поднимает пыль, на 'hit' жертва раскалывается */
  cues: readonly {at: number; cue: Cue}[]
  /** Откуда в этот миг летят искры и насколько густо */
  sparks?: (t: number) => readonly [x: number, y: number, z: number, count: number] | null
  /** Скользит по камню: за статуей тянется пыль */
  grinds?: boolean
  /** Куда и как сильно летят обломки */
  force?: {x: number; z: number; up: number}
}

type Key = readonly [t: number, v: number, kind?: 'rush' | 'brake']
const TAU = Math.PI * 2

/** Плавная кривая по точкам. rush разгоняется к точке (удар), brake тормозит. */
export const track = (...keys: Key[]) => (t: number) => {
  let i = 0
  while (i < keys.length && t >= keys[i]![0]) i++
  if (i === 0) return keys[0]![1]
  if (i === keys.length) return keys[i - 1]![1]
  const [t0, v0] = keys[i - 1]!
  const [t1, v1, kind] = keys[i]!
  const k = (t - t0) / (t1 - t0)
  return v0 + (v1 - v0) * (kind === 'rush' ? k * k * k : kind === 'brake' ? 1 - (1 - k) ** 3 : k * k * (3 - 2 * k))
}

/** Кратчайший поворот от a к b, от -π до π */
export const turnTo = (a: number, b: number) => {
  const d = (((b - a) % TAU) + TAU) % TAU
  return d > Math.PI ? d - TAU : d
}
/** Угол, при котором статуя смотрит вдоль (dx, dz): без поворота она смотрит в -z */
export const heading = (dx: number, dz: number) => Math.atan2(-dx, -dz)

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const still = {pitch: 0, roll: 0, lean: 0, twist: 0, arm: 0, glow: 1}

export type Walk = {
  type: PieceSymbol
  from: Point
  to: Point
  /** Высота в начале: выбранная фигура уже приподнята */
  y0: number
  /** Куда смотрит сторона (0 или π) и угол статуи в покое */
  face: number
  rest: number
  /** Обход дугой вбок (рокировка: ладья и король расходятся) */
  bow?: number
}
/** Рокировка: ладья идёт в ногу с королём, иначе они столкнутся на полпути */
const CASTLE = 1.14

/** Обычный ход: у каждой фигуры своя походка. */
export const walk = ({type, from: [x0, z0], to: [x1, z1], y0, face, rest, bow = 0}: Walk): Act => {
  const dx = x1 - x0
  const dz = z1 - z0
  const dist = Math.hypot(dx, dz)
  const go = heading(dx, dz)
  const drop = track([0, y0], [0.18, 0])
  // Назад статуя пятится, не поворачиваясь спиной к врагу
  const back = type !== 'n' && Math.abs(turnTo(face, go)) > 1.8
  const turn = back ? 0 : turnTo(rest, go)
  const s = back ? -1 : 1
  const at = (k: number) => {
    const side = Math.min(1, Math.sin(Math.PI * k) * 1.8) * bow
    return {x: lerp(x0, x1, k), z: lerp(z0, z1, k) + side}
  }
  const glowOver = (time: number) => track([0, 1.8], [time * 0.5, 2.6], [time, 1])

  if (type === 'n') {
    // Конь приседает, взвивается на дыбы, перелетает через фигуры и бьёт копытами в плиту
    const [a, b, time] = [0.22, 0.86, 1.16]
    const run = track([a, 0], [b, 1])
    const yaw = track([0, 0], [a, turn], [b - 0.1, turn], [time, 0])
    const pitch = track([0, 0], [a * 0.8, 0.1], [a + 0.16, -0.42], [a + 0.42, 0], [b, 0.26], [time, 0])
    const lean = track([b - 0.04, 0], [b + 0.08, 0.12], [time, 0])
    const glow = glowOver(time)
    return {
      time, cues: [{at: a, cue: 'step'}, {at: b, cue: 'slam'}],
      pose: t => {
        const k = Math.min(1, Math.max(0, (t - a) / (b - a)))
        return {...still, ...at(run(t)), y: drop(t) + 4 * k * (1 - k) * 1.7, yaw: rest + yaw(t), pitch: pitch(t), lean: lean(t), glow: glow(t)}
      }
    }
  }

  if (type === 'p' || type === 'k') {
    // Пешка и король шагают: камень переваливается с края на край
    const steps = Math.max(2, Math.round(dist * (type === 'p' ? 2 : 1.6)))
    const pace = type === 'p' ? 0.24 : 0.34
    const time = steps * pace + 0.12
    const [tilt, hop] = type === 'p' ? [0.1, 0.09] : [0.075, 0.05]
    const yaw = track([0, 0], [0.2, turn], [time - 0.22, turn], [time, 0])
    const glow = glowOver(time)
    return {
      time,
      cues: Array.from({length: steps}, (_, i) => ({at: (i + 1) * pace, cue: i === steps - 1 ? 'slam' as const : 'step' as const})),
      pose: t => {
        const n = Math.min(steps - 1e-6, t / pace)
        const i = Math.floor(n)
        const f = n - i
        const swing = t < steps * pace ? Math.sin(Math.PI * f) : 0
        return {
          ...still, ...at(Math.min(1, (i + f * f * (3 - 2 * f)) / steps)), y: drop(t) + swing * hop, yaw: rest + yaw(t),
          roll: swing * tilt * (i % 2 ? 1 : -1), pitch: s * swing * 0.04, twist: swing * 0.14 * (i % 2 ? 1 : -1), glow: glow(t)
        }
      }
    }
  }

  if (type === 'r') {
    // Башня тяжело трогается, скрежещет по плитам и упирается в конце
    const time = bow ? CASTLE : 0.6 + dist * 0.11
    const run = track([0.08, 0], [time - 0.1, 1])
    const pitch = track([0, 0], [0.2, -0.06 * s], [time * 0.6, 0], [time - 0.1, 0.09 * s], [time, 0])
    const yaw = track([0, 0], [0.22, turn], [time - 0.2, turn], [time, 0])
    const glow = glowOver(time)
    return {
      time, grinds: true, cues: [{at: time - 0.1, cue: 'slam'}],
      pose: t => ({
        ...still, ...at(run(t)), y: drop(t) + 0.012 * Math.abs(Math.sin(t * 47)), yaw: rest + yaw(t),
        pitch: pitch(t), roll: 0.012 * Math.sin(t * 39) * Math.sin(Math.PI * Math.min(1, t / time)), glow: glow(t)
      })
    }
  }

  // Слон и ферзь парят над плитами, ферзь на дальнем ходу делает оборот
  const time = 0.62 + dist * 0.1
  const run = track([0.06, 0], [time - 0.12, 1])
  const float = track([0, y0], [0.2, 0.22], [time - 0.25, 0.2], [time - 0.03, 0, 'rush'], [time, 0])
  const lean = track([0, 0], [time * 0.35, 0.2 * s], [time * 0.8, -0.1 * s], [time, 0])
  const whirl = type === 'q' && dist > 2.5 ? track([0.1, 0], [time - 0.1, TAU]) : () => 0
  const yaw = track([0, 0], [0.24, turn], [time - 0.26, turn], [time, 0])
  const glow = glowOver(time)
  return {
    time, cues: [{at: time - 0.03, cue: 'slam'}],
    pose: t => ({...still, ...at(run(t)), y: float(t), yaw: rest + yaw(t) + whirl(t), lean: lean(t), glow: glow(t)}),
    sparks: t => {
      const p = at(run(t))
      return t < time - 0.1 ? [p.x, 0.06, p.z, 1] : null
    }
  }
}

/** Куда упасть королю, чтобы не лечь на соседей: null, если вокруг тесно. at это клетка короля, busy говорит, занята ли точка */
export const fallWay = ([x, z]: Point, busy: (x: number, z: number) => boolean): Point | null => {
  let best: Point | null = null
  let least = Infinity
  // Сначала вбок: так падение лучше всего видно обоим игрокам
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (busy(x + dx, z + dz)) continue
    const out = Math.abs(x + dx) > 4 || Math.abs(z + dz) > 4
    const cost = (busy(x + dx * 2, z + dz * 2) ? 3 : 0) + (out ? 2 : 0) + (dx ? 0 : 0.5)
    if (cost < least) [best, least] = [[dx, dz], cost]
  }
  return least < 3 ? best : null
}

export const FALL = {snap: 0.6, land: 2.05, time: 2.75} as const
/** Гибель короля: отшатнулся, клинок сломался, качнулся и рухнул набок в сторону way */
export const fall = (at: Point, way: Point, yaw: number): {pose: (t: number) => Pose; side: number} => {
  // Падать можно на правый или на левый бок: берём тот, к которому ближе повернуться
  const [right, left] = [turnTo(yaw, Math.atan2(-way[1], way[0])), turnTo(yaw, Math.atan2(way[1], -way[0]))]
  const side = Math.abs(right) <= Math.abs(left) ? 1 : -1
  const turn = track([0.2, 0], [1.3, side > 0 ? right : left])
  const roll = track([0.5, 0], [0.95, -0.1], [1.4, 0.13], [FALL.land, 1.64, 'rush'], [FALL.land + 0.12, 1.57], [FALL.land + 0.26, 1.64])
  const lean = track([0.1, 0], [0.45, -0.22], [0.8, 0.1], [1.4, 0.3], [FALL.land, 0.1])
  const arm = track([0.1, 0], [FALL.snap, 0.5], [1.2, 0])
  const glow = track([0, 1], [0.35, 3], [FALL.snap, 1.6], [FALL.land, 0.5], [FALL.time, 0.12])
  return {
    side,
    pose: t => {
      const r = roll(t)
      const push = 0.4 * (1 - Math.cos(r)) // опирается на край постамента
      return {
        ...still, x: at[0] + way[0] * push, y: 0, z: at[1] + way[1] * push, yaw: yaw + turn(t), roll: r * side,
        lean: lean(t), twist: 0.12 * Math.sin(t * 9) * Math.max(0, 1 - t / 1.4), arm: arm(t), glow: glow(t)
      }
    }
  }
}

/** Удар до общей обработки: про защиту он ещё не знает */
type Strike = Omit<Act, 'victim'> & {victim: (t: number) => {y: number; lean: number; shiver: number; glow: number}}

/** С какого расстояния фигура бьёт */
const REACH: Record<PieceSymbol, number> = {k: 1.02, p: 0.86, r: 1.05, n: 9, b: 2.1, q: 1.8}

/** Взятие вместе с тем, что одинаково у всех: жертва поворачивается и закрывается. */
export const attack = (way: Omit<Walk, 'face' | 'bow'> & {at: Point}): Act => {
  const act = strike(way)
  const hit = act.cues.find(c => c.cue === 'hit')!.at
  const lifted = way.type === 'q' // поднятый в воздух уже не защищается, его качает
  const guard = lifted ? track([0.1, 0], [0.45, 1], [hit - 0.6, 1], [hit - 0.35, 0.3]) : track([hit - 0.75, 0], [hit - 0.25, 1])
  return {
    ...act,
    victim: t => ({...act.victim(t), guard: guard(t), sway: lifted ? 0.16 * Math.sin(t * 7) * track([hit - 0.7, 0], [hit - 0.4, 1])(t) : 0})
  }
}

/** Взятие: подойти, ударить, встать на клетку. at это клетка жертвы (на проходе она не равна to). */
const strike = ({type, from, to, y0, rest, at}: Omit<Walk, 'face' | 'bow'> & {at: Point}): Strike => {
  const [x0, z0] = from
  const dx = at[0] - x0
  const dz = at[1] - z0
  const dist = Math.hypot(dx, dz)
  const ux = dx / dist
  const uz = dz / dist
  const turn = turnTo(rest, heading(dx, dz))
  const drop = track([0, y0], [0.2, 0])
  const force = (k: number, up: number) => ({x: ux * k, z: uz * k, up})

  if (type === 'n') {
    // Прыжок сверху: секира занесена в воздухе и падает на врага вместе с конём
    const [a, b, time] = [0.42, 1.22, 1.85]
    const hit = b - 0.18 // пока копыта ещё над головой врага
    const run = track([a, 0], [b, 1])
    const yaw = track([0, 0], [0.3, turn], [b + 0.2, turn], [time, 0])
    const pitch = track([0.15, 0], [a * 0.9, 0.12], [a + 0.2, -0.5], [b - 0.25, -0.1], [b, 0.32, 'rush'], [b + 0.35, 0])
    const arm = track([0.1, 0], [a + 0.35, 1.15], [hit - 0.14, 1.3], [hit, -1.15, 'rush'], [b + 0.2, -1.05], [time, 0])
    const twist = track([a, 0], [hit - 0.14, -0.4], [hit, 0.35, 'rush'], [time, 0])
    const glow = track([0, 1.6], [b - 0.1, 3], [b + 0.3, 2], [time, 1])
    return {
      time, cues: [{at: a, cue: 'step'}, {at: hit, cue: 'hit'}, {at: b, cue: 'slam'}], force: force(1.5, 2.2), swing: [hit - 0.14, hit],
      pose: t => {
        const k = Math.min(1, Math.max(0, (t - a) / (b - a)))
        const p = run(t)
        return {
          ...still, x: lerp(x0, to[0], p), z: lerp(z0, to[1], p), y: drop(t) + 4 * k * (1 - k) * 2.1,
          yaw: rest + yaw(t), pitch: pitch(t), arm: arm(t), twist: twist(t), glow: glow(t)
        }
      },
      victim: t => ({y: 0, lean: track([0.6, 0], [hit, -0.22])(t), shiver: t > 0.7 ? 0.012 : 0, glow: 1})
    }
  }

  // Точка, откуда фигура бьёт
  const gap = Math.max(0, dist - REACH[type])
  const stand: Point = [x0 + ux * gap, z0 + uz * gap]
  const ready = 0.3 + (gap > 0.02 ? 0.16 + gap * 0.12 : 0) // дошёл и встал
  const path = (p: number, push: number) => ({
    x: (p < 1 ? lerp(x0, stand[0], p) : lerp(stand[0], to[0], p - 1)) + ux * push,
    z: (p < 1 ? lerp(z0, stand[1], p) : lerp(stand[1], to[1], p - 1)) + uz * push
  })
  const finish = (hit: number, hold: number, step = 0.5) => {
    const leave = hit + hold
    const time = leave + step
    return {
      leave, time,
      run: track([0.14, 0], [ready, 1], [leave, 1], [time - 0.05, 2]),
      yaw: track([0, 0], [0.28, turn], [leave + 0.1, turn], [time, 0])
    }
  }

  if (type === 'r') {
    // Таран: башня откатывается, дрожит от натуги и проходит врага насквозь
    const [wind, hit] = [ready + 0.5, ready + 0.68]
    const {leave, time, run, yaw} = finish(hit, 0.04, 0.55)
    const push = track([ready, 0], [wind, -0.28], [hit, 0.42, 'rush'], [leave, 0.42], [time - 0.1, 0])
    const pitch = track([ready, 0], [wind, -0.2], [hit, 0.24, 'rush'], [time - 0.2, -0.05], [time, 0])
    const glow = track([0, 1.6], [wind, 3.2], [time, 1])
    return {
      time, grinds: true, cues: [{at: hit, cue: 'hit'}, {at: time - 0.05, cue: 'slam'}], force: force(3.4, 1.5),
      pose: t => ({
        ...still, ...path(run(t), push(t)), y: drop(t), yaw: rest + yaw(t), pitch: pitch(t),
        roll: t > ready && t < wind ? 0.025 * Math.sin(t * 60) : 0, glow: glow(t)
      }),
      victim: t => ({y: 0, lean: track([ready, 0], [hit, -0.2])(t), shiver: t > ready ? 0.01 : 0, glow: 1})
    }
  }

  if (type === 'b') {
    // Слон поднимает посох, собирает огонь и выпускает его во врага
    const [wind, cast, hit] = [ready + 0.6, ready + 0.74, ready + 0.94]
    const {time, run, yaw} = finish(hit, 0.3, 0.55)
    const arm = track([ready - 0.1, 0], [wind, 0.5], [cast, -0.75, 'rush'], [hit + 0.15, -0.7], [time - 0.1, 0])
    const lean = track([ready, 0], [wind, -0.18], [cast, 0.24, 'rush'], [hit + 0.2, 0.15], [time, 0])
    const y = track([ready, 0], [wind, 0.16], [cast, 0, 'rush'])
    const glow = track([0, 1.6], [wind, 4], [hit, 2.5], [time, 1])
    const tip = {x: stand[0] + ux * 0.35 - uz * 0.2, z: stand[1] + uz * 0.35 + ux * 0.2}
    return {
      time, cues: [{at: cast, cue: 'step'}, {at: hit, cue: 'hit'}, {at: time - 0.05, cue: 'slam'}], force: force(2.6, 2.4), magic: true,
      pose: t => ({...still, ...path(run(t), 0), y: drop(t) + y(t), yaw: rest + yaw(t), arm: arm(t), lean: lean(t), glow: glow(t)}),
      victim: t => ({y: 0, lean: track([ready, 0], [hit, -0.15])(t), shiver: t > cast ? 0.03 : 0, glow: track([cast, 1], [hit, 5])(t)}),
      sparks: t => {
        if (t < ready || t > hit) return null
        if (t < cast) return [stand[0] - uz * 0.2, 1.4, stand[1] + ux * 0.2, 2]
        const k = (t - cast) / (hit - cast)
        return [lerp(tip.x, at[0], k), lerp(1.2, 0.7, k), lerp(tip.z, at[1], k), 9]
      }
    }
  }

  if (type === 'q') {
    // Ферзь воздевает руки: враг отрывается от доски, а потом его бросают о камень
    const [wind, top, hit] = [ready + 0.55, ready + 0.8, ready + 0.95]
    const {time, run, yaw} = finish(hit, 0.3, 0.55)
    const arm = track([ready - 0.1, 0], [wind, 1.5], [top, 1.6], [hit, -0.15, 'rush'], [time - 0.1, 0])
    const lean = track([ready, 0], [top, -0.2], [hit, 0.3, 'rush'], [time - 0.1, 0])
    const y = track([ready - 0.1, 0], [wind, 0.22], [top, 0.25], [hit, 0, 'rush'])
    const glow = track([0, 1.6], [top, 4.5], [hit, 3], [time, 1])
    const fly = track([ready, 0], [wind, 0.6], [top, 0.72], [hit, 0, 'rush'])
    return {
      time, cues: [{at: hit, cue: 'hit'}, {at: time - 0.05, cue: 'slam'}], force: force(0.9, 2.6), magic: true,
      pose: t => ({...still, ...path(run(t), 0), y: drop(t) + y(t), yaw: rest + yaw(t), arm: arm(t), lean: lean(t), glow: glow(t)}),
      victim: t => ({y: fly(t), lean: 0, shiver: t > ready ? 0.03 : 0, glow: track([ready, 1], [top, 4])(t)}),
      sparks: t => (t > ready && t < hit ? [at[0], fly(t) * 0.6, at[1], 2] : null)
    }
  }

  // Король рубит сверху двумя руками, пешка колет коротко и быстро
  const king = type === 'k'
  const wind = ready + (king ? 0.62 : 0.4)
  const hit = wind + (king ? 0.17 : 0.12)
  const {leave, time, run, yaw} = finish(hit, king ? 0.32 : 0.2)
  const arm = king
    ? track([ready - 0.15, 0], [wind - 0.08, 2.75], [wind, 2.8], [hit, 1.2, 'rush'], [leave, 1.05], [time - 0.05, 0])
    : track([ready - 0.15, 0], [wind, 2.0], [hit, 1.35, 'rush'], [leave, 1.3], [time - 0.05, 0])
  const lean = king
    ? track([ready - 0.1, 0], [wind, -0.24], [hit, 0.42, 'rush'], [leave, 0.36], [time - 0.1, 0])
    : track([ready - 0.1, 0], [wind, -0.2], [hit, 0.3, 'rush'], [leave, 0.25], [time - 0.1, 0])
  const twist = king ? () => 0 : track([ready - 0.1, 0], [wind, -0.55], [hit, 0.4, 'rush'], [leave, 0.35], [time - 0.1, 0])
  const push = track([ready, 0], [wind, king ? -0.06 : -0.12], [hit, king ? 0.12 : 0.22, 'rush'], [leave, 0.1], [time - 0.1, 0])
  const glow = track([0, 1.6], [wind, king ? 3.6 : 2.6], [time, 1])
  return {
    time, cues: [{at: hit, cue: 'hit'}, {at: time - 0.05, cue: 'slam'}], force: king ? force(3, 2.2) : force(2.4, 1.6), swing: [wind, hit],
    pose: t => {
      const walking = t < ready && gap > 0.02 ? Math.sin(Math.PI * Math.min(1, t / ready)) : 0
      return {
        ...still, ...path(run(t), push(t)), y: drop(t) + 0.03 * walking, yaw: rest + yaw(t),
        roll: walking * 0.05 * Math.sin(t * 18), arm: arm(t), lean: lean(t), twist: twist(t), glow: glow(t)
      }
    },
    victim: t => ({y: 0, lean: track([ready, 0], [hit, -0.2])(t), shiver: t > ready ? 0.008 : 0, glow: 1})
  }
}
