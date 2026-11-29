const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const { resolve } = require('node:path')
const { compileFunction } = require('node:vm')
const { qrPaymentResponse } = require('../helpers/qrCheckoutRecovery')

function autoResumeFixture() {
  const { createQrAutoResume } = require('../helpers/qrCheckoutRecovery')
  const state = { token: 'attempt', waiting: true, busy: false, online: true, visible: true, retryable: true }
  const timers = new Map()
  const calls = []
  const resume = createQrAutoResume({
    read: () => state,
    retry: async () => { calls.push(state.token) },
    setTimer: (work, delay) => { const id = Symbol(); timers.set(id, { work, delay }); return id },
    clearTimer: id => timers.delete(id),
  })
  return { state, timers, calls, resume, tick: async () => {
    const [id, timer] = timers.entries().next().value
    timers.delete(id)
    await timer.work()
    return timer.delay
  } }
}

test('QR resumes on reconnect even when the original request is still unwinding', async () => {
  const { state, resume, timers, calls, tick } = autoResumeFixture()
  state.online = false
  resume.schedule()
  assert.equal(timers.size, 0)
  state.online = true
  state.busy = true
  resume.schedule({ wake: true })
  assert.equal(timers.size, 0)
  state.busy = false
  resume.schedule()
  resume.schedule()
  assert.equal(timers.size, 1)
  assert.equal(await tick(), 0)
  assert.deepEqual(calls, ['attempt'])
  state.waiting = false
  resume.schedule()
  assert.equal(timers.size, 0)
})

test('QR recovery retries transient failures three times and drops work when the cart changes', async () => {
  const { state, resume, timers, calls, tick } = autoResumeFixture()
  state.retryable = false
  resume.schedule()
  assert.equal(timers.size, 0)
  state.retryable = true
  resume.schedule()
  const delays = [await tick(), await tick(), await tick()]
  assert.ok(delays[0] < delays[1] && delays[1] < delays[2])
  assert.equal(timers.size, 0)
  assert.equal(calls.length, 3)
  resume.schedule({ wake: true })
  assert.equal(timers.size, 1)
  state.token = 'another-cart'
  await tick()
  assert.equal(calls.length, 3)
  resume.dispose()
  assert.equal(timers.size, 0)
})

test('QR auto recovery leaves a price change or a rescanning requirement to the customer', async () => {
  const { isQrAutoRetryable } = require('../helpers/qrCheckoutRecovery')
  assert.equal(isQrAutoRetryable({ status: 503 }), true)
  assert.equal(isQrAutoRetryable({ code: 'QR_SESSION_UNAVAILABLE' }), true)
  assert.equal(isQrAutoRetryable({ status: 409, code: 'ORDER_REPRICE_REQUIRED' }), false)
  assert.equal(isQrAutoRetryable({ code: 'QR_RESCAN_REQUIRED' }), false)
  const { state, resume, timers } = autoResumeFixture()
  state.allowed = false
  resume.schedule({ wake: true, reset: true })
  assert.equal(timers.size, 0)
})

const storeFile = resolve(__dirname, '../store/cart.js')
const source = readFileSync(storeFile, 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export const /gm, 'const ')
const checkout = compileFunction(source + '\nreturn { state, actions, mutations }',
  ['EasyAccess', 'defaultMutations', 'require', 'uuidv4'])(
  () => ({}), () => ({}), createRequire(storeFile), () => '90d59318-8689-408b-9a67-c405de0cd91d'
)
const expected = { shopId: 7, servicePointId: 15 }
const decline = (status, code) => Object.assign(new Error('Requête interrompue'), {
  response: status ? { status, data: { data: { code } } } : undefined,
})

function fixture(provider, scenario) {
  const state = checkout.state()
  state.tableCheckoutScope = expected
  const cart = [{ id: 12, productid: 12, qty: 1, price: 3, subtotal: 3 }]
  state.dataCart = cart
  const rootState = { users: { user: { shopid: 7, service_point_id: 15, token: 'original-fixture',
    session_subject: 'service_point', order_source: 'table_qr' } } }
  const orders = new Map()
  const calls = []
  const renewals = []
  const axios = {
    async get(path, config) {
      assert.equal(config.qrCheckoutRequest, true)
      const token = config.headers['X-Checkout-Token']
      calls.push({ method: 'GET', token })
      const order = orders.get(token)
      if (!order) throw decline(404, 'QR_CHECKOUT_NOT_FOUND')
      if (path === '/baseurl/api/v1/mollie/payments/qr-table/17' && provider === 'mollie') {
        return { data: { success: true, data: { orderId: 17, provider, state: 'open' } } }
      }
      assert.equal(path, '/baseurl/api/v1/orders/checkout/qr-table')
      return { data: { success: true, data: { orderId: 17, orderNumber: '0042', paymentProvider: provider,
        state: provider === 'counter' ? 'accepted' : 'payment_pending' } } }
    },
    async post(path, payload, config) {
      const token = payload.client_order_token
      calls.push({ method: 'POST', token, payload, path, authorization: config?.headers?.Authorization })
      const postCount = calls.filter(call => call.method === 'POST').length
      if (scenario === 'expired' && postCount === 1) throw decline(401, 'SESSION_EXPIRED')
      if (scenario === 'before' && postCount === 1) throw decline()
      if (scenario === 'reprice-after-drop' && postCount === 1) throw decline()
      if (scenario === 'reprice-after-drop' && postCount === 2) throw decline(409, 'ORDER_REPRICE_REQUIRED')
      if (scenario === 'unavailable') throw decline(503)
      if (scenario === 'invalid') return undefined
      if (scenario === 'rejected') throw decline(422, 'INSUFFICIENT_STOCK')
      if (!orders.has(token)) orders.set(token, 17)
      if (scenario === 'after' && postCount === 1) throw decline()
      assert.equal(config.qrCheckoutRequest, true)
      return { data: { success: true, data: {
        orderId: 17, orderNumber: '0042',
        ...(provider === 'counter' && { payment_status: 'unpaid' }),
        ...(provider === 'stripe' && { clientSecret: 'fixture', publishableKey: 'fixture' }),
        ...(provider === 'mollie' && { provider: 'mollie', state: 'open' }),
      } } }
    },
  }
  const context = {
    state, rootState,
    commit: (name, value) => checkout.mutations[name](state, value),
    dispatch: (name, value) => {
      if (name === 'users/ensureTableCheckoutSession') {
        renewals.push(value)
        if (value.force) rootState.users.user.token = 'renewed-fixture'
        return Promise.resolve()
      }
      if (name.startsWith('set/')) state[name.slice(4)] = value
      if (checkout.actions[name]) return checkout.actions[name].call({ $axios: axios }, context, value)
    },
  }
  const send = () => context.dispatch('checkoutOrder', {
    dataCart: cart, total: 3, servicePointId: 15, payment: provider,
    stripe: provider !== 'counter',
    ...(provider === 'mollie' && { qrPaymentProvider: 'mollie', mollieBankMethod: 'bancontact' }),
  })
  return { state, context, send, orders, calls, renewals, cart }
}

for (const provider of ['counter', 'stripe', 'mollie']) {
  for (const scenario of ['before', 'after', 'expired']) {
    test(`${provider}: ${scenario} keeps the draft and always reuses one attempt`, async () => {
      const fixtureState = fixture(provider, scenario)
      const { state, send, orders, calls, renewals, cart } = fixtureState
      await Promise.resolve(fixtureState.context.dispatch('bindTableCheckout', expected))
      const result = await send()
      assert.equal(result.ok, true)
      assert.equal(result.data.orderId, 17)
      assert.equal(orders.size, 1)
      assert.equal(state.dataCart, cart)
      assert.equal(new Set(calls.map(call => call.token)).size, 1)
      assert.ok(state.clientOrderToken)
      const posts = calls.filter(call => call.method === 'POST')
      if (posts[1]) assert.deepEqual(posts[1].payload, posts[0].payload)
      if (scenario === 'expired') {
        assert.equal(renewals.filter(call => call.force).length, 1)
        assert.deepEqual(posts.map(call => call.authorization), ['Bearer original-fixture', 'Bearer renewed-fixture'])
      }
      if (scenario === 'after' && provider === 'counter') assert.equal(posts.length, 1)
      if (scenario !== 'expired') assert.equal(calls[1].method, 'GET')
    })
  }
}

test('an invalid or unavailable acknowledgement preserves a retryable attempt and the cart', async () => {
  for (const scenario of ['invalid', 'unavailable']) {
    const { state, context, send, calls, cart } = fixture('counter', scenario)
    await context.dispatch('bindTableCheckout', expected)
    const result = await send()
    assert.equal(result.ok, false)
    assert.equal(state.clientOrderStatus, 'uncertain')
    assert.ok(state.clientOrderToken)
    assert.equal(state.dataCart, cart)
    assert.equal(new Set(calls.map(call => call.token)).size, 1)
  }
})

test('a stock rejection keeps the cart editable and avoids a replay', async () => {
  const { state, context, send, calls, cart } = fixture('counter', 'rejected')
  await context.dispatch('bindTableCheckout', expected)
  const result = await send()
  assert.equal(result.error.code, 'INSUFFICIENT_STOCK')
  assert.equal(state.clientOrderStatus, 'prewrite_rejected')
  assert.equal(state.dataCart, cart)
  assert.equal(calls.length, 1)
})

test('a simultaneous click uses the same checkout and only a verified receipt empties that table cart', async () => {
  const { state, context, send, calls, orders, cart } = fixture('counter', 'expired')
  const first = send()
  const second = await send()
  assert.equal(second.ok, false)
  const receipt = (await first).data
  assert.equal(orders.size, 1)
  assert.equal(calls.length, 2)
  assert.equal(state.dataCart, cart)
  const token = state.clientOrderToken
  assert.equal(context.dispatch('finalizeTableCheckout', { ...receipt, token: 'wrong' }), false)
  assert.equal(state.dataCart, cart)
  assert.equal(context.dispatch('finalizeTableCheckout', { ...receipt, token }), true)
  assert.equal(state.dataCart, null)
  assert.deepEqual(state.tableCheckoutReceipt, { orderId: 17, orderNumber: '0042' })
  assert.equal(state.clientOrderToken, null)
})

test('rescanning the same table keeps its draft and scanning another never sends it there', async () => {
  const { state, context, send, cart } = fixture('stripe', 'unavailable')
  await send()
  const token = state.clientOrderToken
  await context.dispatch('bindTableCheckout', expected)
  assert.equal(state.clientOrderToken, token)
  assert.equal(state.dataCart, cart)
  await context.dispatch('bindTableCheckout', { ...expected, servicePointId: 16 })
  assert.equal(state.dataCart, null)
  assert.equal(state.clientOrderToken, null)
  await context.dispatch('bindTableCheckout', expected)
  assert.equal(state.clientOrderToken, token)
  assert.equal(state.dataCart, cart)
})

test('a missing legacy attempt can be checked without resubmitting a possibly archived order', async () => {
  const { state, context, send, calls } = fixture('counter', 'unavailable')
  await send()
  delete state.clientOrderPayload.tableCheckoutProtocol
  calls.length = 0
  const result = await context.dispatch('retryCheckout')
  assert.equal(result.error.code, 'QR_TABLE_LEGACY_UNVERIFIED')
  assert.deepEqual(calls.map(call => call.method), ['GET'])
})

test('a confirmed missing attempt can accept a new quote after a pre-write rejection', async () => {
  const { state, context, send, calls, cart } = fixture('counter', 'reprice-after-drop')
  const result = await send()
  assert.equal(result.error.code, 'ORDER_REPRICE_REQUIRED')
  assert.equal(state.clientOrderStatus, 'reprice_required')
  assert.equal(state.dataCart, cart)
  assert.deepEqual(calls.map(call => call.method), ['POST', 'GET', 'POST'])
  const original = state.clientOrderToken
  const retried = await context.dispatch('checkoutOrder', {
    dataCart: cart, total: 4, servicePointId: 15, payment: 'counter', stripe: false, repriceConfirmation: true,
  })
  assert.equal(retried.ok, true)
  assert.equal(calls.at(-1).token, original)
})

test('payment status cannot accept the wrong order or an unsuccessful server response', () => {
  const status = { data: { success: true, data: { orderId: 17, provider: 'mollie', state: 'paid' } } }
  assert.equal(qrPaymentResponse(status, 17, ['paid'], 'mollie').state, 'paid')
  assert.throws(() => qrPaymentResponse(status, 18, ['paid'], 'mollie'), { code: 'CHECKOUT_ACKNOWLEDGEMENT_MISSING' })
  status.data.success = false
  assert.throws(() => qrPaymentResponse(status, 17, ['paid'], 'mollie'), { code: 'CHECKOUT_ACKNOWLEDGEMENT_MISSING' })
})

test('a failure loading the order history keeps the last verified list', async () => {
  const filename = resolve(__dirname, '../store/orders.js')
  const source = readFileSync(filename, 'utf8').replace(/^import .*$/gm, '').replace(/^export const /gm, 'const ')
  const { actions } = compileFunction(source + '\nreturn { actions }', ['EasyAccess', 'defaultMutations', 'require'])(
    () => ({}), () => ({}), createRequire(filename)
  )
  const history = {}
  const rootState = { users: { user: { shopid: 7, service_point_id: 15, token: 'fixture',
    session_subject: 'service_point', order_source: 'table_qr' } } }
  const context = {
    rootState,
    dispatch: (type, value) => { if (type.startsWith('set/')) history[type.slice(4)] = value },
  }
  const axios = { get: async () => ({ data: { success: true, data: [{ id: 17 }] } }) }
  const refresh = () => actions.getOrdersByUserId.call({ $axios: axios }, context, { servicePointId: 15 })
  assert.equal(await refresh(), true)
  assert.deepEqual(history.dataOrdersByUserId, [{ id: 17 }])
  axios.get = async () => { throw decline(503) }
  assert.equal(await refresh(), false)
  assert.deepEqual(history.dataOrdersByUserId, [{ id: 17 }])
  axios.get = async () => ({ data: { success: true, data: [] } })
  assert.equal(await refresh(), true)
  assert.deepEqual(history.dataOrdersByUserId, [])
})
