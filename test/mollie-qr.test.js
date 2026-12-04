const assert = require('node:assert/strict')
const test = require('node:test')
const { qrProvider, qrPaymentEndpoint, mountMollieCheckout } = require('../helpers/mollieQr')

test('a bank QR override routes new orders to Mollie and preserves the original method on retry', () => {
  const { buildCheckoutIntentSignature } = require('../helpers/counterCheckout')
  const input = { payment: 'Mollie', stripe: true, dataCart: [], total: 10 }
  assert.equal(qrProvider(null, 'stripe', ['bancontact', 'paybybank']), 'mollie')
  assert.equal(qrProvider({ stripe: true }, 'stripe', ['bancontact', 'paybybank']), 'stripe')
  assert.notEqual(
    buildCheckoutIntentSignature({ ...input, mollieBankMethod: 'bancontact' }),
    buildCheckoutIntentSignature({ ...input, mollieBankMethod: 'paybybank' })
  )
})
test('a saved legacy attempt stays on Stripe and a Mollie attempt survives a provider switch', () => {
  assert.equal(qrProvider({ stripe: true }, 'mollie'), 'stripe')
  assert.equal(qrProvider({ stripe: true, qrPaymentProvider: 'mollie' }, 'stripe'), 'mollie')
  assert.equal(qrProvider(null, 'mollie'), 'mollie')
  assert.equal(qrPaymentEndpoint('mollie'), '/baseurl/api/v1/mollie/payments/qr-table')
})
test('Mollie mounts eligible wallet buttons and the card entry for one session', async () => {
  const mounted = []
  const components = []
  const sdk = { Checkout: () => ({ on() {}, create(name, options) {
    components.push({name, options})
    return { mount: node => mounted.push(node), unmount() {} }
  } }) }
  const unmount = await mountMollieCheckout(sdk, 'token', 'wallets', 'card', () => true)
  assert.deepEqual(mounted, ['wallets', 'card'])
  assert.equal(components[0].options.buttons.paypal.visibility, 'hidden')
  assert.equal(components[1].name, 'card-component')
  unmount()
})

test('table QR payment persists its processor and shows the matching payment name in restored carts', async () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const vm = require('node:vm')
  const babel = require('@babel/core')
  const compiler = require('vue-template-compiler')
  const root = path.resolve(__dirname, '..')
  const cart = compiler.parseComponent(fs.readFileSync(path.join(root, 'pages/cart.vue'), 'utf8'))
  const module = { exports: {} }
  const code = babel.transformSync(cart.script.content, { babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'] }).code
  vm.compileFunction(code, ['module', 'exports', 'require', 'localStorage'])(module, module.exports,
    name => name.startsWith('@/helpers/') && name !== '@/helpers/price' ? require(path.join(root, name.slice(2))) : {},
    { getItem: () => 'test-token' })
  const component = module.exports.default
  const current = { 'shop/active_payment_provider': 'mollie' }
  const vmState = { phoneLookupEnabled: true, $store: { get: key => current[key] },
    roundPrice: value => value, total: 12, formuser: {}, dataCart: [], isMollieQr: true }
  assert.equal(component.computed.isMollieQr.call(vmState), true)
  current['shop/qr_payment_provider'] = 'stripe'
  vmState.mollieBankMethods = ['bancontact']
  assert.equal(component.computed.isMollieQr.call(vmState), false, 'the selected QR provider takes precedence over terminal settings')
  current['shop/qr_payment_provider'] = 'mollie'
  current['shop/active_payment_provider'] = 'stripe'
  assert.equal(component.computed.isMollieQr.call(vmState), true)
  const payload = component.methods.buildOrderPayload.call(vmState, 'Stripe', true)
  assert.equal(payload.qrPaymentProvider, 'mollie')
  assert.equal(payload.payment, 'Mollie')
  current['cart/clientOrderPayload'] = { stripe: true }
  assert.equal(component.computed.isMollieQr.call(vmState), false)
  vmState.phoneLookupEnabled = false
  assert.equal(component.computed.isMollieQr.call(vmState), false)

  const bankCheckout = {
    isMollieBankQr: true,
    resetStripePaymentElement() {},
    $store: { dispatch() {} },
  }
  await component.methods.applyMollieCheckout.call(bankCheckout, { state: 'canceled' })
  assert.equal(bankCheckout.checkoutErrorMessage, 'Le paiement Mollie n’a pas abouti. Vous pouvez réessayer.')

  const counter = {
    isMollieBankQr: true,
    stripeOrderId: 42,
    guardCheckoutConfirmation: () => true,
    formuser: {},
    $store: { dispatch: async () => { throw new Error('A blocked payment must not be sent to the counter') } },
  }
  Object.defineProperty(counter, 'counterPaymentBlocked', {
    get: () => component.computed.counterPaymentBlocked.call(counter),
  })
  await component.methods.orderWithoutPayment.call(counter)
  const results = []
  counter.mollieCanPayAtCounter = true
  counter.$store.dispatch = async () => ({ state: 'paid', orderId: 42 })
  counter.applyMollieCheckout = async payment => results.push(payment.state)
  await component.methods.orderWithoutPayment.call(counter)
  assert.deepEqual(results, ['paid'])
  counter.$store.dispatch = async () => ({ state: 'canceled', orderId: 42 })
  counter.submitOrderWithoutStripe = async method => results.push(method)
  await component.methods.orderWithoutPayment.call(counter)
  assert.deepEqual(results, ['paid', 'canceled', 'Paiement au comptoir'])

  counter.isMollieBankQr = false
  counter.$store.dispatch = async () => ({ state: 'awaiting_payment', orderId: 42 })
  let checks = 0
  counter.scheduleStripeQrRefresh = () => { checks++ }
  await component.methods.orderWithoutPayment.call(counter)
  assert.equal(counter.counterPaymentBlocked, true)
  assert.equal(checks, 1)
  counter.$store.get = () => 'fixture-checkout'
  counter.$store.dispatch = async command => {
    assert.equal(command, 'cart/qrPaymentRequest')
    return { data: { success: true, data: { orderId: 42, state: 'paid' } } }
  }
  counter.finishQrCheckout = async orderId => results.push(orderId)
  await component.methods.refreshStripeQrPayment.call(counter)
  assert.equal(results.at(-1), 42)
  assert.equal(checks, 1, 'provider success must advance immediately, without waiting for the clock')

  const openDeadline = 222001
  assert.equal(component.computed.qrPaymentSeconds.call({ qrPaymentDeadline: openDeadline, qrPaymentClockNow: 103000 }), 120)
  assert.equal(component.computed.qrPaymentTimeLeft.call({ qrPaymentSeconds: 8 }), '0:08')
  assert.equal(component.computed.qrPaymentSeconds.call({ qrPaymentDeadline: openDeadline, qrPaymentClockNow: 223000 }), 0)
  counter.$store.dispatch = async () => ({ data: { success: true, data: { orderId: 42, state: 'open', deadline: openDeadline, canRestart: true } } })
  counter.updateQrPaymentClock = () => {}
  counter.cancelPreparedStripeAttempt = async (orderId, onlyUnprocessed) => {
    assert.equal(orderId, 42)
    assert.equal(onlyUnprocessed, true)
    return { ok: true }
  }
  await component.methods.refreshStripeQrPayment.call(counter)
  assert.equal(counter.selectedCheckoutFlow, null)

  const pay = {
    guardDeliveryPayment: () => true,
    isStripeCheckout: false,
    isQrStripeAvailable: true,
    isMollieBankQr: true,
    submitOrderWithoutStripe: async () => assert.fail('Payer must never send a counter order'),
  }
  await component.methods.paymentBtn.call(pay, true)
  assert.equal(pay.selectedCheckoutFlow, 'stripe')
  pay.isQrStripeAvailable = false
  await component.methods.paymentBtn.call(pay, true)
  assert.match(pay.checkoutErrorMessage, /paiement en ligne est indisponible/)
})
