import {schnorr} from '@noble/secp256k1'

/**
 * Запасной канал: короткие зашифрованные сообщения через публичные реле Nostr.
 * Реле видят только хеш комнаты и шифротекст. Тип события эфемерный
 * (20000-29999), такие реле не должны хранить.
 */
export const RELAYS = [
  'wss://relay.snort.social',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://offchain.pub'
]
const KIND = 24242

const enc = new TextEncoder()
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const sha = async (s: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))

export const roomIdOf = async (secret: string) =>
  hex(await sha(`rune-chess/room/${secret}`)).slice(0, 40)

export const makeCipher = async (secret: string) => {
  const key = await crypto.subtle.importKey(
    'raw', await sha(`rune-chess/key/${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return {
    async seal(data: unknown) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, enc.encode(JSON.stringify(data)))
      return b64(iv) + '.' + b64(new Uint8Array(body))
    },
    /** null, если сообщение подделано или повреждено */
    async open(text: string): Promise<unknown> {
      try {
        const [iv, body] = text.split('.')
        const raw = await crypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(iv!)}, key, unb64(body!))
        return JSON.parse(new TextDecoder().decode(raw))
      } catch {
        return null
      }
    }
  }
}

export class Relay {
  #sockets = new Map<string, WebSocket>()
  #retry = new Map<string, number>()
  #timers = new Set<ReturnType<typeof setTimeout>>()
  #seen = new Set<string>()
  #keys = schnorr.keygen()
  #closed = false
  #topic: string
  #cipher: Awaited<ReturnType<typeof makeCipher>>
  #onData: (data: unknown) => void
  #onOpen: () => void

  private constructor(
    topic: string, cipher: Awaited<ReturnType<typeof makeCipher>>,
    onData: (data: unknown) => void, onOpen: () => void, urls: readonly string[]
  ) {
    this.#topic = topic
    this.#cipher = cipher
    this.#onData = onData
    this.#onOpen = onOpen
    for (const url of urls) this.#connect(url)
  }

  static async open(
    secret: string, onData: (data: unknown) => void, onOpen: () => void, urls: readonly string[] = RELAYS
  ) {
    return new Relay(hex(await sha(`rune-chess/topic/${secret}`)), await makeCipher(secret), onData, onOpen, urls)
  }

  get connected() {
    return [...this.#sockets.values()].filter(s => s.readyState === WebSocket.OPEN).length
  }

  #connect(url: string) {
    if (this.#closed) return
    const ws = new WebSocket(url)
    this.#sockets.set(url, ws)
    ws.onopen = () => {
      this.#retry.delete(url)
      const since = Math.floor(Date.now() / 1000) - 60
      ws.send(JSON.stringify(['REQ', 'game', {kinds: [KIND], '#x': [this.#topic], since}]))
      this.#onOpen()
    }
    ws.onmessage = e => void this.#receive(String(e.data))
    ws.onclose = () => {
      if (this.#closed || this.#sockets.get(url) !== ws) return
      const n = this.#retry.get(url) ?? 0
      this.#retry.set(url, n + 1)
      const timer = setTimeout(() => {
        this.#timers.delete(timer)
        this.#connect(url)
      }, Math.min(2000 * 2 ** n, 60_000))
      this.#timers.add(timer)
    }
  }

  async #receive(text: string) {
    try {
      const msg = JSON.parse(text)
      if (msg[0] !== 'EVENT' || typeof msg[2]?.content !== 'string') return
      if (this.#seen.has(msg[2].id)) return // то же сообщение от другого реле
      this.#seen.add(msg[2].id)
      if (this.#seen.size > 500) this.#seen.delete(this.#seen.values().next().value!)
      const data = await this.#cipher.open(msg[2].content)
      if (data !== null && !this.#closed) this.#onData(data)
    } catch {
      // чужое или повреждённое сообщение
    }
  }

  async send(data: unknown) {
    const pubkey = hex(this.#keys.publicKey)
    const created_at = Math.floor(Date.now() / 1000)
    const tags = [['x', this.#topic]]
    const content = await this.#cipher.seal(data)
    const id = await sha(JSON.stringify([0, pubkey, created_at, KIND, tags, content]))
    const sig = hex(await schnorr.signAsync(id, this.#keys.secretKey))
    const event = JSON.stringify(['EVENT', {id: hex(id), pubkey, created_at, kind: KIND, tags, content, sig}])
    for (const ws of this.#sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(event)
  }

  close() {
    this.#closed = true
    for (const t of this.#timers) clearTimeout(t)
    for (const ws of this.#sockets.values()) ws.close()
  }
}
