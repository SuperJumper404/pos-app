const assert = require('node:assert/strict')
const { createHmac } = require('node:crypto')
const { test } = require('node:test')
const { createPairing, watchScale } = require('../helpers/scaleConnection')
const { weighedAmount, weighedCartLine, weightLabel } = require('../helpers/weightedProduct')
const { buildCheckoutItems, mergeConfiguredCartLine, buildCheckoutPayloadSignature, applyServerQuoteToCart } = require('../helpers/customizations')
const { buildCashierCloudXml, buildCashierReceiptPayload, buildCashierTicketData } = require('../helpers/cashierReceipt')
const { buildOrderTicketCloudXml } = require('../helpers/orderTicket')

const secret = 'a1'.repeat(32)
const sign = message => createHmac('sha256', secret).update(message).digest('hex')
const product = { id: 8, name: 'Salade', price: '19.99', sale_unit: 'kg' }

test('only a signed single capture lasts 15 seconds, reweighing invalidates the previous reading', async (t) => {
  const pairing = await createPairing('127.0.0.1', secret)
  let socket, proof, state
  let clock = 0
  class Socket {
    constructor () { socket = this; this.readyState = 1 }
    send (text) { proof = JSON.parse(text) }
    close () { this.readyState = 3 }
  }
  const client = watchScale(pairing, (value) => { state = value }, Socket, () => clock)
  t.after(() => client.close())
  const emit = data => socket.onmessage({ data: JSON.stringify(data) })
  const nonce = 'b'.repeat(64)
  const capture = async (weight, stable, signed = true) => {
    await emit({ event: 'scale.challenge', nonce })
    assert.equal(proof.capture, true)
    const body = [nonce, proof.clientNonce, 1, weight, Number(stable)]
    if (signed) body.push('capture')
    await emit({ event: 'scale.weight', seq: 1, scaleId: 'balance-1', connected: true,
      stable, weightGrams: weight, capture: true, signature: sign(body.join(':')) })
  }
  await capture(336, true)
  clock = 5000
  assert.equal(client.grams(), 336)
  assert.equal(state.capture, true)
  const old = socket
  client.reweigh()
  assert.equal(old.readyState, 3)
  assert.equal(client.grams(), null)
  await capture(6, false)
  assert.equal(client.grams(), null)
  assert.match(state.message, /40 g/)
  client.reweigh()
  await capture(500, true)
  clock += 15000
  assert.equal(client.grams(), null)
  client.reweigh()
  await capture(500, true, false)
  assert.equal(client.grams(), null)
  assert.match(state.message, /non vérifiable/)
})

test('round to cents per weighing, reject invalid values and preserve ordinary unit pricing', () => {
  assert.equal(weighedAmount(1.01, 500), 0.51)
  assert.equal(weighedAmount(20, 350), 7)
  assert.equal(weighedAmount('2,15', 15000), 32.25)
  for (const grams of [0, -2, 1.1, 15001, undefined, '120']) assert.equal(weighedCartLine(product, grams), null)
  assert.equal(weighedCartLine({ ...product, sale_unit: 'unit' }, 100), null)
  const first = weighedCartLine(product, 350)
  const second = weighedCartLine(product, 500)
  const unit = { id: 3, name: 'Thé', qty: 1, price: 2, subtotal: 2 }
  const lines = [first, second, first, unit, unit].reduce(mergeConfiguredCartLine, [])
  assert.deepEqual(lines.map(l => [l.qty, l.subtotal]), [[1, 7], [1, 10], [1, 7], [2, 4]])
  assert.deepEqual(buildCheckoutItems(lines)[0], {
    product_id: 8, quantity: 1, selected_product_step_choice_ids: [], weight_grams: 350,
  })
  assert.equal('weight_grams' in buildCheckoutItems(lines)[3], false)
  const signature = dataCart => buildCheckoutPayloadSignature({ dataCart })
  assert.notEqual(signature([first]), signature([second]))
  assert.equal(signature([first, second]), signature([second, first]))
  const repriced = applyServerQuoteToCart(lines, { items: [
    { product_id: 8, weight_grams: 500, price_per_kg: 12, unit_price: 6 },
    { product_id: 8, weight_grams: 350, price_per_kg: 12, unit_price: 4.2 },
  ] })
  assert.deepEqual(repriced.map(item => item.subtotal), [4.2, 6, 4.2, 4])
  assert.equal(weightLabel(repriced[0]), '350 g x 12,00 €/kg')
})

test('receipts preserve historical grams and rate', () => {
  const details = [{ name: 'Salade', qty: 1, total: 7, weight_grams: 350, price_per_kg: '20.00' }]
  const payload = buildCashierReceiptPayload({ order: { id: 1 }, details, shopInfo: {} })
  for (const text of [buildCashierCloudXml(payload), JSON.stringify(buildCashierTicketData(payload)), buildOrderTicketCloudXml(payload)]) {
    assert.match(text, /350 g x 20,00 EUR\/kg/)
  }
})

test('reject a non-local address, invalid key or unverified reading', async (t) => {
  for (const host of ['8.8.8.8', '127.0.0.1:99', '192.168.1.1/path', '169.254.0.1']) {
    await assert.rejects(createPairing(host, secret))
  }
  await assert.rejects(createPairing('127.0.0.1', 'weak'))
  const pairing = await createPairing('192.168.1.50', secret)
  assert.equal(pairing.key.extractable, false)
  let socket, proof, state
  let clock = 0
  class Socket {
    constructor(url) {
      assert.equal(url, 'ws://192.168.1.50:8989/ws')
      socket = this
      this.readyState = 1
    }

    send(text) { proof = JSON.parse(text) }
    close() { this.readyState = 3 }
  }
  const connection = watchScale(pairing, (value) => { state = value }, Socket, () => clock)
  t.after(() => connection.close())
  const emit = data => socket.onmessage({ data: JSON.stringify(data) })
  const nonce = 'b'.repeat(64)
  await emit({ event: 'scale.challenge', nonce })
  const session = nonce + ':' + proof.clientNonce
  assert.equal(proof.proof, sign(session))
  assert.equal(proof.action, 'scale.subscribe')
  const weigh = (seq, stable, weightGrams, signature) => emit({
    event: 'scale.weight', seq, scaleId: 'balance-1', connected: true, stable, weightGrams,
    signature: signature || sign([session, seq, weightGrams, Number(stable)].join(':')),
  })
  await weigh(1, true, 0)
  assert.equal(connection.grams(), null)
  await weigh(2, false, 300)
  assert.equal(connection.grams(), null)
  await weigh(3, true, 350)
  assert.equal(connection.grams(), 350)
  clock += 3000
  assert.equal(connection.grams(), null)
  await weigh(4, true, 360)
  assert.equal(connection.grams(), 360)
  await emit({ event: 'scale.status', connected: false })
  assert.equal(connection.grams(), null)
  await weigh(5, true, 450, '1'.repeat(64))
  assert.equal(connection.grams(), null)
  assert.match(state.message, /non vérifiable/)
  assert.equal(socket.readyState, 3)
})
