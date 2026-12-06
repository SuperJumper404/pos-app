const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { test } = require('node:test')
const { buildKioskCheckoutPayload } = require('../helpers/kioskCheckout')
const { buildCheckoutIntentSignature } = require('../helpers/counterCheckout')
const { terminalPaymentMethod } = require('../helpers/stripeTerminal')
const memberId = '00000000-0000-4000-8000-000000000001'
const selection = { memberId, cardNumber: '0001234567890123', rewardId: 'coffee', confirmed: true, expectedDiscountCents: 200, expectedPointsCost: 30, programVersion: 1, totalCents: 800 }
const params = { customer: 'Client', phone: '0612345678', servicePointId: 5, total: 10, payment: 'À encaisser', dataCart: [{ id: 21, qty: 1, price: 10 }] }

function loadComponent(relative = 'components/loyalty/LoyaltyKiosk.vue') {
  const file = path.join(__dirname, '..', relative)
  assert(fs.existsSync(file), 'the kiosk loyalty component must exist')
  const sfc = require('vue-template-compiler').parseComponent(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(require('vue-template-compiler').compile(sfc.template.content).errors, [])
  const code = require('@babel/core').transformSync(sfc.script.content, { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code
  const module = { exports: {} }
  vm.compileFunction(code, ['module', 'exports', 'require'])(module, module.exports, name => {
    if (name.startsWith('@/components/') || name === '@/helpers/price' || (relative === 'pages/borne.vue' &&
        !['@/helpers/kioskCheckout', '@/helpers/clientPhone', '@/helpers/stripeTerminal'].includes(name))) return {}
    return require(name.startsWith('@/') ? path.join(__dirname, '..', name.slice(2)) : name)
  })
  return module.exports.default
}
function component(dispatch) {
  const options = loadComponent()
  const events = []
  const ctx = { ...options.data(), servicePointId: 5, items: params.dataCart, grossTotal: 10, isTakeaway: false, disabled: false, attemptKey: 1, $store: { dispatch }, $emit: (name, payload) => events.push({ name, payload }) }
  for (const [name, fn] of Object.entries(options.methods)) ctx[name] = fn.bind(ctx)
  for (const [name, fn] of Object.entries(options.computed || {})) Object.defineProperty(ctx, name, { get: () => fn.call(ctx) })
  return { ctx, events, options }
}

test('kiosk offers a gift request once the customer reaches payment with a complete phone number', () => {
  const file = path.join(__dirname, '../pages/borne.vue')
  const sfc = require('vue-template-compiler').parseComponent(fs.readFileSync(file, 'utf8'))
  assert.match(sfc.template.content, /<LoyaltyGiftRequest\s+v-if="kioskStep === 'payment' && giftPhone"/)
  assert.match(sfc.template.content, /v-model="loyaltyGiftRewardId"/)
  assert.doesNotMatch(sfc.template.content, /<LoyaltyKiosk/)
})

test('kiosk gift requests preserve the original prices, items, payment and attempt token', () => {
  const request = { ...params, loyaltyGiftRewardId: 'coffee' }
  const terminalParams = { ...params, terminal: true, clientOrderToken: 'attempt', payment: 'stripe_terminal' }
  const terminal = buildKioskCheckoutPayload({ ...request, ...terminalParams })
  const counter = buildKioskCheckoutPayload(request)
  assert.deepEqual(counter, { ...buildKioskCheckoutPayload(params), loyaltyGiftRewardId: 'coffee' })
  assert.deepEqual(terminal, { ...buildKioskCheckoutPayload(terminalParams), loyalty_gift_reward_id: 'coffee' })
})

test('changing the customer or normalized phone clears the kiosk gift request', async () => {
  const Vue = require('vue')
  const options = loadComponent('pages/borne.vue')
  const kiosk = new Vue({
    data: options.data,
    computed: { giftPhone: options.computed.giftPhone },
    watch: { customer: options.watch.customer, giftPhone: options.watch.giftPhone },
  })
  try {
    kiosk.customer = 'Client'
    kiosk.phone = '06 12 34 56 78'
    await Vue.nextTick()
    kiosk.loyaltyGiftRewardId = 'coffee'
    kiosk.phone = '+33612345678'
    await Vue.nextTick()
    assert.equal(kiosk.loyaltyGiftRewardId, 'coffee')
    kiosk.phone = '06 23 45 67 89'
    await Vue.nextTick()
    assert.equal(kiosk.loyaltyGiftRewardId, null)
    kiosk.loyaltyGiftRewardId = 'coffee'
    kiosk.customer = 'Autre client'
    await Vue.nextTick()
    assert.equal(kiosk.loyaltyGiftRewardId, null)
  } finally { kiosk.$destroy() }
})

test('kiosk checkout includes identified loyalty and the exact confirmed discount for both payment paths', () => {
  const terminal = buildKioskCheckoutPayload({ ...params, terminal: true, clientOrderToken: 'attempt', loyaltySelection: selection })
  assert.equal(terminal.loyalty_member_id, memberId); assert.equal(terminal.loyalty_expected_discount_cents, 200)
  assert.equal(terminal.expected_total, 10); assert.equal(terminal.loyalty_confirmed, true)
  assert.equal(terminal.loyalty_expected_points_cost, 30); assert.equal(terminal.loyalty_program_version, 1)
  const counter = buildKioskCheckoutPayload({ ...params, loyaltySelection: selection })
  assert.equal(counter.loyaltyMemberId, memberId); assert.equal(counter.loyaltyRewardId, 'coffee')
  assert.throws(() => buildKioskCheckoutPayload({ ...params, terminal: true, loyaltySelection: { ...selection, programVersion: undefined } }), { code: 'LOYALTY_REQUOTE_REQUIRED' })
  assert.notEqual(buildCheckoutIntentSignature(counter), buildCheckoutIntentSignature({ ...counter, loyaltyExpectedPointsCost: 40 }))
  assert.notEqual(buildCheckoutIntentSignature(counter), buildCheckoutIntentSignature({ ...counter, loyaltyProgramVersion: 2 }))
  const unconfirmed = buildKioskCheckoutPayload({ ...params, loyaltySelection: { ...selection, confirmed: false } })
  assert.equal(unconfirmed.loyaltyRewardId, undefined)
  assert.notEqual(buildCheckoutIntentSignature({ ...params, loyaltyMemberId: memberId }), buildCheckoutIntentSignature({ ...params, loyaltyMemberId: '00000000-0000-4000-8000-000000000002' }))
})
test('kiosk lookup emits accumulation intent and explicit redemption without requesting a telephone code', async () => {
  const calls = []
  const { ctx, events } = component((action, payload) => {
    calls.push({ action, payload })
    return action === 'loyalty/lookupKiosk' ? { id: memberId, cardNumber: selection.cardNumber, available: 50, rewards: [{ id: 'coffee', name: 'Café', points: 30, available: true }] }
      : { grossCents: 1000, discountCents: payload.rewardId ? 200 : 0, totalCents: payload.rewardId ? 800 : 1000, pointsCost: payload.rewardId ? 30 : 0, programVersion: 1 }
  })
  ctx.value = '0612345678'; await ctx.lookup()
  assert.equal(ctx.member.id, memberId)
  assert.equal(events.filter(event => event.name === 'change').at(-1).payload.rewardId, null)
  ctx.rewardId = 'coffee'; await ctx.previewReward()
  assert.equal(events.filter(event => event.name === 'change').at(-1).payload.rewardId, null, 'preview must not spend')
  ctx.confirmReward()
  assert.equal(events.at(-1).payload.rewardId, 'coffee'); assert.equal(events.at(-1).payload.expectedDiscountCents, 200)
  assert.equal(events.at(-1).payload.expectedPointsCost, 30); assert.equal(events.at(-1).payload.programVersion, 1)
  assert(calls.every(call => !/auth|code|challenge|enroll/i.test(call.action)))
})
test('an incomplete preview cannot display a confirmation or silently fall back to a full-price payment', async () => {
  const { ctx } = component(() => ({ grossCents: 1000, discountCents: 200, totalCents: 800, pointsCost: 30 }))
  ctx.member = { id: memberId }; ctx.rewardId = 'coffee'
  await ctx.previewReward()
  assert.equal(ctx.confirming, false); assert.equal(ctx.quote, null); assert(ctx.error)
})
test('kiosk reset discards a previous customer lookup arriving late', async () => {
  let finish
  const { ctx, events } = component(action => action === 'loyalty/lookupKiosk' ? new Promise(resolve => { finish = resolve }) : Promise.resolve(null))
  ctx.value = '0612345678'; const pending = ctx.lookup()
  ctx.reset(); finish({ id: memberId, available: 50, rewards: [] }); await pending
  assert.equal(ctx.member, null); assert.equal(events.filter(event => event.name === 'change').at(-1).payload, null)
})
test('the actual kiosk submits the ordinary counter payment with a separate gift request', async () => {
  const options = loadComponent('pages/borne.vue')
  let submitted
  let printed
  const ctx = { ...params, cartItems: params.dataCart, giftPhone: '+33612345678', loyaltyGiftRewardId: 'coffee',
    checkoutDisabled: false, checkoutLoading: null,
    $store: { dispatch: (action, payload) => {
      assert.equal(action, 'cart/checkoutOrder'); submitted = payload
      return Promise.resolve({ ok: true, data: { orderId: 1 } })
    } },
    finishCheckout: (result, payment, { outcome }) => { printed = { payment, outcome } },
  }
  ctx.buildPayload = options.methods.buildPayload.bind(ctx)
  await options.methods.submitPayAtCounter.call(ctx)
  assert.equal(submitted.loyaltyGiftRewardId, 'coffee')
  assert.equal(submitted.payment, 'À encaisser')
  assert.equal(submitted.total, 10)
  assert.deepEqual(printed, { payment: 'À encaisser', outcome: 'counter' })
  assert.equal(ctx.checkoutFinalized, true)
})

test('the actual kiosk sends the full amount and its existing attempt token to both terminal providers', async () => {
  const options = loadComponent('pages/borne.vue')
  for (const provider of ['stripe', 'mollie']) {
    let submitted
    const savedPayment = { id: 8, provider, outcome: 'pending' }
    const ctx = { ...params, cartItems: params.dataCart, giftPhone: '+33612345678', loyaltyGiftRewardId: 'coffee',
      checkoutDisabled: false, terminalCardAvailable: true, checkoutLoading: null, selectedTerminalProvider: provider,
      ensureTerminalClientOrderToken: () => 'original-token', clearKioskTerminalSessionTimeout() {},
      $store: { dispatch: (action, payload) => {
        assert.equal(action, 'stripeTerminal/startKioskPayment'); submitted = payload
        return Promise.resolve(savedPayment)
      } },
      resolveTerminalPayment: payment => assert.equal(payment, savedPayment),
      handleCheckoutFailure: error => assert.fail(error.message),
    }
    ctx.buildPayload = options.methods.buildPayload.bind(ctx)
    await options.methods.submitTerminalPayment.call(ctx)
    assert.equal(submitted.expected_total, 10)
    assert.equal(submitted.payment, terminalPaymentMethod(provider))
    assert.equal(submitted.client_order_token, 'original-token')
    assert.equal(submitted.loyalty_gift_reward_id, 'coffee')
    assert.equal(submitted.loyalty_reward_id, undefined)
  }
})
