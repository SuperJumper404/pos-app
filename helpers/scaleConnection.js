const { isLocalPrinterIp } = require('./smartPrint')
const { validGrams } = require('./weightedProduct')

const SCALE_ID = 'balance-1'
const FRESH_MS = 2500
const CAPTURE_MS = 15000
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

function watchScale({ host, key }, update, Socket = WebSocket, now = Date.now) {
  let socket, deadline, expiry, reading
  let version = 0
  let stopped = false
  const clear = (message, testUrl) => {
    clearTimeout(expiry)
    reading = null
    update(testUrl ? { message, testUrl } : { message })
  }
  function disconnect() {
    clearTimeout(deadline)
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
      ws = socket = new Socket(`ws://${host}:8989/ws`)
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
          const clientNonce = hex(crypto.getRandomValues(new Uint8Array(16)))
          session = `${frame.nonce}:${clientNonce}`
          const proof = hex(await crypto.subtle.sign('HMAC', key, utf8(session)))
          if (socket === ws) ws.send(JSON.stringify({ action: 'scale.subscribe', scaleId: SCALE_ID, clientNonce, proof, capture: true }))
          return
        }
        clearTimeout(deadline)
        if (frame.event === 'scale.error') {
          fail(frame.message || 'SmartPrint a refusé la connexion.')
          return
        }
        if (frame.event === 'scale.status') {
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
        update({ weightGrams, stable, message, capture })
      } catch {
        if (socket === ws) fail('Mesure non vérifiable. Contrôlez la balance et l’appairage.')
      }
    }
  }
  connect()
  return {
    reweigh() {
      if (stopped) return
      disconnect()
      connect()
    },
    grams() {
      if (!socket || socket.readyState !== 1 || !reading?.stable || reading.version !== version) return null
      const age = now() - reading.received
      return age >= 0 && age < reading.validity && validGrams(reading.weightGrams) ? reading.weightGrams : null
    },
    close() {
      stopped = true
      clearTimeout(expiry)
      disconnect()
    },
  }
}

module.exports = { createPairing, scalePairing, watchScale }
