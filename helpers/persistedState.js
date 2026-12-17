const PERSISTED_STATE_TTL = 24 * 60 * 60 * 1000
const { createHash } = require('crypto')
const { Buffer } = require('buffer')
const recoveryHash = value => /^sha256:[a-f0-9]{64}$/.test(value) ? value : `sha256:${createHash('sha256').update(value).digest('hex')}`
const googleProof = token => {
  try { return JSON.parse(Buffer.from(token.split('.')[0], 'base64').toString('utf8')).addressSnapshot?.provider === 'google_places' }
  catch (_) { return false }
}
const persistCart = cart => {
  if (!cart) return cart
  let parsed
  try { parsed = JSON.parse(cart.clientOrderSignature) } catch (_) {}
  // Checkout commits its signature before its payload; sanitize either independently.
  if (![cart.clientOrderPayload?.address_resolution_token, cart.clientOrderPayload?.delivery_quote_token,
    parsed?.addressResolutionToken, parsed?.deliveryQuoteToken].some(googleProof)) return cart
  const payload = cart.clientOrderPayload ? { ...cart.clientOrderPayload } : null
  if (payload) for (const key of ['address_resolution_token', 'delivery_quote_token']) if (typeof payload[key] === 'string') payload[key] = recoveryHash(payload[key])
  let signature = null
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    for (const key of ['addressResolutionToken', 'deliveryQuoteToken']) if (typeof parsed[key] === 'string') parsed[key] = recoveryHash(parsed[key])
    signature = JSON.stringify(parsed)
  }
  return { ...cart, clientOrderPayload: payload, clientOrderSignature: signature }
}

const sanitizePersistedState = (state) => {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state

  const nextState = { ...state }
  delete nextState.staticURL
  delete nextState.stripeTerminal
  delete nextState.terminalPayments
  if (nextState.shop) {
    nextState.shop = { ...nextState.shop }
    delete nextState.shop.kitchen_printer_mode
    delete nextState.shop.kitchen_printer_ip
    delete nextState.shop.cash_printer_destinations
    delete nextState.shop.kitchen_printer_destinations
  }
  if (nextState.history) {
    nextState.history = { ...nextState.history }
    delete nextState.history.entries
    delete nextState.history.entriesTotal
    delete nextState.history.entriesOwner
    delete nextState.history.cashRegisterSettlement
    delete nextState.history.cashRegisterSettlementOwner
    delete nextState.history.cashRegisterSettlementStatus
  }
  delete nextState.customer
  delete nextState.loyalty
  delete nextState.clients
  delete nextState.clientPhone
  delete nextState.delivery
  delete nextState.courier
  delete nextState.orderEdit
  if (nextState.cart) {
    const cart = persistCart(nextState.cart)
    // Older versions temporarily stored the edited order in the regular basket.
    const legacyEdit = state.orderEdit?.active === true && !Object.prototype.hasOwnProperty.call(state.orderEdit, 'draftCart')
    nextState.cart = legacyEdit && !cart.clientOrderOrderId && !cart.clientOrderPayload
      ? { ...cart, dataCart: null, totalCart: 0, indexCart: 0 }
      : cart
  }
  return nextState
}

const isWrappedState = (value) =>
  value &&
  typeof value === 'object' &&
  Object.prototype.hasOwnProperty.call(value, 'expiresAt') &&
  Object.prototype.hasOwnProperty.call(value, 'state')

const serializePersistedState = (state, now = Date.now()) =>
  JSON.stringify({
    expiresAt: now + PERSISTED_STATE_TTL,
    state: sanitizePersistedState(state),
  })

const parsePersistedState = (rawState, now = Date.now()) => {
  if (!rawState) return undefined

  try {
    const savedState = JSON.parse(rawState)

    if (!isWrappedState(savedState)) {
      return sanitizePersistedState(savedState)
    }

    const expiresAt = Number(savedState.expiresAt)
    if (!Number.isFinite(expiresAt) || now > expiresAt) {
      return undefined
    }

    return sanitizePersistedState(savedState.state)
  } catch (error) {
    return undefined
  }
}

module.exports = {
  PERSISTED_STATE_TTL,
  parsePersistedState,
  sanitizePersistedState,
  serializePersistedState,
}
