import EasyAccess, { defaultMutations } from 'vuex-easy-access'
const { tableCheckoutIdentity, sameTableCheckout, createQrCheckoutTransport } = require('../helpers/qrCheckoutRecovery')
export const state = () => ({
  dataOrders: [],
  dataOrdersByUserId: [],
  tableOrdersScope: null,
  message: '',
  detailOrder: [],
  detailOrderRequestId: 0,
  AllDetailOrders: [],
  lastCreatedOrder: null,
  complementaryOrder: null,
})
export const mutations = { ...defaultMutations(state()) }
export const plugins = [EasyAccess()]
export const actions = {
  getAllOrder({ dispatch }) {
    return this.$axios
      .get(`/baseurl/api/v1/orders`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        const lastCreatedOrder = response.data.data
          .map(function (e) {
            return e.created
          })
          .sort()
          .reverse()[0]

        dispatch('set/lastCreatedOrder', lastCreatedOrder)
        dispatch('set/dataOrders', response.data.data)
        return true
      })
      .catch((error) => {
        const message = error?.response?.data?.message ||
          'Impossible de récupérer les commandes.'
        dispatch('set/message', message)
        dispatch('set/dataOrders', [])
        return false
      })
  },
  async getOrdersByUserId({ dispatch, rootState }, params) {
    const expected = tableCheckoutIdentity(rootState?.users?.user)
    const current = () => sameTableCheckout(expected, tableCheckoutIdentity(rootState?.users?.user))
    const readToken = () => localStorage.getItem('token')
    const path = `/baseurl/api/v1/ordersbyUserId?servicePointId=${encodeURIComponent(expected?.servicePointId || params.servicePointId)}`
    try {
      const request = expected ? createQrCheckoutTransport({
        ensure: options => dispatch('users/ensureTableCheckoutSession', { expected, ...options }, { root: true }),
        readToken: () => rootState.users?.user?.token,
        current,
      }) : send => send({ headers: { Authorization: `Bearer ${readToken()}` } })
      const response = await request(options => this.$axios.get(path, options))
      if (expected && !current()) return false
      const orders = response?.data?.data
      if (!Array.isArray(orders)) throw new Error('Réponse du suivi indisponible.')
      dispatch('set/dataOrdersByUserId', orders)
      dispatch('set/tableOrdersScope', expected)
      return true
    } catch (_) {
      return false
    }
  },
  getDetailOrder({ dispatch, state }, params) {
    const requestId = Number(state.detailOrderRequestId || 0) + 1
    dispatch('set/detailOrderRequestId', requestId)
    dispatch('set/detailOrder', [])
    return this.$axios
      .get(`/baseurl/api/v1/detailorder/${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        if (state.detailOrderRequestId !== requestId) return false
        dispatch('set/detailOrder', response.data.data)
        return true
      })
      .catch((error) => {
        if (state.detailOrderRequestId !== requestId) return false
        const message =
          error.response?.data?.message ||
          error.message ||
          'Impossible de récupérer la commande.'
        dispatch('set/detailOrder', [])
        dispatch('set/message', message)
        return false
      })
  },
  acceptLoyaltyGift(_, id) {
    return this.$axios
      .post(`/baseurl/api/v1/orders/${encodeURIComponent(id)}/loyalty-gift/accept`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        skipGlobalErrorNotification: true,
      })
      .then(response => ({ ok: true, gift: response.data?.data }))
      .catch(error => {
        const response = error.response?.data
        return { ok: false, code: response?.data?.code || response?.error || response?.code || null }
      })
  },
  getAllDetailOrders({ dispatch }, params) {
    const requests = params.map((element) => {
      return this.$axios.get(`/baseurl/api/v1/detailorder/${element}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
    })

    Promise.all(requests)
      .then((responses) => {
        const allData = responses.map((response) => response.data.data)
        console.log('All Order responses', allData)
        dispatch('set/AllDetailOrders', allData)
      })
      .catch((error) => {
        console.error('Error getting all order details:', error)
      })

    return true
  },
  updateOrder({ dispatch }, params) {
    return this.$axios
      .patch(`/baseurl/api/v1/orders/${params.id}`, params.data, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        dispatch('set/message', response.data.message)
        dispatch('notifications/success', response.data.message, { root: true })
        return true
      })
      .catch((error) => {
        dispatch('set/message', error.response.data.message)
        return false
      })
  },
  deleteOrder({ dispatch }, params) {
    return this.$axios
      .post(
        `/baseurl/api/v1/orders/delete/${params.id}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
        }
      )
      .then((response) => {
        dispatch('set/message', response.data.message)
        if (params.notify !== false) {
          dispatch('notifications/success', 'Commande supprimée avec succès.', {
            root: true,
          })
        }
        return true
      })
      .catch((error) => {
        console.error('Error delete')
        dispatch('set/message', error.response.data.message)
        return false
      })
  },
  archiveOrder({ dispatch }, params) {
    return this.$axios
      .post(
        `/baseurl/api/v1/orders/archive/${params.id}`,
        {
          payment_method: params.payment_method,
          ...(params.discountType
            ? { discount_type: params.discountType }
            : {}),
          ...(params.discountValue != null
            ? { discount_value: params.discountValue }
            : {}),
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
          skipGlobalErrorNotification: params.notify === false,
        }
      )
      .then((response) => {
        dispatch('set/message', response.data.message)
        if (params.notify !== false) {
          dispatch('notifications/success', 'Commande archivée avec succès.', {
            root: true,
          })
        }
        return true
      })
      .catch((error) => {
        const message =
          error.response?.data?.message ||
          error.message ||
          "Impossible d'archiver la commande."
        dispatch('set/message', message)
        if (params.notify !== false) {
          dispatch('notifications/error', message, { root: true })
        }
        return false
      })
  },
  createTableSettlement(_, params) {
    return this.$axios
      .post(
        '/baseurl/api/v1/cash-register/settlements',
        params,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
          skipGlobalErrorNotification: true,
        }
      )
      .then((response) => ({
        ok: true,
        settlement: response.data.data,
      }))
      .catch((error) => {
        const response = error.response?.data || {}
        const message = response.message || error.message ||
          "Impossible d'encaisser toute la table."
        const code = response.data?.code || response.code || null
        return { ok: false, code, message }
      })
  },
  collectOrderPayment({ dispatch }, params) {
    return this.$axios
      .post(
        `/baseurl/api/v1/orders/collect/${params.id}`,
        {
          payment_method: params.payment_method,
          ...(params.discountType
            ? { discount_type: params.discountType }
            : {}),
          ...(params.discountValue != null
            ? { discount_value: params.discountValue }
            : {}),
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
          skipGlobalErrorNotification: params.notify === false,
        }
      )
      .then((response) => {
        dispatch('set/message', response.data.message)
        if (params.notify !== false) {
          dispatch('notifications/success', response.data.message, {
            root: true,
          })
        }
        return true
      })
      .catch((error) => {
        const message =
          error.response?.data?.message ||
          error.message ||
          "Impossible d'encaisser la commande."
        dispatch('set/message', message)
        if (params.notify !== false) {
          dispatch('notifications/error', message, { root: true })
        }
        return false
      })
  },
  refundStripeOrder({ dispatch }, params) {
    const refundPath = {
      mollie: `mollie/payments/qr-table/${params.id}/refund`,
      mollie_terminal: `mollie/terminal/refunds/orders/${params.id}`,
    }[params.paymentProvider] || `stripe/refunds/orders/${params.id}`
    return this.$axios
      .post(
        `/baseurl/api/v1/${refundPath}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
        }
      )
      .then((response) => {
        const refundStatus = response.data?.data?.refundStatus
        const outcomeByStatus = {
          succeeded: {
            completed: true,
            notification: 'success',
            message: 'Commande remboursée.',
          },
          pending: {
            completed: false,
            notification: 'warning',
            message:
              'Demande de remboursement enregistrée. Son traitement est en cours.',
          },
          requires_action: {
            completed: false,
            notification: 'warning',
            message:
              'Le remboursement nécessite une vérification avant sa finalisation.',
          },
          failed: {
            completed: false,
            notification: 'error',
            message: 'Le remboursement a échoué. La commande reste payée.',
          },
          canceled: {
            completed: false,
            notification: 'error',
            message: 'Le remboursement a été annulé. La commande reste payée.',
          },
        }
        const outcome = outcomeByStatus[refundStatus] || {
          completed: false,
          notification: 'warning',
          message: 'État du remboursement à vérifier.',
        }

        dispatch('set/message', outcome.message)
        dispatch(`notifications/${outcome.notification}`, outcome.message, {
          root: true,
        })
        return outcome.completed
      })
      .catch((error) => {
        dispatch('set/message', error.response?.data?.message)
        dispatch(
          'notifications/error',
          error.response?.data?.message || 'Remboursement impossible.',
          { root: true }
        )
        return false
      })
  },
}
