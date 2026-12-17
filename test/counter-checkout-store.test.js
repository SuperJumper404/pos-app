const assert = require('assert')
const fs = require('fs')
const path = require('path')
const { compileFunction } = require('node:vm')
const { transformSync } = require('@babel/core')
const { test } = require('node:test')

const root = path.resolve(__dirname, '..')
const cartStoreSource = fs.readFileSync(path.join(root, 'store', 'cart.js'), 'utf8')
const packageJson = require('../package.json')

assert.match(
  cartStoreSource,
  /buildCounterPayBeforePayment/,
  'cart store must use the shared counter pay-before helper'
)
assert.match(
  cartStoreSource,
  /checkoutCounterPayBefore\(\{ dispatch \}, params = \{\}\)[\s\S]*dispatch\('checkoutOrder', \{[\s\S]*payment: buildCounterPayBeforePayment\(params\.payment\),[\s\S]*stripe: false/,
  'checkoutCounterPayBefore must submit through checkoutOrder with a paid counter payment mode'
)
assert.match(
  packageJson.scripts.test,
  /test\/counter-checkout-store\.test\.js/,
  'npm test must include the counter checkout store test'
)

console.log('counter checkout store tests passed')

test('held checkout replays its original body for the same cashier and skips the order-sent side effects', async () => {
  const module = { exports: {} }
  const code = transformSync(cartStoreSource, {
    babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code
  compileFunction(code, ['module', 'exports', 'require', 'localStorage'])(module, module.exports,
    name => require(name.startsWith('@/') ? path.resolve(root, name.slice(2))
      : name.startsWith('.') ? path.resolve(root, 'store', name) : name),
    { getItem: key => key === 'token' ? 'cashier-token' : null, setItem() {} })
  const { state: createState, actions } = module.exports
  const state = createState()
  const user = { id: 8, shopid: 2, access: 0, session_subject: 'staff' }
  const rootState = { users: { user } }
  const effects = []
  const requests = []
  const transport = {
    $axios: {
      async post(url, body) {
        requests.push({ url, body: JSON.parse(JSON.stringify(body)) })
        if (requests.length === 1) throw new Error('Lost HTTP response')
        return { data: { data: { orderId: 7, orderNumber: 'A7' } } }
      },
    },
  }
  const context = {
    state, rootState,
    dispatch(name, payload) {
      if (name.startsWith('set/')) state[name.slice(4)] = payload
      else if (name === 'checkoutOrder') return actions.checkoutOrder.call(transport, context, payload)
      else effects.push([name, payload])
    },
    commit: (...args) => effects.push(args),
  }
  const params = {
    payment: 'counter_split_prepaid', total: 25, servicePointId: 1, dataCart: [{ id: 4, qty: 1 }],
    isTakeaway: true, requestedReadyTime: '19:30',
  }
  const first = await actions.checkoutOrder.call(transport, context, params)
  assert.equal(first.ok, false)
  assert.equal(state.clientOrderStatus, 'uncertain')
  assert.equal(state.clientOrderPayload.expressPrepaymentScope, '2:8')
  assert.equal(requests[0].body.payment_mode, 'counter_split_prepaid')
  assert.equal(requests[0].body.requested_ready_time, '19:30')
  const { buildCheckoutIntentSignature } = require('../helpers/counterCheckout')
  assert.notEqual(buildCheckoutIntentSignature(params),
    buildCheckoutIntentSignature({ ...params, requestedReadyTime: '19:45' }))
  assert.ok(!Object.hasOwn(requests[0].body, 'payment'))
  rootState.users.user = { ...user, id: 9 }
  assert.equal((await actions.retryCheckout(context)).ok, false)
  assert.equal(requests.length, 1)
  rootState.users.user = user
  assert.equal((await actions.retryCheckout(context)).data.orderId, 7)
  assert.deepEqual(requests[1], requests[0])
  assert.equal(state.clientOrderStatus, 'idle')
  assert.deepEqual(effects, [])

  const post = transport.$axios.post
  let responseCode = null
  transport.$axios.post = async (url, body) => {
    await post(url, body)
    if (!responseCode) throw new Error('Lost HTTP response')
    const message = 'Cette commande est déjà encaissée et clôturée.'
    throw Object.assign(new Error(message), { response: { status: 409, data: { data: { code: responseCode }, message } } })
  }
  assert.equal((await actions.checkoutOrder.call(transport, context, params)).ok, false)
  responseCode = 'IDEMPOTENCY_KEY_REUSED'
  assert.equal((await actions.retryCheckout(context)).ok, false)
  assert.equal(state.clientOrderStatus, 'uncertain')
  responseCode = 'COUNTER_CHECKOUT_CLOSED'
  const closed = await actions.retryCheckout(context)
  assert.equal(closed.ok, true)
  assert.equal(closed.data.checkoutClosed, true)
  assert.equal(state.clientOrderToken, null)
  assert.equal(state.clientOrderStatus, 'idle')
  assert.deepEqual(requests.at(-1), requests[2])
  assert.deepEqual(effects, [])
})
