// SMARTPRINT_ROOT points to a source checkout of printing-app with its dependencies installed.
const { EventEmitter, once } = require('node:events')
const { createRequire } = require('node:module')
const path = require('node:path')
const assert = require('node:assert/strict')
const test = require('node:test')
const { createPairing, watchScale } = require('../helpers/scaleConnection')
const { weighedCartLine } = require('../helpers/weightedProduct')
const { buildCheckoutItems } = require('../helpers/customizations')

const root = process.env.SMARTPRINT_ROOT
test('SmartPrint serial → WebSocket → SmartEat cart and checkout', { skip: !root, timeout: 15000 }, async (t) => {
  const agentRequire = createRequire(path.resolve(root, 'package.json'))
  const { createAgentRuntime } = agentRequire('./lib/agent/runtime')
  const { WebSocket } = agentRequire('ws')
  let port
  class FakePort extends EventEmitter {
    static list() { return Promise.resolve([{ path: 'COM30' }]) }
    open(callback) {
      port = this
      this.isOpen = true
      callback()
    }

    close(callback) {
      this.isOpen = false
      this.emit('close')
      callback()
    }

    write(bytes, callback) {
      this.requests = (this.requests || 0) + 1
      callback()
      if (bytes.toString('hex') === '0405') {
        const weight = this.requests === 1 ? '00336' : '00500'
        const frame = Buffer.from('\x0202\x1B3\x1B' + weight + '\x1B000000\x1B000000\x03')
        setImmediate(() => this.emit('data', frame))
      }
    }
  }
  const settings = new Map()
  const runtime = createAgentRuntime({
    store: { get: (name, fallback) => settings.get(name) ?? fallback, set: (name, value) => settings.set(name, value) },
    scaleSerialPort: FakePort, controlToken: 'test-only', publicHost: '127.0.0.1',
    publicPort: 0, controlPort: 0, allowInsecureControlForTests: true, discoveryIntervalMs: 0,
  })
  t.after(() => runtime.stop())
  const { publicPort } = await runtime.start()
  await runtime.control('scale:save', { enabled: true, path: 'COM30', baudRate: 9600 })
  const pairing = await createPairing('127.0.0.1', await runtime.control('scale:key'))
  let connections = 0
  class BrowserSocket extends WebSocket {
    constructor(url) {
      connections++
      super(url.replace(':8989/', ':' + publicPort + '/'), { origin: 'https://caisse.smarteat.fr' })
    }
  }
  const events = new EventEmitter()
  const ready = once(events, 'update')
  const connection = watchScale(pairing, (value) => {
    if (!value.message.startsWith('Connexion à')) events.emit('update', value)
  }, BrowserSocket)
  t.after(() => connection.close())
  await ready
  const send = async (data) => {
    const next = once(events, 'update')
    port.emit('data', Buffer.from(data))
    return (await next)[0]
  }
  assert.equal((await send('US,NT,+ 0.202kg\r\n')).stable, false)
  assert.equal(connection.grams(), null)
  port.emit('data', Buffer.from('ST,NT,+ 0.'))
  await send('350kg\r\n')
  const item = weighedCartLine({ sale_unit: 'kg', id: 27, price: '20.00' }, connection.grams())
  assert.equal(item.subtotal, 7)
  assert.equal(buildCheckoutItems([item])[0].weight_grams, 350)
  await send('invalid\r\n')
  assert.equal(connection.grams(), null)
  connection.close()

  await runtime.control('scale:save', { enabled: true, protocol: 'dialog06', path: 'COM2', baudRate: 9600 })
  const before = connections
  const first = once(events, 'capture')
  const checkout = { ...pairing, shopId: 7 }
  const dpcr = watchScale(checkout, (value) => {
    if (value.capture) events.emit('capture', value)
  }, BrowserSocket)
  t.after(() => dpcr.close())
  assert.equal((await first)[0].weightGrams, 336)
  assert.equal(dpcr.grams(), 336)
  const second = once(events, 'capture')
  dpcr.reweigh()
  dpcr.reweigh()
  assert.equal(dpcr.grams(), null)
  assert.equal((await second)[0].weightGrams, 500)
  assert.equal(dpcr.grams(), 500)
  assert.equal(port.requests, 2)
  dpcr.close(true)
  const next = once(events, 'capture')
  const another = watchScale(checkout, (value) => {
    if (value.capture) events.emit('capture', value)
  }, BrowserSocket)
  t.after(() => another.close())
  assert.equal(another.grams(), null)
  await next
  assert.equal(another.grams(), 500)
  assert.equal(port.requests, 3)
  assert.equal(connections - before, 1)
})
