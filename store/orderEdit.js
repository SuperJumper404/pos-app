import EasyAccess, { defaultMutations } from 'vuex-easy-access'
import {
  cartToOrderEditPayload,
  deliveryOrderEditTotal,
  editableOrderToCart,
  isOrderEditDirty,
} from '@/helpers/orderEdit'

export const state = () => ({
  active: false,
  orderId: null,
  orderNumber: '',
  contentRevision: null,
  originalCart: [],
  additionsOnly: false,
  originalOrderTotal: 0,
  originalTakeaway: false,
  takeaway: false,
  dirty: false,
  paymentProvider: null,
  paymentStatus: null,
  paymentRefresh: null,
  payment: null,
  delivery: null,
  deliveryAttempt: null,
  loading: false,
  beginRequestId: 0,
  message: '',
})

export const mutations = { ...defaultMutations(state()) }
export const plugins = [EasyAccess()]

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
})
const clone = (value) => JSON.parse(JSON.stringify(value || []))
const apiError = (error) => {
  const response = error && error.response && error.response.data
  const data = response && response.data && typeof response.data === 'object'
    ? response.data
    : {}

  return {
    status: error && error.response ? error.response.status : null,
    message:
      (response && response.message) ||
      error.message ||
      'Impossible de modifier la commande.',
    ...data,
  }
}

const clear = (dispatch) => {
  dispatch('set/active', false)
  dispatch('set/orderId', null)
  dispatch('set/orderNumber', '')
  dispatch('set/contentRevision', null)
  dispatch('set/originalCart', [])
  dispatch('set/additionsOnly', false)
  dispatch('set/originalOrderTotal', 0)
  dispatch('set/originalTakeaway', false)
  dispatch('set/takeaway', false)
  dispatch('set/dirty', false)
  dispatch('set/paymentProvider', null)
  dispatch('set/paymentStatus', null)
  dispatch('set/paymentRefresh', null)
  dispatch('set/payment', null)
  dispatch('set/delivery', null)
  dispatch('set/deliveryAttempt', null)
  dispatch('set/message', '')
}

const startSession = (dispatch, editable, cart) => {
  const order = editable.order || {}
  const additionsOnly = editable.additions_only === true

  dispatch('set/active', true)
  dispatch('set/orderId', Number(order.id))
  dispatch('set/orderNumber', String(order.ordernumber))
  dispatch('set/contentRevision', editable.content_revision)
  dispatch('set/originalCart', clone(cart))
  dispatch('set/additionsOnly', additionsOnly)
  dispatch('set/originalOrderTotal', additionsOnly ? Number(order.subtotal) : 0)
  const takeaway = [true, 1, '1'].includes(order.is_takeaway)
  dispatch('set/originalTakeaway', takeaway)
  dispatch('set/takeaway', takeaway)
  dispatch('set/dirty', false)
  dispatch('set/paymentProvider', order.payment_provider || null)
  dispatch('set/paymentStatus', order.payment_status)
  dispatch('set/paymentRefresh', null)
  dispatch('set/payment', null)
  const delivery = order.delivery_id == null ? null : {
    version: order.delivery_version,
    feeCents: order.delivery_fee_cents,
    discountType: order.discount_type,
    discountValue: order.discount_value,
  }
  dispatch('set/delivery', delivery)
  dispatch('set/deliveryAttempt', null)
  dispatch('cart/setTocart', clone(cart), { root: true })
  const total = additionsOnly ? 0 : Number(delivery ? order.subtotal_before_discount : order.subtotal)
  dispatch('cart/setTotal', total, { root: true })
  dispatch(
    'cart/setIndex',
    cart.reduce((total, line) => total + Number(line.qty || 0), 0),
    { root: true }
  )
}

export const actions = {
  invalidateBegin({ dispatch, state }) {
    const requestId = Number(state.beginRequestId || 0) + 1
    dispatch('set/beginRequestId', requestId)
    dispatch('set/loading', false)
    return requestId
  },

  async begin({ dispatch, rootState, state }, orderId) {
    const requestId = await dispatch('invalidateBegin')
    dispatch('set/loading', true)
    try {
      const response = await this.$axios.get(
        `/baseurl/api/v1/orders/${orderId}/edit`,
        { headers: authHeaders() }
      )
      if (state.beginRequestId !== requestId) {
        return { ok: false, data: null, error: null, cancelled: true }
      }
      if (
        !Array.isArray(rootState.products.dataProduct) ||
        rootState.products.dataProduct.length === 0
      ) {
        await dispatch('products/getProducts', null, { root: true })
      }
      if (state.beginRequestId !== requestId) {
        return { ok: false, data: null, error: null, cancelled: true }
      }
      const editable = response.data.data
      const cart = editable.additions_only === true ? [] : editableOrderToCart(
        editable,
        rootState.products.dataProduct || []
      )
      startSession(dispatch, editable, cart)
      return { ok: true, data: editable, error: null }
    } catch (error) {
      if (state.beginRequestId !== requestId) {
        return { ok: false, data: null, error: null, cancelled: true }
      }
      const normalized = apiError(error)
      dispatch('set/message', normalized.message)
      dispatch('notifications/error', normalized.message, { root: true })
      return { ok: false, data: null, error: normalized }
    } finally {
      if (state.beginRequestId === requestId) {
        dispatch('set/loading', false)
      }
    }
  },

  updateDirty({ dispatch, state, rootState }, cart) {
    const currentCart = cart || rootState.cart.dataCart || []
    const dirty =
      isOrderEditDirty(state.originalCart, currentCart) ||
      state.takeaway !== state.originalTakeaway
    dispatch('set/dirty', dirty)
    if (dirty) {
      dispatch('set/paymentRefresh', null)
      dispatch('set/payment', null)
    }
  },

  setTakeaway({ dispatch, rootState }, value) {
    if (rootState.orderEdit?.delivery || rootState.orderEdit?.additionsOnly) return
    dispatch('set/takeaway', value === true)
    return dispatch('updateDirty', rootState.cart.dataCart || [])
  },

  async save({ dispatch, state, rootState }) {
    if (state.loading) return { ok: false }
    const cart = Array.isArray(rootState.cart.dataCart)
      ? rootState.cart.dataCart
      : []
    if (state.delivery && !cart.length) {
      return { ok: false, error: { message: 'La commande en livraison doit contenir au moins un article.' } }
    }
    if (state.additionsOnly && !cart.length) {
      return { ok: false, error: { message: 'Choisissez au moins un article à ajouter.' } }
    }
    let payload = cartToOrderEditPayload({
      contentRevision: state.contentRevision,
      expectedTotal: state.delivery ? deliveryOrderEditTotal(rootState.cart.totalCart, state.delivery) : rootState.cart.totalCart,
      isTakeaway: state.takeaway,
      cart,
    })
    if (state.additionsOnly) payload.additions_only = true
    if (state.delivery) {
      if (!Number.isSafeInteger(state.delivery.feeCents) || !Number.isInteger(state.delivery.version)) {
        return { ok: false, error: { message: 'Les frais de livraison sont indisponibles. Rechargez la commande.' } }
      }
      payload = state.deliveryAttempt || {
        ...payload,
        delivery_edit_scope: 'items',
        delivery_expected_version: state.delivery.version,
        delivery_idempotency_key: require('uuid').v4(),
      }
      dispatch('set/deliveryAttempt', payload)
    }
    dispatch('set/loading', true)
    try {
      const response = await this.$axios.patch(
        `/baseurl/api/v1/orders/${state.orderId}/items`,
        payload,
        { headers: authHeaders() }
      )
      const data = response.data.data
      if (data && data.payment_refresh) {
        dispatch('set/contentRevision', data.content_revision)
        dispatch('set/originalCart', clone(cart))
        dispatch('set/originalTakeaway', state.takeaway)
        dispatch('set/dirty', false)
        dispatch('set/paymentStatus', data.payment_status)
        dispatch('set/paymentRefresh', data.payment_refresh)
        dispatch('set/payment', data.payment || null)
      } else {
        dispatch('complete')
      }
      return { ok: true, data, error: null }
    } catch (error) {
      const normalized = apiError(error)
      if (state.delivery && normalized.status >= 400 && normalized.status < 500) dispatch('set/deliveryAttempt', null)
      dispatch('set/message', normalized.message)
      if (normalized.payment_refresh) {
        dispatch('set/paymentRefresh', normalized.payment_refresh)
      }
      return { ok: false, data: null, error: normalized }
    } finally {
      dispatch('set/loading', false)
    }
  },

  async retryPayment({ dispatch, state }, requestedOrderId) {
    if (state.dirty) {
      const error = {
        code: 'ORDER_EDIT_UNSAVED_CHANGES',
        message: 'Enregistrez les modifications avant de relancer le paiement.',
      }
      dispatch('set/message', error.message)
      return { ok: false, data: null, error }
    }

    const orderId = Number(requestedOrderId || state.orderId)
    dispatch('set/loading', true)
    try {
      const response = await this.$axios.post(
        `/baseurl/api/v1/stripe/orders/${orderId}/replacement-payment`,
        {},
        { headers: authHeaders() }
      )
      const data = response.data.data
      dispatch('set/paymentRefresh', 'succeeded')
      dispatch('set/paymentStatus', 'requires_payment')
      dispatch('set/payment', data)
      return { ok: true, data, error: null }
    } catch (error) {
      const normalized = apiError(error)
      dispatch('set/message', normalized.message)
      return { ok: false, data: null, error: normalized }
    } finally {
      dispatch('set/loading', false)
    }
  },

  cancel({ dispatch, state }) {
    dispatch('invalidateBegin')
    const clearCart = state.active === true
    clear(dispatch)
    if (clearCart) {
      dispatch('cart/setTocart', null, { root: true })
      dispatch('cart/setTotal', 0, { root: true })
      dispatch('cart/setIndex', 0, { root: true })
    }
    return { ok: true, data: null, error: null }
  },

  complete({ dispatch }) {
    return dispatch('cancel')
  },
}
