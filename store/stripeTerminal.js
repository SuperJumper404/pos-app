import EasyAccess, { defaultMutations } from 'vuex-easy-access'

const { terminalErrorMessage, hasSettledTerminalAllocations, terminalProvider } = require('../helpers/stripeTerminal')
const baseUrl = '/baseurl/api/v1/stripe/terminal'
const terminalUrl = (source) => terminalProvider(source) === 'mollie'
  ? '/baseurl/api/v1/mollie/terminal' : baseUrl
const selectedProvider = (context, requested) =>
  terminalProvider(requested ?? context.rootState?.shop?.active_payment_provider)
const requestsByState = new WeakMap()
const paymentStatuses = ['creating', 'processing', 'succeeded', 'failed', 'canceled']

const requestState = (state) => {
  if (!requestsByState.has(state)) {
    requestsByState.set(state, {
      active: 0, list: 0, admin: 0, currentReader: 0, alternateReader: 0, payment: 0,
      errors: { list: 0, admin: 0, currentReader: 0, alternateReader: 0, payment: 0 },
      errorOwner: null, mutation: 0, readerMutations: new Map(),
      session: 0, currentRefresh: null,
    })
  }
  return requestsByState.get(state)
}

const requestConfig = () => ({
  headers: {
    Authorization: `Bearer ${typeof localStorage === 'undefined' ? '' : localStorage.getItem('token') || ''}`,
  },
  skipGlobalErrorNotification: true,
})

const terminalError = (code) => {
  const error = new Error(code)
  error.code = code
  return error
}

const normalizeError = (error) => {
  const backend = error && error.response && error.response.data
  const candidate = backend && backend.error || error && error.code
  const code = terminalErrorMessage(candidate) ? candidate : 'TERMINAL_REQUEST_FAILED'
  return { code, message: terminalErrorMessage(code) }
}

const validId = (id) => Number.isSafeInteger(id) && id > 0
const validObject = (value) => value && typeof value === 'object' && !Array.isArray(value)
const hasFields = (value, fields) => fields.every((field) =>
  Object.prototype.hasOwnProperty.call(value, field))
const validReader = (reader) => validObject(reader) && validId(reader.id) &&
  hasFields(reader, ['serialNumber', 'deviceType', 'assignedUserId', 'assignedServicePointId']) &&
  typeof reader.label === 'string' && reader.label.trim() &&
  ['online', 'offline'].includes(reader.status) && typeof reader.isActive === 'boolean' &&
  (reader.serialNumber === null || typeof reader.serialNumber === 'string') &&
  (reader.deviceType === null || typeof reader.deviceType === 'string') &&
  (reader.assignedUserId == null || validId(reader.assignedUserId)) &&
  (reader.assignedServicePointId == null || validId(reader.assignedServicePointId))
const validReaders = (readers) => Array.isArray(readers) && readers.every(validReader)
const validPayment = (payment) => validObject(payment) && validId(payment.id) &&
  hasFields(payment, ['failureCode', 'failureMessage']) &&
  validId(payment.readerId) && paymentStatuses.includes(payment.status) &&
  Number.isSafeInteger(payment.amountCents) && payment.amountCents >= 0 &&
  payment.currency === 'eur' && Array.isArray(payment.orderIds) &&
  payment.orderIds.length > 0 && payment.orderIds.every(validId) &&
  new Set(payment.orderIds).size === payment.orderIds.length &&
  (payment.status !== 'succeeded' || hasSettledTerminalAllocations(payment)) &&
  (payment.failureCode === null || typeof payment.failureCode === 'string') &&
  (payment.failureMessage === null || typeof payment.failureMessage === 'string') &&
  (!Object.prototype.hasOwnProperty.call(payment, 'cardTicket') ||
    validCardTicket(payment.cardTicket))
const validKioskReader = (reader) => reader === null || (
  validObject(reader) && validId(reader.id) &&
  typeof reader.label === 'string' &&
  ['online', 'offline'].includes(reader.status) &&
  (terminalProvider(reader) === 'mollie'
    ? typeof reader.providerTerminalId === 'string' && reader.providerTerminalId.length > 0
    : typeof reader.stripeReaderId === 'string')
)
const validCardTicket = (ticket) => ticket === null || (
  validObject(ticket) &&
  Object.keys(ticket).every((key) => [
    'brand', 'last4', 'funding', 'network', 'networkTransactionId', 'readMethod', 'authorizationCode',
    'authorizationResponseCode', 'applicationPreferredName', 'dedicatedFileName',
    'applicationCryptogram', 'terminalVerificationResults',
    'transactionStatusInformation', 'cardholderVerificationMethod',
    'accountType', 'chargeId', 'terminalPaymentId', 'amountCents',
    'provider', 'providerPaymentId', 'providerTerminalId',
  ].includes(key)) &&
  (ticket.brand == null || typeof ticket.brand === 'string') &&
  (ticket.last4 == null || /^[0-9]{4}$/.test(ticket.last4)) &&
  (ticket.funding == null || ['credit', 'debit', 'prepaid'].includes(ticket.funding)) &&
  [
    'network', 'networkTransactionId', 'readMethod', 'authorizationCode', 'authorizationResponseCode',
    'applicationPreferredName', 'dedicatedFileName', 'applicationCryptogram',
    'terminalVerificationResults', 'transactionStatusInformation',
    'cardholderVerificationMethod', 'accountType',
  ].every((field) => ticket[field] == null || typeof ticket[field] === 'string') &&
  (ticket.chargeId == null || typeof ticket.chargeId === 'string') &&
  validId(ticket.terminalPaymentId) &&
  Number.isSafeInteger(ticket.amountCents) && ticket.amountCents >= 0 &&
  !Object.prototype.hasOwnProperty.call(ticket, 'fullPan') &&
  !Object.prototype.hasOwnProperty.call(ticket, 'client_secret') &&
  !Object.prototype.hasOwnProperty.call(ticket, 'rawStripePayload')
)
const validKioskPayment = (payment) => validObject(payment) && validId(payment.id) &&
  validId(payment.orderId) && validId(payment.readerId) &&
  paymentStatuses.includes(payment.status) &&
  ['pending', 'paid', 'counter', 'failed', 'canceled'].includes(payment.outcome) &&
  Number.isSafeInteger(payment.amountCents) && payment.amountCents >= 0 &&
  payment.currency === 'eur' && Array.isArray(payment.orderIds) &&
  payment.orderIds.length > 0 && payment.orderIds.every(validId) &&
  new Set(payment.orderIds).size === payment.orderIds.length &&
  (payment.orderNumber === null || typeof payment.orderNumber === 'string') &&
  validCardTicket(payment.cardTicket)
const validEnvelope = (response) => {
  const data = response && response.data
  return validObject(data) && data.success === true &&
    Number.isInteger(data.code) && data.code >= 200 && data.code < 300 &&
    Object.prototype.hasOwnProperty.call(data, 'data')
}

const requiredId = (value) => {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (!validId(id)) throw terminalError('TERMINAL_INVALID_INPUT')
  return id
}

const requiredPaymentId = (input) => requiredId(validObject(input) ? input.id : input)
const validFor = (validator, provider) => (value) => validator(value) &&
  (value === null || terminalProvider(value) === provider)

const readerPayload = (input) => {
  if (!validObject(input) || typeof input.registrationCode !== 'string' ||
    !input.registrationCode.trim() || typeof input.label !== 'string' ||
    !input.label.trim()) throw terminalError('TERMINAL_INVALID_INPUT')
  const assignment = assignmentPayload(input)
  const payload = {
    registrationCode: input.registrationCode,
    label: input.label,
    ...assignment,
  }
  if (input.address !== undefined) {
    const address = input.address
    if (!validObject(address) || !['line1', 'postalCode', 'city'].every(
      (key) => typeof address[key] === 'string' && address[key].trim()
    ) || address.country !== 'FR') throw terminalError('TERMINAL_INVALID_INPUT')
    payload.address = {
      line1: address.line1, postalCode: address.postalCode,
      city: address.city, country: address.country,
    }
  }
  return payload
}

const assignmentPayload = (input) => {
  if (!validObject(input)) throw terminalError('TERMINAL_INVALID_INPUT')
  if (input.assignedServicePointId != null) {
    return { assignedServicePointId: requiredId(input.assignedServicePointId) }
  }
  return { assignedUserId: requiredId(input.assignedUserId) }
}

const paymentPayload = (input) => {
  if (!validObject(input) || !Array.isArray(input.orderIds) || !input.orderIds.length ||
    !input.orderIds.every(validId) || new Set(input.orderIds).size !== input.orderIds.length) {
    throw terminalError('TERMINAL_INVALID_INPUT')
  }
  const { discountType, discountValue } = input
  if (discountType !== undefined && !['none', 'percent', 'amount'].includes(discountType)) {
    throw terminalError('TERMINAL_INVALID_INPUT')
  }
  if (discountValue !== undefined &&
    (discountType === 'amount'
      ? !Number.isSafeInteger(discountValue) || discountValue < 0
      : discountType === 'percent'
        ? !Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100
        : discountValue !== 0)) throw terminalError('TERMINAL_INVALID_INPUT')
  return {
    orderIds: input.orderIds,
    ...(discountType !== undefined && { discountType }),
    ...(discountValue !== undefined && { discountValue }),
  }
}

const kioskCheckoutPayload = (input) => {
  if (!validObject(input)) throw terminalError('TERMINAL_INVALID_INPUT')
  const allowed = [
    'customer', 'customerID', 'phone', 'remark', 'items', 'expected_total',
    'discount_type', 'discount_value', 'is_takeaway', 'client_order_token',
    'loyalty_gift_reward_id', 'loyalty_member_id', 'loyalty_reward_id', 'loyalty_confirmed', 'loyalty_expected_discount_cents',
    'loyalty_expected_points_cost', 'loyalty_program_version',
  ]
  return allowed.reduce((payload, key) => {
    if (input[key] !== undefined) payload[key] = input[key]
    return payload
  }, {})
}

const runRequest = async ({ dispatch, state }, scope, send, validDto, onSuccess, options = {}) => {
  const request = requestState(state)
  const generation = ++request[scope]
  const errorGeneration = ++request.errors[scope]
  const session = request.session
  request.active += 1
  dispatch('set/loading', true)
  if (request.errorOwner === scope) {
    request.errorOwner = null
    dispatch('set/error', null)
  }
  try {
    const response = await send()
    if (!validEnvelope(response) || !validDto(response.data.data)) {
      throw terminalError('TERMINAL_INVALID_RESPONSE')
    }
    if (request.session !== session) return false
    const dto = response.data.data
    const samePayment = options.paymentId === undefined ||
      !state.activePayment || state.activePayment.id === options.paymentId
    const fresh = request[scope] === generation && samePayment &&
      (!options.isFresh || options.isFresh(request))
    if (!fresh && !options.applyEverySuccess) return false
    const applied = (fresh || options.applyEverySuccess) && onSuccess(dto, request)
    if (applied === false) return false
    if (options.afterSuccess) await options.afterSuccess(dto, request)
    if (request.session !== session) return false
    return dto
  } catch (error) {
    if (request.session === session && request.errors[scope] === errorGeneration &&
      request[scope] === generation && (!options.isFresh || options.isFresh(request)) &&
      (scope === 'payment' || request.errorOwner !== 'payment')) {
      request.errorOwner = scope
      dispatch('set/error', normalizeError(error))
    }
    return false
  } finally {
    if (request.session === session) {
      request.active -= 1
      if (request.active === 0) dispatch('set/loading', false)
    }
  }
}

const updateReader = (dispatch, state, reader) => {
  const found = state.readers.some((item) => item.id === reader.id)
  const readers = state.readers.map((item) => item.id === reader.id ? reader : item)
  dispatch('set/readers', found ? readers : [...readers, reader])
}

const runReaderMutation = (context, send, afterSuccess = () => {}, readerId = () => null, provider = 'stripe') => {
  const { dispatch, state } = context
  const request = requestState(state)
  let mutation
  let id
  return runRequest(context, 'admin', () => {
    const result = send()
    mutation = ++request.mutation
    id = readerId()
    if (id !== null) request.readerMutations.set(id, mutation)
    return result
  }, validFor(validReader, provider), (reader) => {
    if (id !== null && request.readerMutations.get(id) !== mutation) return false
    request.mutation += 1
    updateReader(dispatch, state, reader)
  }, {
    applyEverySuccess: true,
    afterSuccess: (reader) => afterSuccess(reader, request),
  })
}

const refreshCurrentReader = async ({ dispatch }, request) => {
  let refresh = dispatch('getCurrentReader')
  request.currentRefresh = refresh
  while (refresh) {
    await refresh
    if (request.currentRefresh === refresh) break
    refresh = request.currentRefresh
  }
}

const reconcileCurrentReader = (context, reader, request) => {
  if (terminalProvider(reader) !== selectedProvider(context)) return
  const { dispatch, state } = context
  if (state.currentReader && state.currentReader.id === reader.id) {
    dispatch('set/currentReader', null)
  }
  return refreshCurrentReader(context, request)
}

const reconcileReaderList = (context, readers, request, provider) => {
  if (terminalProvider(provider) !== selectedProvider(context)) return
  const { dispatch, state } = context
  const current = state.currentReader
  if (current && terminalProvider(current) === terminalProvider(provider)) {
    const listed = readers.find((reader) => reader.id === current.id)
    if (!listed || !listed.isActive || listed.assignedUserId !== current.assignedUserId) {
      dispatch('set/currentReader', null)
    }
  }
  return refreshCurrentReader(context, request)
}

export const state = () => ({
  readers: [],
  currentReader: null,
  activePayment: null,
  loading: false,
  error: null,
})

export const mutations = { ...defaultMutations(state()) }
export const plugins = [EasyAccess()]

export const actions = {
  getReaders(context, provider) {
    const { dispatch } = context
    const mutation = requestState(context.state).mutation
    return runRequest(context, 'list',
      () => this.$axios.get(`${terminalUrl(provider)}/readers`, requestConfig()),
      (readers) => validReaders(readers) && readers.every((reader) => terminalProvider(reader) === terminalProvider(provider)),
      (readers) => dispatch('set/readers', readers),
      {
        isFresh: (request) => request.mutation === mutation,
        afterSuccess: (readers, request) => reconcileReaderList(context, readers, request, provider),
      })
  },
  registerReader(context, input) {
    return runReaderMutation(context,
      () => this.$axios.post(`${baseUrl}/readers`, readerPayload(input), requestConfig()),
      (reader, request) => {
        const user = context.rootState && context.rootState.users && context.rootState.users.user
        if (user && Number(user.id) === reader.assignedUserId) {
          return reconcileCurrentReader(context, reader, request)
        }
      })
  },
  assignReader(context, input) {
    return runReaderMutation(context,
      () => {
        if (!validObject(input)) throw terminalError('TERMINAL_INVALID_INPUT')
        const id = requiredId(input.id)
        return this.$axios.patch(`${terminalUrl(input)}/readers/${id}/assignment`, assignmentPayload(input), requestConfig())
      }, (reader, request) => reconcileCurrentReader(context, reader, request),
      () => Number(input.id), terminalProvider(input))
  },
  setReaderActive(context, input) {
    return runReaderMutation(context,
      () => {
        if (!validObject(input) || typeof input.isActive !== 'boolean') {
          throw terminalError('TERMINAL_INVALID_INPUT')
        }
        const id = requiredId(input.id)
        return this.$axios.patch(`${terminalUrl(input)}/readers/${id}/status`, { isActive: input.isActive }, requestConfig())
      }, (reader, request) => reconcileCurrentReader(context, reader, request),
      () => Number(input.id), terminalProvider(input))
  },
  refreshReaders(context, provider) {
    const { dispatch } = context
    const mutation = requestState(context.state).mutation
    return runRequest(context, 'list',
      () => this.$axios.post(`${terminalUrl(provider)}/readers/refresh`, {}, requestConfig()),
      (readers) => validReaders(readers) && readers.every((reader) => terminalProvider(reader) === terminalProvider(provider)),
      (readers) => dispatch('set/readers', readers),
      {
        isFresh: (request) => request.mutation === mutation,
        afterSuccess: (readers, request) => reconcileReaderList(context, readers, request, provider),
      })
  },
  getCurrentReader(context, requested) {
    const { dispatch } = context
    const provider = selectedProvider(context, requested)
    const alternate = provider !== selectedProvider(context)
    const refresh = runRequest(context, alternate ? 'alternateReader' : 'currentReader',
      () => this.$axios.get(`${terminalUrl(provider)}/current-reader`, requestConfig()),
      validFor((reader) => reader === null || validReader(reader), provider),
      (reader) => { if (!alternate && provider === selectedProvider(context)) dispatch('set/currentReader', reader) })
    if (!alternate) requestState(context.state).currentRefresh = refresh
    return refresh
  },
  startPayment(context, input) {
    const { dispatch } = context
    return runRequest(context, 'payment',
      () => this.$axios.post(`${terminalUrl(input)}/payments`, paymentPayload(input), requestConfig()),
      validFor(validPayment, terminalProvider(input)), (payment) => dispatch('set/activePayment', payment))
  },
  refreshPayment(context, input) {
    const { dispatch } = context
    let paymentId
    return runRequest(context, 'payment',
      () => {
        paymentId = requiredPaymentId(input)
        return this.$axios.get(`${terminalUrl(input)}/payments/${paymentId}`, requestConfig())
      }, validFor((payment) => validPayment(payment) && payment.id === paymentId, terminalProvider(input)),
      (payment) => dispatch('set/activePayment', payment),
      { get paymentId() { return paymentId } })
  },
  cancelPayment(context, input) {
    const { dispatch } = context
    let paymentId
    return runRequest(context, 'payment',
      () => {
        paymentId = requiredPaymentId(input)
        return this.$axios.post(`${terminalUrl(input)}/payments/${paymentId}/cancel`, {}, requestConfig())
      }, validFor((payment) => validPayment(payment) && payment.id === paymentId, terminalProvider(input)),
      (payment) => dispatch('set/activePayment', payment),
      { get paymentId() { return paymentId } })
  },
  getKioskCurrentReader(context, requested) {
    const { dispatch } = context
    const provider = selectedProvider(context, requested)
    const alternate = provider !== selectedProvider(context)
    const refresh = runRequest(context, alternate ? 'alternateReader' : 'currentReader',
      () => this.$axios.get(`${terminalUrl(provider)}/kiosk/current-reader`, requestConfig()),
      validFor(validKioskReader, provider),
      (reader) => { if (!alternate && provider === selectedProvider(context)) dispatch('set/currentReader', reader) })
    if (!alternate) requestState(context.state).currentRefresh = refresh
    return refresh
  },
  startKioskPayment(context, input) {
    const { dispatch } = context
    return runRequest(context, 'payment',
      () => this.$axios.post(`${terminalUrl(input)}/kiosk/payments`, kioskCheckoutPayload(input), requestConfig()),
      validFor(validKioskPayment, terminalProvider(input)),
      (payment) => dispatch('set/activePayment', payment))
  },
  refreshKioskPayment(context, input) {
    const { dispatch } = context
    let paymentId
    return runRequest(context, 'payment',
      () => {
        paymentId = requiredPaymentId(input)
        return this.$axios.get(`${terminalUrl(input)}/kiosk/payments/${paymentId}`, requestConfig())
      },
      validFor((payment) => validKioskPayment(payment) && payment.id === paymentId, terminalProvider(input)),
      (payment) => dispatch('set/activePayment', payment),
      { get paymentId() { return paymentId } })
  },
  cancelKioskPayment(context, input) {
    const { dispatch } = context
    let paymentId
    return runRequest(context, 'payment',
      () => {
        paymentId = requiredPaymentId(input)
        return this.$axios.post(`${terminalUrl(input)}/kiosk/payments/${paymentId}/cancel`, {}, requestConfig())
      },
      validFor((payment) => validKioskPayment(payment) && payment.id === paymentId, terminalProvider(input)),
      (payment) => dispatch('set/activePayment', payment),
      { get paymentId() { return paymentId } })
  },
  resetPayment({ dispatch, state }) {
    const request = requestState(state)
    request.payment += 1
    request.errors.payment += 1
    dispatch('set/activePayment', null)
    if (request.errorOwner === 'payment') {
      request.errorOwner = null
      dispatch('set/error', null)
    }
  },
  resetSession({ dispatch, state }) {
    const request = requestState(state)
    request.session += 1
    request.active = 0
    request.currentRefresh = null
    request.errorOwner = null
    request.readerMutations.clear()
    for (const scope of ['list', 'admin', 'currentReader', 'alternateReader', 'payment']) {
      request[scope] += 1
      request.errors[scope] += 1
    }
    dispatch('set/readers', [])
    dispatch('set/currentReader', null)
    dispatch('set/activePayment', null)
    dispatch('set/loading', false)
    dispatch('set/error', null)
  },
}
