const { tableSessionIdentity: tableCheckoutIdentity, sameTable: sameTableCheckout } = require('./qrSessionBootstrap')

const qrCheckoutError = (code, message) => Object.assign(new Error(message), { code })
const hasOrderId = (value) => (typeof value === 'string' || typeof value === 'number') &&
  Number.isSafeInteger(Number(value)) && Number(value) > 0
const responseData = (response) => response?.data?.success === true ? response.data.data : null
const qrPaymentResponse = (response, orderId, states, provider) => {
  const data = responseData(response)
  if (!hasOrderId(data?.orderId) || Number(data.orderId) !== Number(orderId) ||
      !states.includes(data.state) || (provider && data.provider !== provider)) {
    throw qrCheckoutError('CHECKOUT_ACKNOWLEDGEMENT_MISSING', 'Le statut du paiement reste à vérifier.')
  }
  return data
}
const httpStatus = (error) => Number(error?.response?.status)
const isTableSessionError = (error) => /^QR_(?:TABLE_|SESSION_|RESCAN_|LOAD_)/.test(String(error?.code || ''))
const canVerifyAfterFailure = (error) => {
  const status = httpStatus(error)
  return (!status && !isTableSessionError(error)) || status >= 500 || status === 408 ||
    error?.response?.data?.data?.code === 'CHECKOUT_ALREADY_PROCESSED'
}

const isQrAutoRetryable = (error) => Boolean(error && (
  ['QR_SESSION_UNAVAILABLE', 'QR_SESSION_BUSY', 'QR_LOAD_FAILED'].includes(error.code) ||
  (Number(error.status) >= 500 || [408, 429].includes(Number(error.status))) ||
  (!error.status && !isTableSessionError(error) && error.code !== 'CHECKOUT_ATTEMPT_UNRESOLVED')
))

function createQrAutoResume({ read, retry, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const delays = [2000, 5000, 10000]
  let token
  let timer = null
  let attempts = 0
  let wakePending = false
  let running = false
  let disposed = false

  const clear = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }
  const ready = (state) => state.token && state.waiting && state.online && state.visible && state.allowed !== false

  function schedule({ wake = false, reset = false } = {}) {
    if (disposed) return
    const state = read()
    if (state.token !== token || reset) {
      clear()
      token = state.token
      attempts = 0
      wakePending = false
    }
    if (!ready(state)) {
      clear()
      wakePending = false
      return
    }
    if (wake) {
      clear()
      wakePending = true
    }
    if (running || state.busy || timer !== null ||
        (!wakePending && (!state.retryable || attempts >= delays.length))) return
    const attemptToken = token
    timer = setTimer(async () => {
      timer = null
      const current = read()
      if (disposed || !ready(current) || current.token !== attemptToken || current.busy) return
      wakePending = false
      attempts++
      running = true
      try {
        await retry()
      } finally {
        running = false
        schedule()
      }
    }, wakePending ? 0 : delays[attempts])
  }

  return { schedule, dispose() { disposed = true; clear() } }
}

const createQrCheckoutTransport = ({ ensure, readToken, current }) => {
  let ready
  let renewed = false
  const options = () => ({
    qrCheckoutRequest: true,
    skipGlobalErrorNotification: true,
    timeout: 12000,
    headers: { Authorization: `Bearer ${readToken()}` },
  })
  const assertCurrent = () => {
    if (!current()) throw qrCheckoutError('QR_TABLE_CHANGED', 'La table a changé. Retrouvez votre panier en rescannant son QR code.')
  }
  return async (request) => {
    assertCurrent()
    if (!ready) ready = Promise.resolve().then(() => ensure({ force: false }))
    await ready
    assertCurrent()
    const failedToken = readToken()
    try {
      return await request(options())
    } catch (error) {
      const code = error.response?.data?.data?.code || error.response?.data?.error
      if (httpStatus(error) !== 401 || renewed || (code && code !== 'SESSION_EXPIRED')) throw error
      renewed = true
      await ensure({ force: true, failedToken })
      assertCurrent()
      return request(options())
    }
  }
}

async function recoverQrCheckout({ reconcileFirst, provider, lookup, post, resumeMollie, canReplay, canReplayMissing }) {
  const send = async (existingStripe = false) => {
    if (!canReplay && !existingStripe) throw qrCheckoutError('QR_TABLE_CUSTOMER_REQUIRED', 'Reconnectez votre fidélité pour reprendre la même tentative.')
    let data
    try {
      data = responseData(await post())
    } catch (error) {
      const record = error.response?.data?.data
      if (httpStatus(error) === 409 && hasOrderId(record?.orderId) &&
          ((record.code === 'QR_CHECKOUT_ALREADY_ACCEPTED' && record.state === 'accepted') ||
           (record.code === 'QR_CHECKOUT_CLOSED' && record.state === 'closed'))) return record
      throw error
    }
    const valid = hasOrderId(data?.orderId) && (
      (provider === 'counter' && ['unpaid', 'paid'].includes(data.payment_status)) ||
      (provider === 'stripe' && Boolean(data.clientSecret && data.publishableKey)) ||
      (provider === 'mollie' && data.provider === 'mollie' &&
        ['open', 'creating', 'awaiting_payment', 'paid', 'counter', 'canceled'].includes(data.state))
    )
    if (!valid) throw qrCheckoutError('CHECKOUT_ACKNOWLEDGEMENT_MISSING', 'Le serveur n’a pas confirmé la réception de la commande.')
    return provider === 'counter' ? { ...data, state: 'accepted' } : data
  }
  const reconcile = async () => {
    let record
    try {
      record = responseData(await lookup())
    } catch (error) {
      if (httpStatus(error) === 404 && error.response?.data?.data?.code === 'QR_CHECKOUT_NOT_FOUND') {
        if (!canReplayMissing) throw qrCheckoutError('QR_TABLE_LEGACY_UNVERIFIED',
          'Impossible de vérifier cette ancienne tentative. Votre panier est conservé. Vérifiez auprès du comptoir si la commande est arrivée.')
        try {
          return await send()
        } catch (error) {
          error.qrCheckoutVerifiedMissing = true
          throw error
        }
      }
      throw error
    }
    if (!hasOrderId(record?.orderId) || !['accepted', 'payment_pending', 'closed'].includes(record.state)) {
      throw qrCheckoutError('CHECKOUT_ACKNOWLEDGEMENT_MISSING', 'La confirmation de la commande est indisponible.')
    }
    if (record.state !== 'payment_pending') return record
    if (record.paymentProvider !== provider) throw qrCheckoutError('QR_TABLE_PAYMENT_CHANGED', 'Vérifiez la tentative de paiement en cours.')
    if (provider === 'mollie') {
      return qrPaymentResponse(await resumeMollie(record.orderId), record.orderId,
        ['open', 'creating', 'awaiting_payment', 'paid', 'counter', 'canceled'], 'mollie')
    }
    return send(provider === 'stripe')
  }
  if (reconcileFirst) return reconcile()
  try {
    return await send()
  } catch (error) {
    if (!canVerifyAfterFailure(error)) throw error
    try {
      return await reconcile()
    } catch (error) {
      error.qrRecoveryAttempted = true
      throw error
    }
  }
}

module.exports = { tableCheckoutIdentity, sameTableCheckout, qrCheckoutError, hasOrderId, qrPaymentResponse,
  isTableSessionError, isQrAutoRetryable, createQrAutoResume, createQrCheckoutTransport, recoverQrCheckout }
