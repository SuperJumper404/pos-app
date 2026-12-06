const assert = require('assert')
const {
  COUNTER_PAY_BEFORE_MODE,
  buildCheckoutIntentSignature,
  buildCounterPayBeforePayment,
  getCounterPayBeforeMethod,
  isCounterPayBeforePaymentMode,
} = require('../helpers/counterCheckout')

assert.strictEqual(COUNTER_PAY_BEFORE_MODE, 'counter_pay_before')
assert.strictEqual(
  buildCounterPayBeforePayment('Espèces'),
  'counter_pay_before:Espèces'
)
assert.strictEqual(
  buildCounterPayBeforePayment('  Carte bancaire  '),
  'counter_pay_before:Carte bancaire'
)
assert.strictEqual(buildCounterPayBeforePayment(''), 'counter_pay_before:Caisse')
assert.strictEqual(isCounterPayBeforePaymentMode('counter_pay_before:Carte'), true)
assert.strictEqual(isCounterPayBeforePaymentMode('stripe'), false)
assert.strictEqual(getCounterPayBeforeMethod('counter_pay_before:Carte'), 'Carte')
assert.strictEqual(getCounterPayBeforeMethod('cash'), null)

const publicReward = {
  customerSession: { subject: 'customer', customerId: '14' },
  loyaltyRewardId: 'coffee',
  loyaltyConfirmed: true,
  loyaltyExpectedDiscountCents: 250,
  loyaltyExpectedPointsCost: 20,
  loyaltyProgramVersion: 4,
}
const originalSignature = buildCheckoutIntentSignature(publicReward)
assert.notEqual(buildCheckoutIntentSignature({ ...publicReward, loyaltyExpectedDiscountCents: 100 }), originalSignature)
assert.notEqual(buildCheckoutIntentSignature({ ...publicReward, loyaltyProgramVersion: 5 }), originalSignature)

const request = { customer: 'Client', phone: '0612345678', payment: 'Stripe', total: 25 }
const withoutGift = buildCheckoutIntentSignature(request)
const withGift = buildCheckoutIntentSignature({ ...request, loyaltyGiftRewardId: 'coffee' })
assert.notEqual(withGift, withoutGift)
assert.notEqual(withGift, buildCheckoutIntentSignature({ ...request, loyaltyGiftRewardId: 'tea' }))

console.log('counter checkout tests passed')
