const assert = require('assert')
const {
  getPaymentStatusDisplay,
  getPaymentStatusText,
  getPaymentStatusColor,
} = require('../helpers/paymentStatus')

assert.deepStrictEqual(
  getPaymentStatusDisplay({ payment_status: 'paid', payment: 'Stripe' }),
  {
    text: 'Stripe',
    color: '#635BFF',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'paid',
    payment_provider: 'stripe',
    payment: 'Apple Pay',
  }),
  {
    text: 'Apple Pay',
    color: '#635BFF',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'paid',
    payment_provider: 'stripe',
    payment: 'Google Pay',
  }),
  {
    text: 'Google Pay',
    color: '#635BFF',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'paid',
    payment: 'Stripe',
    used_payment_method: 'Carte',
  }),
  {
    text: 'Carte',
    color: '#635BFF',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({ payment_status: 'paid', payment: 'Espèce' }),
  {
    text: 'Espèce',
    color: 'success',
  }
)

assert.deepStrictEqual(getPaymentStatusDisplay({ payment_status: 'paid' }), {
  text: 'Payé',
  color: 'success',
})

assert.deepStrictEqual(
  getPaymentStatusDisplay({ payment_status: 'requires_payment' }),
  {
    text: 'En attente',
    color: 'indigo',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({ payment_status: 'refunded' }),
  {
    text: 'Remboursé',
    color: 'warning',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'unpaid',
    payment: 'Paiement au comptoir',
  }),
  {
    text: 'À encaisser',
    color: 'warning',
  }
)

assert.deepStrictEqual(getPaymentStatusDisplay({ payment_status: 'unpaid' }), {
  text: 'À encaisser',
  color: 'warning',
})

assert.strictEqual(getPaymentStatusText({ payment_status: 'failed' }), 'Échoué')
assert.strictEqual(getPaymentStatusColor({ payment_status: 'failed' }), 'error')
assert.strictEqual(
  getPaymentStatusText({ payment_status: 'canceled' }),
  'Annulée'
)
assert.strictEqual(
  getPaymentStatusColor({ payment_status: 'canceled' }),
  'warning'
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'paid',
    payment: 'Paiement au comptoir',
    source: 'borne',
  }),
  {
    text: 'À encaisser',
    color: 'warning',
  }
)

assert.deepStrictEqual(
  getPaymentStatusDisplay({
    payment_status: 'paid',
    payment: 'Paiement au comptoir',
    order_source: 'borne',
  }),
  {
    text: 'À encaisser',
    color: 'warning',
  }
)

const { component, template } = require('./helpers/vue-component')('components/orders/OrderPaymentStatus.vue')
const Vue = require('vue')
for (const [status, method, provider] of [
  ['paid', 'Espèces', null], ['paid', 'Apple Pay', 'stripe'],
  ['paid', 'Bancontact', 'mollie'], ['refunded', 'Espèces', null],
  ['unpaid', null, null], ['requires_payment', null, 'mollie'],
]) {
  const order = { payment_status: status, payment: method, payment_provider: provider }
  const delivery = { paymentStatus: status, paymentMethod: method, paymentProvider: provider }
  const renderChip = propsData => {
    const view = new Vue({ ...component, ...template, propsData })
    const node = view._render()
    const rendered = { tag: node.tag, color: node.data.attrs.color, text: node.children[0].text.trim() }
    view.$destroy()
    return rendered
  }
  assert.deepStrictEqual(renderChip({ order }), renderChip({ delivery }))
  assert.deepStrictEqual(renderChip({ delivery }), { tag: 'v-chip', ...getPaymentStatusDisplay(order) })
}
console.log('paymentStatus tests passed')
