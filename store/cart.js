import EasyAccess, { defaultMutations } from 'vuex-easy-access'
import { v4 as uuidv4 } from 'uuid'
import { buildTrackingApi } from '@/helpers/deliveryTracking.js'
const {
  appendOrderSentEntry,
  filterTodayOrderEntries,
  getOrderIds,
} = require('../helpers/ordersSent')
const {
  buildCheckoutItems,
} = require('../helpers/customizations')
const {
  buildCounterPayBeforePayment,
  buildCheckoutIntentSignature,
  createDeliveryConfirmationSecret,
  deliveryDetails,
} = require('../helpers/counterCheckout')
const { roundPrice } = require('../helpers/price-functions')
const { qrPaymentEndpoint, qrProvider } = require('../helpers/mollieQr')
const { tableCheckoutIdentity, sameTableCheckout, qrCheckoutError, hasOrderId,
  isTableSessionError, createQrCheckoutTransport, recoverQrCheckout } = require('../helpers/qrCheckoutRecovery')
const { tableCheckoutDraftFields, loadTableCheckoutDraft } = require('../helpers/tableCheckoutDraft')

const readStoredOrdersSent = () => {
  if (typeof localStorage === 'undefined') return []

  try {
    const ordersSent = JSON.parse(localStorage.getItem('ordersSent')) || []
    return Array.isArray(ordersSent) ? ordersSent : []
  } catch (error) {
    return []
  }
}

const writeStoredOrdersSent = (ordersSent) => {
  if (typeof localStorage === 'undefined') return

  localStorage.setItem('ordersSent', JSON.stringify(ordersSent))
}

const { isExpressPrepayment, expressPrepaymentScope } = require('../helpers/expressPrepayment')
const CHECKOUT_ATTEMPT_UNRESOLVED = 'CHECKOUT_ATTEMPT_UNRESOLVED'
// A remount shares this live guard; persisted/reloaded attempts have no surviving request.
const liveDeliveryCheckouts = new WeakSet()
const liveTableCheckouts = new WeakSet()
const liveExpressPrepayments = new WeakSet()
const tableDraftFields = [...tableCheckoutDraftFields, 'clientOrderAuthRedirect']
const tableKey = ({ shopId, servicePointId }) => `${shopId}:${servicePointId}`
const deliveryConfirmations = new WeakMap()
const deliveryTrackingResults = new WeakMap()
const trackingIdentity = (root, state) => [root.cart || state, root.users?.user?.shopid,
  root.users?.user?.id, root.users?.user?.session_subject, root.authenticated]
const sameIdentity = (left, right) => left.every((value, index) => value === right[index])
const trackingCustomerIdentity = root => {
  const customer = root.customer
  const session = customer?.session
  return [customer, customer?.epoch, customer?.shopId, session?.subject, session?.shopId, session?.customerId,
    Boolean(session && typeof session.customerId === 'string' && /^[1-9]\d{0,19}$/.test(session.customerId) &&
      /^[a-f0-9]{64}$/i.test(session.csrfToken) && Date.parse(session.expiresAt) > Date.now())]
}
const trackingCustomerCurrent = (root, authority) => !authority ||
  (sameIdentity(authority.identity, trackingCustomerIdentity(root)) && authority.identity[2] === authority.shopId &&
    authority.identity[3] === 'customer' && authority.identity[4] === authority.shopId &&
    authority.identity[5] === authority.customerId && authority.identity[6] === true)
const trackingRecord = (store, state, rootState, commit) => {
  let record = deliveryConfirmations.get(state)
  if (record) return record
  record = { generation: state.deliveryTrackingGeneration, confirmation: null, pending: null }
  record.advance = () => {
    record.confirmation = null
    record.generation++
    commit('DELIVERY_TRACKING_GENERATION', record.generation)
  }
  deliveryConfirmations.set(state, record)
  if (typeof store.watch === 'function') {
    // Synchronous invalidation also catches A -> B -> A within a single render tick.
    record.stop = store.watch(root => [...trackingIdentity(root, state),
      root.cart?.clientOrderToken, root.cart?.clientOrderPayload, root.cart?.clientOrderSignature], (next, previous) => {
      if (!sameIdentity(next.slice(0, 5), previous.slice(0, 5)) ||
        next.some((value, index) => index >= 5 && value !== previous[index] && (value != null || record.pending))) record.advance()
      if (next[0] !== state) { record.stop(); record.stopCustomer() }
    }, { sync: true })
    // SESSION refresh keeps authority; owner/epoch/clear transitions do not, even away and back.
    record.stopCustomer = store.watch(trackingCustomerIdentity, (next, previous) => {
      if (record.customerAuthority && !sameIdentity(next, previous)) record.advance()
    }, { sync: true })
  }
  return record
}
const trackingFrameCurrent = (store, rootState, state, record, frame) =>
  record.generation === frame.generation && sameIdentity(frame.identity, trackingIdentity(store.state || rootState, state)) &&
  trackingCustomerCurrent(store.state || rootState, frame.customerAuthority)
const trackingConfirmation = (store, rootState, state, record) => {
  const context = record.confirmation
  return context && trackingFrameCurrent(store, rootState, state, record, context) ? context : null
}
const SAFE_PREWRITE_ERROR_CODES = new Set([
  'LOYALTY_REQUOTE_REQUIRED', 'LOYALTY_INSUFFICIENT_POINTS', 'LOYALTY_REWARD_UNAVAILABLE', 'LOYALTY_REWARD_CONDITIONS',
  'LOYALTY_DISABLED', 'LOYALTY_NOT_FOUND', 'LOYALTY_NOT_STACKABLE', 'LOYALTY_COUNTER_PAYMENT_REQUIRED', 'LOYALTY_GIFT_UNAVAILABLE',
  'CHECKOUT_REQUEST_INVALID',
  'WEIGHT_INVALID', 'WEIGHT_REQUIRED', 'WEIGHT_UNEXPECTED',
  'WEIGHTED_PRODUCT_STOCK', 'WEIGHTED_PRODUCT_CUSTOMIZATION', 'WEIGHTED_PRODUCT_PRICE',
  'INSUFFICIENT_STOCK',
  'KITCHEN_CLOSED',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_UNAVAILABLE',
  'SHOP_NOT_FOUND',
  'MOLLIE_NOT_CONNECTED', 'MOLLIE_QR_SESSION_REJECTED', 'MOLLIE_QR_CONFIGURATION', 'MOLLIE_AMOUNT_INVALID', 'PAYMENT_PROVIDER_CHANGED',
  'STRIPE_CONNECT_INCOMPLETE',
  'STRIPE_PAYMENT_DISABLED',
  'DELIVERY_DISABLED',
  'DELIVERY_ADDRESS_INVALID',
  'DELIVERY_OUT_OF_RANGE',
  'DELIVERY_MINIMUM_NOT_MET',
  'DELIVERY_REQUEST_INVALID',
  'DELIVERY_FORBIDDEN',
])

const isSafePrewriteErrorCode = (code) =>
  typeof code === 'string' &&
  (code.startsWith('CUSTOMIZATION_') || SAFE_PREWRITE_ERROR_CODES.has(code))

const normalizeErrorMessage = (message) =>
  String(message || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()

const isAlreadyProcessedStripeReplay = (error) =>
  Number(error?.status) === 409 &&
  error?.orderId &&
  (error?.code === 'CHECKOUT_ALREADY_PROCESSED' ||
    normalizeErrorMessage(error?.message).includes(
      'commande a deja ete traitee'
    ))

const readAuthToken = () =>
  typeof localStorage === 'undefined' ? '' : localStorage.getItem('token')

const buildCheckoutPayload = (params, clientOrderToken) => ({
  ...(params.customerSession && params.customerSession.subject === 'loyalty' ? { loyalty_phone: true } : {}),
  ...(params.loyaltyGiftRewardId ? { loyalty_gift_reward_id: params.loyaltyGiftRewardId } : {}),
  ...(params.loyaltyMemberId ? { loyalty_member_id: params.loyaltyMemberId } : {}),
  ...(params.loyaltyRewardId ? {
    loyalty_reward_id: params.loyaltyRewardId,
    loyalty_confirmed: params.loyaltyConfirmed === true,
    ...(params.loyaltyExpectedDiscountCents !== undefined && { loyalty_expected_discount_cents: params.loyaltyExpectedDiscountCents }),
    ...(params.loyaltyExpectedPointsCost !== undefined && { loyalty_expected_points_cost: params.loyaltyExpectedPointsCost }),
    ...(params.loyaltyProgramVersion !== undefined && { loyalty_program_version: params.loyaltyProgramVersion }),
  } : {}),
  client_order_token: clientOrderToken,
  expected_total: roundPrice(
    params.total == null ? params.expected_total : params.total
  ),
  ...(params.discountType
    ? { discount_type: params.discountType }
    : {}),
  ...(params.discountValue != null
    ? { discount_value: params.fulfillmentType === 'delivery' ? params.discountValue : roundPrice(params.discountValue) }
    : {}),
  customer: params.customer,
  ...(params.servicePointId || params.service_point_id
    ? { service_point_id: params.servicePointId || params.service_point_id }
    : { customerID: params.customerID }),
  ...(isExpressPrepayment(params.payment) ? { payment_mode: params.payment } : { payment: params.payment }),
  ...(params.mollieBankMethod && { mollie_bank_method: params.mollieBankMethod }),
  is_takeaway: params.isTakeaway === true,
  ...(params.requestedReadyTime && { requested_ready_time: params.requestedReadyTime }),
  remark: params.remark,
  phone: params.phone,
  ...(params.source ? { source: params.source } : {}),
  items: buildCheckoutItems(params.dataCart),
  ...(params.fulfillmentType === 'delivery' ? {
    fulfillment_type: 'delivery',
    delivery_quote_token: params.deliveryQuoteToken,
    address_resolution_token: params.addressResolutionToken,
    delivery_confirmation_secret: params.deliveryConfirmationSecret,
    delivery_address_details: deliveryDetails(params.deliveryDetails),
  } : params.fulfillmentType ? { fulfillment_type: params.fulfillmentType } : {}),
})

const cloneCheckoutCart = (cart) => {
  if (!Array.isArray(cart)) return null
  return JSON.parse(JSON.stringify(cart))
}

const buildCheckoutAttemptPayload = (params, publicPayload) => ({
  ...publicPayload,
  ...(params.expressPrepaymentScope && { expressPrepaymentScope: params.expressPrepaymentScope }),
  dataCart: cloneCheckoutCart(params.dataCart),
  stripe: params.stripe === true,
  ...(params.tableCheckout === true && { tableCheckoutProtocol: 1 }),
  ...(params.qrPaymentProvider ? { qrPaymentProvider: params.qrPaymentProvider } : {}),
  ...(params.fulfillmentType === 'delivery' && params.deliveryAddressSnapshot ? { deliveryAddressSnapshot: {
    street: params.deliveryAddressSnapshot.street, postalCode: params.deliveryAddressSnapshot.postalCode,
    city: params.deliveryAddressSnapshot.city, country: params.deliveryAddressSnapshot.country,
  } } : {}),
  ...(params.customerSession ? { customerContextId: params.customerSession.customerId,
    customerContextShopId: params.customerSession.shopId } : {}),
  ...(params.customerSession && params.customerSession.subject === 'loyalty' ? { customerContextSubject: 'loyalty', loyaltyContextMemberId: params.customerSession.memberId } : {}),
})

const publicAttemptPayload = (payload) => {
  const { dataCart, stripe, tableCheckoutProtocol, qrPaymentProvider, customerContextId, customerContextShopId, customerContextSubject, loyaltyContextMemberId, deliveryAddressSnapshot, expressPrepaymentScope, ...body } = payload
  return JSON.parse(JSON.stringify(body))
}

const buildCheckoutError = (error) => {
  const responseData = error?.response?.data
  const domainData =
    responseData && responseData.data && typeof responseData.data === 'object'
      ? responseData.data
      : {}

  return {
    status: error?.response?.status || responseData?.code || null,
    code: domainData.code || error?.code || null,
    message:
      responseData?.message ||
      error?.message ||
      'Impossible d’envoyer la commande.',
    ...domainData,
  }
}

const clearCheckoutAttempt = (dispatch) => {
  dispatch('set/clientOrderToken', null)
  dispatch('set/clientOrderSignature', null)
  dispatch('set/clientOrderPayload', null)
  dispatch('set/clientOrderOrderId', null)
  dispatch('set/clientOrderAuthRedirect', false)
  dispatch('set/clientOrderStatus', 'idle')
}

const unresolvedCheckoutResult = (state) => ({
  ok: false,
  data: null,
  error: {
    code: CHECKOUT_ATTEMPT_UNRESOLVED,
    message:
      'La tentative de commande précédente doit être résolue avant de modifier la commande.',
    attempt_payload: state.clientOrderPayload,
    attempt_order_id: state.clientOrderOrderId,
  },
})

const tableTransport = (dispatch, rootState, expected, current) => createQrCheckoutTransport({
  ensure: options => dispatch('users/ensureTableCheckoutSession', { expected, ...options }, { root: true }),
  readToken: () => rootState.users?.user?.token,
  current,
})

// Fonction pour supprimer les commandes qui ne sont pas du jour
const removeOldOrders = () => {
  const todayOrders = filterTodayOrderEntries(readStoredOrdersSent())

  // Réécrire dans le localStorage uniquement les commandes du jour
  writeStoredOrdersSent(todayOrders)
  return todayOrders
}

export const state = () => ({
  dataCart: null,
  indexCart: 0,
  totalCart: 0,
  insertId: 0,
  allOrdersSent: [],
  message: '',
  clientOrderToken: null,
  clientOrderSignature: null,
  clientOrderPayload: null,
  clientOrderOrderId: null,
  clientOrderAuthRedirect: false,
  clientOrderStatus: 'idle',
  tableCheckoutScope: null,
  tableCheckoutDrafts: {},
  tableCheckoutReceipt: null,
  deliveryTrackingGeneration: 0,
})

removeOldOrders()
export const mutations = {
  ...defaultMutations(state()),
  DELIVERY_TRACKING_GENERATION(state, generation) {
    state.deliveryTrackingGeneration = generation
  },
  MARK_CHECKOUT_AUTH_REDIRECT(currentState, active) {
    currentState.clientOrderAuthRedirect = active === true
  },
  BIND_TABLE_CHECKOUT(state, { shopId, servicePointId, previous, savedDraft }) {
    const next = { shopId: Number(shopId), servicePointId: Number(servicePointId) }
    if (![next.shopId, next.servicePointId].every(id => Number.isSafeInteger(id) && id > 0)) return
    const current = state.tableCheckoutScope || previous
    if (!sameTableCheckout(current, next)) {
      const drafts = { ...state.tableCheckoutDrafts }
      if (current && (state.dataCart?.length || state.clientOrderToken || state.tableCheckoutReceipt)) {
        drafts[tableKey(current)] = Object.fromEntries(tableDraftFields.map(field => [field, state[field]]))
      }
      const key = tableKey(next)
      const draft = savedDraft || drafts[key]
      const defaults = initialCartState()
      for (const field of tableDraftFields) state[field] = draft?.[field] ?? defaults[field]
      delete drafts[key]
      state.tableCheckoutDrafts = drafts
    }
    // Keep the object identity stable across renewal so an active request can finish.
    if (!sameTableCheckout(state.tableCheckoutScope, next)) state.tableCheckoutScope = next
  },
  FINALIZE_TABLE_CHECKOUT(state, receipt) {
    const defaults = initialCartState()
    for (const field of tableDraftFields) state[field] = defaults[field]
    state.tableCheckoutReceipt = receipt
  },
  HYDRATE_ORDERS_SENT(state) {
    state.allOrdersSent = getOrderIds(removeOldOrders())
  },
  ADD_ORDER_SENT(state, insertId) {
    const todayOrders = removeOldOrders()
    const nextOrders = appendOrderSentEntry(todayOrders, insertId)
    writeStoredOrdersSent(nextOrders)
    state.allOrdersSent = getOrderIds(nextOrders)
  },
}

const initialCartState = state

export const plugins = [EasyAccess()]
export const actions = {
  bindTableCheckout({ commit }, scope) {
    const savedDraft = typeof localStorage === 'undefined' ? null : loadTableCheckoutDraft(localStorage, scope)
    commit('BIND_TABLE_CHECKOUT', { ...scope, savedDraft })
  },
  finalizeTableCheckout({ state, rootState, commit }, { orderId, orderNumber, token }) {
    if (!hasOrderId(orderId) || !token || token !== state.clientOrderToken ||
        (state.clientOrderOrderId && Number(state.clientOrderOrderId) !== Number(orderId)) ||
        !sameTableCheckout(state.tableCheckoutScope, tableCheckoutIdentity(rootState.users?.user))) return false
    commit('FINALIZE_TABLE_CHECKOUT', { orderId, ...(orderNumber && { orderNumber }) })
    commit('ADD_ORDER_SENT', orderId)
    return true
  },
  qrPaymentRequest({ state, rootState, dispatch }, { path, method = 'get', payload = null }) {
    const expected = tableCheckoutIdentity(rootState.users?.user)
    const scope = state.tableCheckoutScope || expected
    const token = state.clientOrderToken
    const current = () => Boolean(token && token === state.clientOrderToken && sameTableCheckout(scope, expected) &&
      sameTableCheckout(expected, tableCheckoutIdentity(rootState.users?.user)) &&
      (!state.tableCheckoutScope || sameTableCheckout(scope, state.tableCheckoutScope)))
    const request = tableTransport(dispatch, rootState, scope, current)
    return request(options => {
      const config = { ...options, headers: { ...options.headers, 'X-Checkout-Token': token } }
      return method === 'get' ? this.$axios.get(path, config) : this.$axios.post(path, payload, config)
    })
  },
  hasDeliveryTrackingConfirmation({ state, rootState, commit }) {
    return Boolean(trackingConfirmation(this, rootState, state, trackingRecord(this, state, rootState, commit)))
  },
  deliveryTrackingContext({ state, rootState, commit }, data) {
    const record = trackingRecord(this, state, rootState, commit)
    const result = data && deliveryTrackingResults.get(data)
    if (!result || result.record !== record ||
      !trackingFrameCurrent(this, rootState, state, record, result)) return null
    const context = trackingConfirmation(this, rootState, state, record)
    return { generation: record.generation, shopId: rootState.users?.user?.shopid, confirmationId: context?.id || null,
      isCurrent: () => trackingFrameCurrent(this, rootState, state, record, result) }
  },
  async rotateDeliveryTracking({ state, rootState, commit }, expectedId) {
    const record = trackingRecord(this, state, rootState, commit)
    const context = trackingConfirmation(this, rootState, state, record)
    const current = () => Boolean(context) && (!expectedId || context.id === expectedId) &&
      trackingConfirmation(this, rootState, state, record) === context
    if (!current() || context.busy) throw Object.assign(new Error('Confirmation privee indisponible.'), { isCurrent: current })
    context.busy = true
    if (!context.key) context.key = uuidv4()
    try {
      const result = await buildTrackingApi({ baseURL: process.env.privateURL }).rotate({ deliveryId: context.deliveryId,
        idempotencyKey: context.key, privateCheckoutContext: context.privateCheckoutContext })
      if (!current()) return { discarded: true, isCurrent: current }
      context.key = null
      return { ...result, isCurrent: current }
    } catch (error) {
      if (!current()) return { discarded: true, isCurrent: current }
      throw Object.assign(error, { isCurrent: current })
    } finally { context.busy = false }
  },
  setTotal({ dispatch }, params) {
    dispatch('set/totalCart', params)
  },
  setIndex({ dispatch }, params) {
    dispatch('set/indexCart', params)
  },
  setTocart({ dispatch }, params) {
    dispatch('set/dataCart', params)
  },
  hydrateOrdersSent({ commit }) {
    commit('HYDRATE_ORDERS_SENT')
  },
  markOrderSent({ commit }, insertId) {
    commit('ADD_ORDER_SENT', insertId)
  },
  async previewLoyaltyReward({ dispatch, rootState }, params) {
    const user = rootState.users?.user
    const endpoint = '/baseurl/api/v1/orders/checkout/loyalty-preview'
    const payload = buildCheckoutPayload(params, 'loyalty-preview')
    try {
      const response = params.customerSession
        ? await dispatch('delivery/checkoutRequest', { endpoint, payload, customerSession: params.customerSession }, { root: true })
        : await this.$axios.post(endpoint, payload, {
          skipGlobalErrorNotification: true,
          headers: { Authorization: `Bearer ${user?.token || readAuthToken()}` },
        })
      return response?.data?.data || null
    } catch (failure) {
      const data = failure?.response?.data
      const code = data?.data?.code || data?.error || failure.code
      throw Object.assign(new Error(data?.message || failure.message), { code })
    }
  },
  async checkoutOrder({ state, rootState, dispatch, commit }, params = {}) {
    const stripe = params.stripe === true
    const prepaid = isExpressPrepayment(params.retryOriginal === true ? state.clientOrderPayload?.payment_mode : params.payment)
    const cashierScope = prepaid ? expressPrepaymentScope(rootState.users?.user) : null
    if (prepaid && (!cashierScope || liveExpressPrepayments.has(state) ||
      (params.retryOriginal === true && state.clientOrderPayload.expressPrepaymentScope !== cashierScope))) {
      return unresolvedCheckoutResult(state)
    }
    const signature = params.retryOriginal === true
      ? state.clientOrderSignature : buildCheckoutIntentSignature(params)
    const previousAttemptStatus = state.clientOrderStatus || 'idle'
    const previousOrderId = state.clientOrderOrderId
    const deliveryAttempt = params.fulfillmentType === 'delivery' || state.clientOrderPayload?.fulfillment_type === 'delivery'
    const table = !deliveryAttempt && tableCheckoutIdentity(rootState.users?.user)
    const isTableReplay = Boolean(table && (params.retryOriginal === true ||
      ['uncertain', 'pending', 'accepted'].includes(previousAttemptStatus)))
    if (params.tableCheckout === true && !table) {
      return { ok: false, data: null, error: buildCheckoutError(
        qrCheckoutError('QR_TABLE_REQUIRED', 'Reconnectez-vous à votre table pour reprendre le panier.')) }
    }
    if (table) {
      if (liveTableCheckouts.has(state)) return unresolvedCheckoutResult(state)
      if (!state.tableCheckoutScope) commit('BIND_TABLE_CHECKOUT', { ...table, previous: table })
      if (!sameTableCheckout(state.tableCheckoutScope, table) ||
          (params.servicePointId != null && Number(params.servicePointId) !== table.servicePointId)) {
        return { ok: false, data: null, error: buildCheckoutError(
          qrCheckoutError('QR_TABLE_CHANGED', 'La table a changé. Retrouvez votre panier en rescannant son QR code.')) }
      }
    }
    const tracking = deliveryAttempt ? trackingRecord(this, state, rootState, commit) : null
    if (deliveryAttempt && (liveDeliveryCheckouts.has(state) ||
      (previousAttemptStatus === 'pending' && params.retryOriginal !== true))) return unresolvedCheckoutResult(state)
    if (params.customerSession && params.customerSession.shopId !== rootState.users?.user?.shopid) return unresolvedCheckoutResult(state)
    if (params.customerSession && params.customerSession.subject === 'loyalty') {
      const user = rootState.users && rootState.users.user || {}
      const current = rootState.loyalty && rootState.loyalty.phoneSession
      if (params.fulfillmentType === 'delivery' || user.session_subject !== 'service_point' || (user.source || user.order_source) !== 'table_qr'
        || !current || current.customerId !== params.customerSession.customerId || current.memberId !== params.customerSession.memberId
        || current.shopId !== params.customerSession.shopId || !current.csrfToken) return unresolvedCheckoutResult(state)
    }
    const isFirstAttempt =
      previousAttemptStatus === 'idle' &&
      !state.clientOrderToken &&
      !previousOrderId
    let clientOrderToken = state.clientOrderToken

    if (clientOrderToken && state.clientOrderSignature !== signature) {
      const isConfirmedReprice =
        params.repriceConfirmation === true &&
        state.clientOrderStatus === 'reprice_required'
      const canSafelyReplace = ['idle', 'prewrite_rejected'].includes(
        state.clientOrderStatus
      )

      if (!isConfirmedReprice && !canSafelyReplace) {
        return unresolvedCheckoutResult(state)
      }
      if (!isConfirmedReprice) {
        clearCheckoutAttempt(dispatch)
        clientOrderToken = null
      }
    }
    if (state.clientOrderStatus === 'reprice_required' && params.fulfillmentType === 'delivery' && params.repriceConfirmation !== true) return unresolvedCheckoutResult(state)

    if (!clientOrderToken) {
      clientOrderToken = uuidv4()
      dispatch('set/clientOrderToken', clientOrderToken)
    }

    const originalPayload = state.clientOrderPayload
    if (isTableReplay && !originalPayload) return unresolvedCheckoutResult(state)
    const preserveDeliveryAttempt = originalPayload && originalPayload.fulfillment_type === 'delivery' &&
      !['idle', 'prewrite_rejected', 'reprice_required'].includes(previousAttemptStatus)
    const payload = preserveDeliveryAttempt || params.retryOriginal === true || isTableReplay
      ? publicAttemptPayload(originalPayload)
      : buildCheckoutPayload({ ...params, ...(table ? { servicePointId: table.servicePointId } : {}), ...(params.fulfillmentType === 'delivery' ? {
        deliveryConfirmationSecret: originalPayload && originalPayload.delivery_confirmation_secret || createDeliveryConfirmationSecret(),
      } : {}) }, clientOrderToken)
    const onlineProvider = qrProvider(originalPayload, params.qrPaymentProvider)
    const endpoint = stripe ? qrPaymentEndpoint(onlineProvider) : '/baseurl/api/v1/orders/checkout'

    dispatch('set/clientOrderSignature', signature)
    if (!preserveDeliveryAttempt && params.retryOriginal !== true && !isTableReplay) dispatch(
      'set/clientOrderPayload', buildCheckoutAttemptPayload({
        ...params, ...(table && { tableCheckout: true }), expressPrepaymentScope: cashierScope,
      }, payload))
    if (payload.fulfillment_type === 'delivery') liveDeliveryCheckouts.add(state)
    dispatch('set/clientOrderAuthRedirect', false)
    dispatch('set/clientOrderStatus', 'pending')
    const customerAuthority = tracking && state.clientOrderPayload?.customerContextId ? {
      identity: trackingCustomerIdentity(rootState), customerId: state.clientOrderPayload.customerContextId,
      shopId: state.clientOrderPayload.customerContextShopId,
    } : null
    const trackingFrame = tracking && { generation: tracking.generation, identity: trackingIdentity(rootState, state),
      token: payload.client_order_token, payload: state.clientOrderPayload, customerAuthority }
    if (tracking) { tracking.pending = trackingFrame; tracking.customerAuthority = customerAuthority }
    const currentTracking = () => tracking && trackingFrameCurrent(this, rootState, state, tracking, trackingFrame) &&
      state.clientOrderToken === trackingFrame.token && state.clientOrderPayload === trackingFrame.payload
    const tableScope = state.tableCheckoutScope
    const currentTable = () => state.tableCheckoutScope === tableScope &&
      state.clientOrderToken === clientOrderToken && sameTableCheckout(table, tableCheckoutIdentity(rootState.users?.user))
    const currentCashier = () => !prepaid || (state.clientOrderToken === clientOrderToken &&
      expressPrepaymentScope(rootState.users?.user) === cashierScope)
    if (table) liveTableCheckouts.add(state)
    if (prepaid) liveExpressPrepayments.add(state)
    try {
      if (table) {
        const request = tableTransport(dispatch, rootState, table, currentTable)
        const attemptConfigs = options => ({ ...options,
          headers: { ...options.headers, 'X-Checkout-Token': clientOrderToken } })
        const loyalty = params.customerSession
        const data = await recoverQrCheckout({
          reconcileFirst: isTableReplay,
          provider: stripe ? onlineProvider : 'counter',
          canReplay: !originalPayload?.customerContextId || Boolean(loyalty),
          canReplayMissing: !isTableReplay || originalPayload.tableCheckoutProtocol === 1,
          lookup: () => request(options => this.$axios.get('/baseurl/api/v1/orders/checkout/qr-table', attemptConfigs(options))),
          post: () => request(options => {
            const config = attemptConfigs(options)
            if (loyalty) {
              config.withCredentials = true
              config.headers['X-CSRF-Token'] = loyalty.csrfToken
            }
            return this.$axios.post(endpoint, payload, config)
          }),
          resumeMollie: orderId => request(options => this.$axios.get(`${qrPaymentEndpoint('mollie')}/${orderId}`, attemptConfigs(options))),
        })
        if (!currentTable()) return { ok: false, data: null, error: null }
        dispatch('set/clientOrderOrderId', data.orderId)
        dispatch('set/clientOrderStatus', ['accepted', 'paid', 'counter'].includes(data.state) ? 'accepted' : 'stripe_prepared')
        return { ok: true, data, error: null }
      }
      const response = payload.fulfillment_type === 'delivery' || params.customerSession
        ? await dispatch('delivery/checkoutRequest', { endpoint, payload, customerSession: params.customerSession }, { root: true })
        : await this.$axios.post(endpoint, payload, {
        ...(payload.mollie_bank_method && { skipGlobalErrorNotification: true }),
        headers: {
          Authorization: `Bearer ${readAuthToken()}`,
        },
      })
      if (!currentCashier()) return { ok: false, data: null, error: null }
      let data = response && response.data ? response.data.data : null
      if (prepaid && !hasOrderId(data?.orderId)) throw new Error('Impossible de vérifier la commande à encaisser.')
      const trackingCurrent = currentTracking()
      if (tracking) tracking.pending = null
      if (tracking && data) {
        if (trackingCurrent) {
          if (data.delivery?.id) {
            tracking.advance()
            tracking.confirmation = { id: uuidv4(), generation: tracking.generation, identity: trackingFrame.identity,
              customerAuthority: trackingFrame.customerAuthority,
              deliveryId: data.delivery.id, privateCheckoutContext: { clientOrderToken: trackingFrame.token,
                confirmationSecret: payload.delivery_confirmation_secret }, busy: false, key: null }
          }
          deliveryTrackingResults.set(data, { record: tracking, generation: tracking.generation, identity: trackingFrame.identity,
            customerAuthority: trackingFrame.customerAuthority })
        } else {
          const { tracking_url: ignoredTrackingUrl, ...financialData } = data
          data = financialData
        }
      }
      if (!prepaid && data && data.orderId && (!payload.mollie_bank_method || data.state === 'paid')) {
        commit('ADD_ORDER_SENT', data.orderId)
      }
      dispatch('set/message', response?.data?.message || '')
      if (stripe) {
        if (data && data.orderId) {
          dispatch('set/clientOrderOrderId', data.orderId)
        }
        dispatch('set/clientOrderStatus', 'stripe_prepared')
      } else {
        clearCheckoutAttempt(dispatch)
        if (!prepaid) dispatch('notifications/success', 'Commande envoyée avec succès.', {
          root: true,
        })
      }
      return { ok: true, data, error: null }
    } catch (error) {
      if (!currentCashier()) return { ok: false, data: null, error: null }
      const trackingCurrent = currentTracking()
      if (tracking) tracking.pending = null
      const checkoutError = buildCheckoutError(error)
      if (!checkoutError.code && typeof error?.response?.data?.error === 'string') checkoutError.code = error.response.data.error
      if (prepaid && params.retryOriginal === true && Number(checkoutError.status) === 409 &&
        checkoutError.code === 'COUNTER_CHECKOUT_CLOSED') {
        clearCheckoutAttempt(dispatch)
        return { ok: true, data: { checkoutClosed: true, message: checkoutError.message }, error: null }
      }
      if (table) {
        if (!currentTable()) return { ok: false, data: null, error: null }
        const canEdit = !previousOrderId && ((!isTableReplay && !error.qrRecoveryAttempted) || error.qrCheckoutVerifiedMissing)
        const reprice = canEdit && checkoutError.code === 'ORDER_REPRICE_REQUIRED'
        const rejected = canEdit && isSafePrewriteErrorCode(checkoutError.code)
        const status = reprice ? 'reprice_required' : rejected ? 'prewrite_rejected' : previousOrderId ? 'stripe_prepared' : 'uncertain'
        dispatch('set/clientOrderStatus', status)
        if (!reprice && !rejected && !checkoutError.status && !isTableSessionError(checkoutError)) {
          checkoutError.message = 'La commande n’a pas pu être confirmée. Votre panier est conservé.'
        }
        return { ok: false, data: null, error: checkoutError }
      }
      if (payload.fulfillment_type === 'delivery' && checkoutError.checkout_resolved === true && checkoutError.orderId &&
        ['paid', 'refunded'].includes(checkoutError.payment_status)) {
        commit('ADD_ORDER_SENT', checkoutError.orderId)
        clearCheckoutAttempt(dispatch)
        const data = { orderId: checkoutError.orderId, checkout_resolved: true, payment_status: checkoutError.payment_status }
        if (trackingCurrent) deliveryTrackingResults.set(data, { record: tracking, generation: tracking.generation, identity: trackingFrame.identity,
          customerAuthority: trackingFrame.customerAuthority })
        return { ok: true, data, error: null }
      }
      if (stripe && payload.fulfillment_type !== 'delivery' && isAlreadyProcessedStripeReplay(checkoutError)) {
        commit('ADD_ORDER_SENT', checkoutError.orderId)
        clearCheckoutAttempt(dispatch)
        dispatch('set/message', checkoutError.message)
        return { ok: false, data: null, error: checkoutError }
      }

      const isAuthenticationRejection = [401, 403].includes(
        Number(checkoutError.status)
      )
      const unsafeAuthenticationStatus =
        previousOrderId || previousAttemptStatus === 'stripe_prepared'
          ? 'stripe_prepared'
          : 'uncertain'
      const status = isAuthenticationRejection
        ? isFirstAttempt
          ? 'prewrite_rejected'
          : unsafeAuthenticationStatus
        : state.clientOrderOrderId
        ? 'stripe_prepared'
        : ['ORDER_REPRICE_REQUIRED', 'DELIVERY_QUOTE_CHANGED'].includes(checkoutError.code)
        ? 'reprice_required'
        : isSafePrewriteErrorCode(checkoutError.code)
        ? 'prewrite_rejected'
        : 'uncertain'
      dispatch('set/clientOrderStatus', status)
      dispatch('set/message', checkoutError.message)
      return { ok: false, data: null, error: checkoutError }
    } finally {
      liveDeliveryCheckouts.delete(state)
      if (table) liveTableCheckouts.delete(state)
      if (prepaid) liveExpressPrepayments.delete(state)
    }
  },
  retryCheckout({ state, rootState, dispatch }) {
    const payload = state.clientOrderPayload
    const table = tableCheckoutIdentity(rootState.users?.user) && payload?.fulfillment_type !== 'delivery'
    if (!payload || !state.clientOrderToken || liveDeliveryCheckouts.has(state) || liveExpressPrepayments.has(state) ||
      liveTableCheckouts.has(state) ||
      (!table && state.clientOrderStatus === 'pending' && payload.fulfillment_type !== 'delivery' &&
        !isExpressPrepayment(payload.payment_mode))) return unresolvedCheckoutResult(state)
    const customer = rootState.customer
    let session = null
    if (payload.customerContextId) {
      const shopId = rootState.users.user.shopid
      const subject = payload.customerContextSubject || 'customer'
      session = subject === 'loyalty' ? rootState.loyalty && rootState.loyalty.phoneSession : customer && customer.shopId === shopId ? customer.session : null
      if (!session || session.subject !== subject || session.shopId !== shopId || payload.customerContextShopId !== shopId ||
        (subject === 'loyalty' && session.memberId !== payload.loyaltyContextMemberId) ||
        session.customerId !== payload.customerContextId || !session.csrfToken) {
        if (!table) return unresolvedCheckoutResult(state)
        session = null
      }
    }
    return dispatch('checkoutOrder', { retryOriginal: true, stripe: payload.stripe === true, customerSession: session, tableCheckout: Boolean(table) })
  },
  checkoutCounterPayBefore({ dispatch }, params = {}) {
    return dispatch('checkoutOrder', {
      ...params,
      payment: buildCounterPayBeforePayment(params.payment),
      stripe: false,
    })
  },
  abandonCheckout({ state, dispatch }, options = {}) {
    if (
      options.safe !== true &&
      (state.clientOrderOrderId ||
        ['pending', 'uncertain', 'stripe_prepared'].includes(
          state.clientOrderStatus
        ))
    ) {
      return unresolvedCheckoutResult(state)
    }

    clearCheckoutAttempt(dispatch)
    return { ok: true, data: null, error: null }
  },
  markCheckoutAuthRedirect({ dispatch }, active = true) {
    dispatch('set/clientOrderAuthRedirect', active === true)
    return { ok: true, data: null, error: null }
  },
  completeCheckout({ dispatch }) {
    clearCheckoutAttempt(dispatch)
    return { ok: true, data: null, error: null }
  },
  async cancelStripeCheckout({ dispatch, state, rootState }, input) {
    const { orderId, onlyUnprocessed = false } = typeof input === 'object' && input !== null ? input : { orderId: input }
    if (!orderId) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'STRIPE_ORDER_ID_REQUIRED',
          message: 'La commande Stripe à annuler est introuvable.',
        },
      }
    }

    try {
      const provider = qrProvider(state?.clientOrderPayload)
      const path = `${qrPaymentEndpoint(provider)}/${orderId}/cancel`
      const payload = onlyUnprocessed ? { onlyUnprocessed } : {}
      const response = tableCheckoutIdentity(rootState?.users?.user)
        ? await dispatch('qrPaymentRequest', { path, payload, method: 'post' })
        : await this.$axios.post(path, payload,
        {
          skipGlobalErrorNotification: true,
          headers: { Authorization: `Bearer ${readAuthToken()}`, ...(state?.clientOrderToken && { 'X-Checkout-Token': state.clientOrderToken }) },
        }
      )
      const data = response?.data?.data
      const canceled = provider === 'mollie' ? data?.state === 'canceled' : data?.canceled === true
      const table = tableCheckoutIdentity(rootState?.users?.user)
      if (!canceled || (table && (response?.data?.success !== true || Number(data.orderId) !== Number(orderId)))) {
        return { ok: false, data: null, error: { message: 'L’annulation du paiement reste à vérifier.' } }
      }
      dispatch('set/message', response?.data?.message || '')
      return {
        ok: true,
        data,
        error: null,
      }
    } catch (error) {
      const checkoutError = buildCheckoutError(error)
      dispatch('set/message', checkoutError.message)
      return { ok: false, data: null, error: checkoutError }
    }
  },
  postOrder({ dispatch, commit }, params) {
    return this.$axios
      .post('/baseurl/api/v1/orders', params, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        console.log('NEw ORder Repoonse from Back ENd', response.data)
        dispatch('set/insertId', response.data.data.insertId)
        commit('ADD_ORDER_SENT', response.data.data.insertId)
        dispatch('set/message', response.data.message)
        dispatch('notifications/success', 'Commande envoyée avec succès.', {
          root: true,
        })
        return true
      })
      .catch((error) => {
        console.log('Error Post Order', error)
        dispatch('set/message', error.response.data.message)
        return false
      })
  },
  postDetailOrder({ dispatch }, params) {
    return this.$axios
      .post('/baseurl/api/v1/detailorder', params, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        dispatch('set/message', response.data.message)
        dispatch('notifications/success', 'Détail de commande ajouté.', {
          root: true,
        })
        return true
      })
      .catch((error) => {
        console.log('Error Detail Order', error.response)
        dispatch('set/message', error.response.data.message)
        return false
      })
  },
  createStripeQrTablePayment({ dispatch, commit }, params) {
    return this.$axios
      .post('/baseurl/api/v1/stripe/payment-intents/qr-table', params, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        const data = response.data.data
        if (data && data.orderId) {
          commit('ADD_ORDER_SENT', data.orderId)
        }
        return data
      })
      .catch((error) => {
        dispatch('set/message', error.response?.data?.message)
        dispatch(
          'notifications/error',
          error.response?.data?.message || 'Paiement Stripe indisponible.',
          { root: true }
        )
        return null
      })
  },
  markStripeOrderPayAtCounter({ dispatch, commit, state, rootState }, orderId) {
    const path = `${qrPaymentEndpoint(qrProvider(state?.clientOrderPayload))}/${orderId}/pay-at-counter`
    const table = tableCheckoutIdentity(rootState?.users?.user)
    const request = table ? dispatch('qrPaymentRequest', { path, payload: {}, method: 'post' })
      : this.$axios.post(path, {},
        {
          skipGlobalErrorNotification: true,
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            ...(state?.clientOrderToken && { 'X-Checkout-Token': state.clientOrderToken }),
          },
        }
      )
    return request
      .then((response) => {
        if (table) {
          const data = response?.data?.data
          if (response?.data?.success !== true || Number(data?.orderId) !== Number(orderId) ||
              !['counter', 'paid', 'awaiting_payment', 'open', 'canceled'].includes(data.state)) {
            return { error: 'La commande au comptoir reste à vérifier.' }
          }
          return data
        }
        commit('ADD_ORDER_SENT', orderId)
        dispatch('set/message', response.data.message)
        dispatch(
          'notifications/success',
          'Commande envoyée. Paiement au comptoir à la fin.',
          { root: true }
        )
        return true
      })
      .catch((error) => {
        const result = error.response?.data
        if (result?.data?.state && (!table || (Number(result.data.orderId) === Number(orderId) &&
            ['awaiting_payment', 'open', 'paid'].includes(result.data.state)))) return result.data
        const message = result?.message || 'Impossible d’envoyer la commande.'
        dispatch('set/message', message)
        return { error: message }
      })
  },
}
