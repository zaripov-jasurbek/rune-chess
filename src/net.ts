import type {Color} from 'chess.js'
import {joinRoom} from 'trystero'
import {type End, isEnd} from './game'
import {Relay, roomIdOf} from './relay'
import {deviceId} from './store'

/** Сдача, ничья и предложения ничьей: всё в счёте ходов, как в Table */
export type Talk = {end?: End; offer?: number; declined?: number}

/** Всегда шлём партию целиком: потерянное сообщение исправит следующее. */
export type Hello = Talk & {id: string; device: string; since: number; color: Color; moves: string[]; bye?: true; again?: true}
export type Link = 'direct' | 'relay' | 'offline'

const isCount = (n: unknown) => n === undefined || (Number.isInteger(n) && (n as number) >= 0)

const isHello = (d: any): d is Hello =>
  !!d && typeof d.id === 'string' && typeof d.device === 'string' && typeof d.since === 'number' &&
  (d.color === 'w' || d.color === 'b') && (d.end === undefined || isEnd(d.end)) && isCount(d.offer) && isCount(d.declined) && Array.isArray(d.moves) &&
  d.moves.length < 2000 && d.moves.every((m: unknown) => typeof m === 'string' && /^([a-h][1-8]){2}[qrbn]?$/.test(m))

const DIRECT_BEAT = 4_000
const RELAY_BEAT = 10_000
const DIRECT_TTL = 13_000
const RELAY_TTL = 32_000

type Peer = {hello: Hello; direct: number; relay: number}
type Room = ReturnType<typeof joinRoom>

/**
 * Одна очередь на все партии: Trystero не даёт войти в комнату, пока из неё
 * не вышли, а игрок может быстро уйти в меню и вернуться в ту же партию.
 */
let gate: Promise<void> = Promise.resolve()
const enqueue = (job: () => Promise<void>) =>
  (gate = gate.then(job).catch(e => console.warn('net', e)))

const REVIVE_AFTER = 45_000

export class Net {
  readonly id = crypto.randomUUID()
  readonly since = Date.now()
  readonly device = deviceId()
  #peers = new Map<string, Peer>()
  #room: Room | null = null
  #send: ((h: Hello) => void) | null = null
  #relay: Relay | null = null
  #timers: ReturnType<typeof setInterval>[] = []
  #generation = 0
  #lastRelay = 0
  #startedAt = 0
  #hadPeer = false
  /** Ухожу в партию-реванш: друг узнает об этом из прощания */
  again = false

  constructor(
    private opts: {
      secret: string
      color: Color
      moves: () => readonly string[]
      talk: () => Talk
      onHello: (h: Hello) => void
      onAgain: () => void
      onChange: () => void
      relayOnly: boolean
    }
  ) {
    void this.restart()
    this.#timers.push(
      setInterval(() => {
        this.#sendDirect()
        this.#revive()
        opts.onChange()
      }, DIRECT_BEAT),
      setInterval(() => {
        if (this.link !== 'direct') this.#sendRelay()
      }, RELAY_BEAT)
    )
  }

  /** Полное переподключение, например после возвращения из фона. */
  restart() {
    const gen = ++this.#generation
    this.#startedAt = Date.now()
    return enqueue(() => this.#start(gen))
  }

  /** После смены Wi-Fi на мобильную сеть сокеты могут молча умереть. */
  #revive() {
    if (this.link !== 'offline') this.#hadPeer = true
    else if (this.#hadPeer && !document.hidden && Date.now() - this.#startedAt > REVIVE_AFTER) void this.restart()
  }

  async #start(gen: number) {
    await this.#stop()
    if (gen !== this.#generation) return
    const {secret} = this.opts
    const relay = await Relay.open(secret, d => this.#receive(d, 'relay'), () => {
      const now = Date.now()
      if (now - this.#lastRelay > 1500) this.#sendRelay()
    })
    if (gen !== this.#generation) return relay.close()
    this.#relay = relay
    if (this.opts.relayOnly) return
    const roomId = await roomIdOf(secret)
    if (gen !== this.#generation) return
    const room = joinRoom(
      {appId: 'rune-chess-temple/v1', password: secret, identity: 'none', relayConfig: {warnOnRelayFailure: false}},
      roomId
    )
    const action = room.makeAction<Hello>('hello')
    action.onMessage(d => this.#receive(d, 'direct'))
    this.#send = h => void Promise.resolve(action.send(h)).catch(() => {})
    room.onPeerJoin(() => this.#sendDirect())
    room.onPeerLeave(() => {
      for (const p of this.#peers.values()) p.direct = 0
      this.#sendRelay()
      this.opts.onChange()
    })
    this.#room = room
  }

  async #stop() {
    this.#relay?.close()
    this.#relay = null
    this.#send = null
    const room = this.#room
    this.#room = null
    if (room) await Promise.race([room.leave(), new Promise(r => setTimeout(r, 3000))])
  }

  #hello(): Hello {
    return {id: this.id, device: this.device, since: this.since, color: this.opts.color, moves: [...this.opts.moves()], ...this.opts.talk()}
  }
  #sendDirect() {
    if (this.#room && Object.keys(this.#room.getPeers()).length) this.#send?.(this.#hello())
  }
  #sendRelay() {
    this.#lastRelay = Date.now()
    void this.#relay?.send(this.#hello())
  }

  /** Сразу после хода. */
  push() {
    this.#sendDirect()
    if (this.link !== 'direct') this.#sendRelay()
  }

  #receive(data: unknown, via: 'direct' | 'relay') {
    if (!isHello(data) || data.id === this.id) return
    if (data.bye) {
      this.#peers.delete(data.id)
      if (data.color !== this.opts.color) {
        this.opts.onHello(data) // последний ход или сдача могли не дойти
        if (data.again) this.opts.onAgain()
      }
      this.opts.onChange()
      return
    }
    const known = this.#peers.get(data.id)
    const peer = known ?? {hello: data, direct: 0, relay: 0}
    peer.hello = data
    peer[via] = Date.now()
    this.#peers.set(data.id, peer)
    this.opts.onHello(data)
    // Новому или отставшему сопернику отвечаем сразу, не ждём пульса.
    if (!known || data.moves.length < this.opts.moves().length) {
      if (via === 'direct') this.#sendDirect()
      else this.#sendRelay()
    }
    this.opts.onChange()
  }

  #alive(p: Peer): Link {
    const now = Date.now()
    if (now - p.direct < DIRECT_TTL) return 'direct'
    return now - p.relay < RELAY_TTL ? 'relay' : 'offline'
  }

  /** Как сейчас связаны с соперником. */
  get link(): Link {
    const all = [...this.#peers.values()].filter(p => p.hello.color !== this.opts.color).map(p => this.#alive(p))
    return all.includes('direct') ? 'direct' : all.includes('relay') ? 'relay' : 'offline'
  }

  /** За мой цвет уже играет другое устройство, которое пришло раньше. */
  get seatTaken() {
    return [...this.#peers.values()].some(
      p => p.hello.color === this.opts.color && p.hello.device !== this.device && this.#alive(p) !== 'offline' &&
        (p.hello.since < this.since || (p.hello.since === this.since && p.hello.id < this.id))
    )
  }

  get relays() {
    return this.#relay?.connected ?? 0
  }

  goodbye() {
    const bye: Hello = {...this.#hello(), bye: true, ...(this.again && {again: true as const})}
    if (this.link === 'direct') this.#send?.(bye)
    void this.#relay?.send(bye)
  }

  async close() {
    this.#generation++
    this.#timers.forEach(clearInterval)
    this.goodbye()
    await enqueue(async () => {
      await new Promise(r => setTimeout(r, this.again ? 900 : 150)) // прощание, а с ним и зов на реванш, должно успеть уйти
      await this.#stop()
    })
  }
}
