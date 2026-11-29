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
  vm.compileFunction(code, ['module', 'exports', 'require'])(module, module.exports,
    name => name.startsWith('@/helpers/') && name !== '@/helpers/price' ? require(path.join(root, name.slice(2))) : {})
  const component = module.exports.default
  const current = { 'shop/active_payment_provider': 'mollie' }
  const vmState = { phoneLookupEnabled: true, $store: { get: key => current[key] },
    roundPrice: value => value, total: 12, formuser: {}, dataCart: [], isMollieQr: true }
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
})
