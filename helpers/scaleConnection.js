const { isLocalPrinterIp } = require('./smartPrint')
const { validGrams } = require('./weightedProduct')

const SCALE_ID = 'balance-1'
const FRESH_MS = 2500
const CAPTURE_MS = 6000
const FOLLOW_MS = 450
let idleLink

// Keep only the transport between consecutive items. Never cache a weight or a pairing key.
function park(link) {
  idleLink?.socket.close()
  idleLink = link
  const { socket } = link
  socket.onmessage = socket.onopen = null
  const timeout = setTimeout(() => socket.close(), CAPTURE_MS)
  socket.onclose = () => {
    clearTimeout(timeout)
    if (idleLink === link) idleLink = null
  }
  link.cancel = () => clearTimeout(timeout)
}
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
const utf8 = text => new TextEncoder().encode(text)
const validHex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const validHost = host => host === '127.0.0.1' || (typeof host === 'string' && host === host.trim() && isLocalPrinterIp(host))

async function createPairing(host, secret) {
  if (!validHost(host) || !validHex(secret)) throw new Error('Vérifiez l’adresse IP locale et la clé SmartPrint de 64 caractères.')
  if (!globalThis.crypto?.subtle) throw new Error('Ouvrez SmartEat en HTTPS ou sur localhost.')
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  return { host, key }
}

// Keep a non-exportable key on this till. Never send it to the shop API or Vuex.
function scalePairing(shopId, value) {
  if (!Number.isSafeInteger(Number(shopId)) || Number(shopId) < 1) return Promise.reject(new Error('Établissement inconnu.'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('smarteat-scale', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pairings')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction('pairings', value === undefined ? 'readonly' : 'readwrite')
        const store = tx.objectStore('pairings')
        const id = Number(shopId)
        const operation = value === undefined ? store.get(id) : value === null ? store.delete(id) : store.put(value, id)
        tx.oncomplete = () => resolve(value === undefined ? operation.result : value)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

function watchScale({ host, key, shopId, follow = false }, update, Socket = WebSocket, now = Date.now) {
  let socket, deadline, expiry, reading, link, repeat, timer
  let until = 0
  let waiting = false
  let version = 0
  let stopped = false
  const clear = (message, testUrl) => {
    clearTimeout(expiry)
    clearTimeout(timer)
    waiting = false
    reading = null
    update(testUrl ? { message, testUrl } : { message })
  }
  function disconnect() {
    clearTimeout(deadline)
    clearTimeout(timer)
    repeat = null
    const previous = socket
    socket = null
    if (previous) previous.close()
  }
  function networkFailure(message) {
    disconnect()
    clear(message, `http://${host}:8989/test`)
  }
  function connect() {
    if (stopped) return
    clear('Connexion à SmartPrint…')
    if (!validHost(host) || !key || !globalThis.crypto?.subtle) {
      clear('Vérifiez la configuration de la balance et la connexion HTTPS.')
      return
    }
    let ws
    try {
      if (shopId && idleLink?.shopId === shopId && idleLink.host === host && idleLink.socket.readyState === 1) {
        link = idleLink
        idleLink = null
        link.cancel()
      } else {
        link = { socket: new Socket(`ws://${host}:8989/ws`), host, shopId, turn: 0 }
      }
      ws = socket = link.socket
      waiting = true
    } catch {
      networkFailure('Connexion refusée par le navigateur. Vérifiez l’autorisation d’accès au réseau local.')
      return
    }
    let session
    let lastSeq = 0
    const fail = message => {
      disconnect()
      clear(message)
    }
    const request = async (automatic = false) => {
      const current = ++version
      clearTimeout(timer)
      clearTimeout(expiry)
      clearTimeout(deadline)
      waiting = true
      lastSeq = 0
      if (link.turn) {
        update({ message: 'Lecture du poids…', pending: true, automatic, weightGrams: reading?.weightGrams })
      }
      reading = null
      if (!automatic) until = now() + CAPTURE_MS
      deadline = setTimeout(() => {
        if (socket === ws) networkFailure('SmartPrint ne répond pas à la demande de pesée.')
      }, 3500)
      try {
        const clientNonce = hex(crypto.getRandomValues(new Uint8Array(16)))
        session = link.nonce + ':' + clientNonce + (link.turn ? ':' + link.turn : '')
        const proof = hex(await crypto.subtle.sign('HMAC', key, utf8(session)))
        if (socket !== ws || current !== version) return
        const action = link.turn ? 'scale.reweigh' : 'scale.subscribe'
        ws.send(JSON.stringify({ action, scaleId: SCALE_ID, clientNonce, proof, capture: true }))
      } catch {
        if (socket === ws) fail('Échec de la demande de pesée.')
      }
    }
    const schedule = () => {
      if (!follow || !repeat || now() + FOLLOW_MS >= until || globalThis.document?.hidden) return false
      timer = setTimeout(() => {
        if (socket === ws && !waiting && now() < until && !globalThis.document?.hidden) repeat(true)
      }, FOLLOW_MS)
      return true
    }
    const reuse = automatic => {
      link.turn++
      return request(automatic)
    }
    // Let the browser finish the local network permission prompt. Only a
    // deliberate retry should initiate another connection (and weighing).
    deadline = setTimeout(() => {
      if (socket === ws) networkFailure(`Aucune réponse de SmartPrint sur ${host}:8989.`)
    }, 30000)
    ws.onopen = () => {
      if (socket !== ws) return
      clearTimeout(deadline)
      deadline = setTimeout(() => {
        if (socket === ws) networkFailure('SmartPrint a ouvert la connexion mais ne répond pas à l’appairage.')
      }, 8000)
    }
    ws.onclose = ({ code }) => {
      if (socket !== ws) return
      if (code === 4403) fail('Clé refusée. Vérifiez l’appairage dans les réglages.')
      else if (session) networkFailure('Connexion à SmartPrint interrompue. La pesée a été annulée.')
      else networkFailure(`Connexion impossible à SmartPrint sur ${host}:8989.`)
    }
    ws.onmessage = async ({ data }) => {
      if (socket !== ws) return
      const current = ++version
      const received = now()
      try {
        if (typeof data !== 'string' || data.length > 4096) throw new Error('Trame incorrecte')
        const frame = JSON.parse(data)
        if (!session) {
          if (frame.event !== 'scale.challenge' || !validHex(frame.nonce)) throw new Error('Défi incorrect')
          link.nonce = frame.nonce
          if (frame.reweigh === true) repeat = reuse
          return request()
        }
        if (frame.event === 'scale.status' && frame.pending === true && waiting) return
        clearTimeout(deadline)
        clearTimeout(timer)
        if (frame.event === 'scale.error') {
          fail(frame.message || 'SmartPrint a refusé la connexion.')
          return
        }
        if (frame.event === 'scale.status') {
          if (waiting && frame.moving === true && schedule()) {
            waiting = false
            reading = null
            update({ moving: true, message: 'Stabilisation du poids…' })
            return
          }
          clear(frame.message || (frame.connected ? 'En attente du poids…' : 'Balance déconnectée.'))
          return
        }
        const { seq, stable, weightGrams, signature } = frame
        if (frame.event !== 'scale.weight' || frame.scaleId !== SCALE_ID || frame.connected !== true ||
            typeof stable !== 'boolean' || !Number.isSafeInteger(seq) || seq <= lastSeq ||
            !(weightGrams === 0 || validGrams(weightGrams)) || !validHex(signature)) throw new Error('Mesure incorrecte')
        lastSeq = seq
        const capture = frame.capture === true
        const signed = utf8(`${session}:${seq}:${weightGrams}:${stable ? 1 : 0}${capture ? ':capture' : ''}`)
        const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16))
        const authentic = await crypto.subtle.verify('HMAC', key, bytes, signed)
        if (socket !== ws || current !== version) return
        if (!authentic) throw new Error('Signature incorrecte')
        waiting = false
        clearTimeout(expiry)
        const validity = capture ? CAPTURE_MS : FRESH_MS
        const remaining = validity - (now() - received)
        const stale = () => clear(capture ? 'Pesée expirée. Appuyez sur Repeser.' : 'Mesure expirée. En attente d’un nouveau poids…')
        if (remaining <= 0) return stale()
        reading = { weightGrams, stable, received, validity, version: current }
        expiry = setTimeout(stale, remaining)
        let message = !stable ? 'Poids instable' : weightGrams ? 'Poids stable' : 'Posez le produit sur la balance.'
        if (capture) {
          if (!stable) message = 'Moins de 40 g. Ajustez la quantité puis appuyez sur Repeser.'
          else if (!weightGrams) message = 'Posez le produit puis appuyez sur Repeser.'
          else message = 'Poids relevé. Si la quantité change, appuyez sur Repeser.'
        }
        const tracking = capture && weightGrams > 0 && stable && schedule()
        if (tracking) message = 'Suivi du poids en cours'
        update({ weightGrams, stable, message, capture, tracking })
      } catch {
        if (socket === ws) fail('Mesure non vérifiable. Contrôlez la balance et l’appairage.')
      }
    }
    if (link.nonce) {
      repeat = reuse
      repeat()
    }
  }
  connect()
  return {
    reweigh() {
      if (stopped || waiting) return
      if (repeat && socket?.readyState === 1) return repeat()
      disconnect()
      connect()
    },
    grams() {
      if (!socket || socket.readyState !== 1 || !reading?.stable || reading.version !== version) return null
      const age = now() - reading.received
      return age >= 0 && age < reading.validity && validGrams(reading.weightGrams) ? reading.weightGrams : null
    },
    close(keep = false) {
      if (stopped) return
      stopped = true
      clearTimeout(expiry)
      if (keep && shopId && repeat && !waiting && socket?.readyState === 1 && reading?.stable) {
        park(link)
        socket = null
      }
      disconnect()
    },
  }
}

module.exports = { createPairing, scalePairing, watchScale }
