const COUNTER_PAY_BEFORE_MODE = 'counter_pay_before'
const DEFAULT_COUNTER_METHOD = 'Caisse'
const { buildCheckoutPayloadSignature } = require('./customizations')

const deliveryDetails = (details = {}) => Object.fromEntries(
  ['complement', 'instructions'].filter(key => typeof details[key] === 'string')
    .map(key => [key, details[key]])
)

const buildCheckoutIntentSignature = (params = {}) => {
  const checkout = buildCheckoutPayloadSignature(params)
  const base = params.loyaltyGiftRewardId ? JSON.stringify({ checkout, loyaltyGiftRewardId: params.loyaltyGiftRewardId }) : checkout
  const legacy = params.loyaltyRewardId || params.loyaltyMemberId || params.customerSession ? JSON.stringify({ base,
    loyaltyRewardId: params.loyaltyRewardId || null, loyaltyConfirmed: params.loyaltyConfirmed === true,
    customerContextId: params.customerSession ? params.customerSession.customerId : null,
    ...(params.customerSession && params.customerSession.subject === 'loyalty' ? { customerContextSubject: 'loyalty', phoneMemberId: params.customerSession.memberId,
      loyaltyExpectedPointsCost: params.loyaltyExpectedPointsCost, loyaltyProgramVersion: params.loyaltyProgramVersion } : {}),
    ...(params.loyaltyMemberId ? { loyaltyMemberId: params.loyaltyMemberId, loyaltyExpectedDiscountCents: params.loyaltyExpectedDiscountCents,
      loyaltyExpectedPointsCost: params.loyaltyExpectedPointsCost, loyaltyProgramVersion: params.loyaltyProgramVersion } : {}),
    ...(!params.loyaltyMemberId && params.loyaltyRewardId && params.loyaltyExpectedDiscountCents !== undefined ? {
      loyaltyExpectedDiscountCents: params.loyaltyExpectedDiscountCents,
      loyaltyExpectedPointsCost: params.loyaltyExpectedPointsCost,
      loyaltyProgramVersion: params.loyaltyProgramVersion,
    } : {}),
  }) : base
  if (params.fulfillmentType !== 'delivery') {
    return params.mollieBankMethod || params.requestedReadyTime
      ? JSON.stringify({
        legacy,
        ...(params.mollieBankMethod && { mollieBankMethod: params.mollieBankMethod }),
        ...(params.requestedReadyTime && { requestedReadyTime: params.requestedReadyTime }),
      })
      : legacy
  }
  return JSON.stringify({ legacy, fulfillmentType: 'delivery',
    ...(params.requestedReadyTime && { requestedReadyTime: params.requestedReadyTime }),
    addressResolutionToken: params.addressResolutionToken,
    deliveryQuoteToken: params.deliveryQuoteToken,
    deliveryDetails: deliveryDetails(params.deliveryDetails),
    discountType: params.discountType || 'none',
    discountValue: params.discountValue == null ? 0 : params.discountValue,
    customerContextId: params.customerSession ? params.customerSession.customerId : null,
  })
}

const createDeliveryConfirmationSecret = () => {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

const normalizeCounterMethod = (method) => {
  const normalized = method == null ? '' : String(method).trim()
  return normalized || DEFAULT_COUNTER_METHOD
}

const buildCounterPayBeforePayment = (method) =>
  `${COUNTER_PAY_BEFORE_MODE}:${normalizeCounterMethod(method)}`

const isCounterPayBeforePaymentMode = (mode) =>
  typeof mode === 'string' && mode.startsWith(`${COUNTER_PAY_BEFORE_MODE}:`)

const getCounterPayBeforeMethod = (mode) =>
  isCounterPayBeforePaymentMode(mode)
    ? normalizeCounterMethod(mode.slice(COUNTER_PAY_BEFORE_MODE.length + 1))
    : null

module.exports = {
  buildCheckoutIntentSignature,
  createDeliveryConfirmationSecret,
  deliveryDetails,
  COUNTER_PAY_BEFORE_MODE,
  buildCounterPayBeforePayment,
  getCounterPayBeforeMethod,
  isCounterPayBeforePaymentMode,
}
