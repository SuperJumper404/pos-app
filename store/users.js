import EasyAccess, { defaultMutations } from 'vuex-easy-access'
const qrBootstrap =
  typeof require === 'function' ? require('../helpers/qrSessionBootstrap') : {}
const sessionAuth =
  typeof require === 'function'
    ? require('../helpers/sessionAuth')
    : { isTokenExpired: () => false }
const { isTokenExpired } = sessionAuth
const tableBootstraps = new WeakMap()
export const state = () => ({
  message: '',
  alertSuccess: false,
  alertError: false,
  user: {
    id: null,
    access: null,
    token: null,
    shopid: null,
    module_permissions: null,
    is_primary_admin: false,
    session_subject: null,
    service_point_id: null,
    service_point_name: null,
    service_point_printer_ip: '',
    service_point_smart_print_app: false,
    order_source: null,
    qrSessionReady: false,
    qrSessionToken: null,
  },
  userDetail: [],
})
export const mutations = {
  ...defaultMutations(state()),
  CLEAR_AUTHENTICATED_USER(currentState) {
    currentState.user.id = null
    currentState.user.access = null
    currentState.user.token = null
    currentState.user.shopid = null
    currentState.user.module_permissions = null
    currentState.user.is_primary_admin = false
    currentState.user.session_subject = null
    currentState.user.service_point_id = null
    currentState.user.service_point_name = null
    currentState.user.service_point_printer_ip = ''
    currentState.user.service_point_smart_print_app = false
    currentState.user.order_source = null
    currentState.user.qrSessionReady = false
    currentState.user.qrSessionToken = null
  },
}
export const plugins = [EasyAccess()]
const persistAuthStorage = (user) => {
  if (typeof localStorage === 'undefined' || !user) return false

  const servicePointSession = user.session_subject === 'service_point'
  if (servicePointSession || user.id == null) {
    localStorage.removeItem('idUser')
  } else {
    localStorage.setItem('idUser', user.id)
  }
  localStorage.setItem('access', user.access)
  localStorage.setItem('token', user.token)
  localStorage.setItem('shopid', user.shopid)
  localStorage.setItem(
    'module_permissions',
    JSON.stringify(Array.isArray(user.module_permissions) ? user.module_permissions : null)
  )
  localStorage.setItem('is_primary_admin', user.is_primary_admin ? '1' : '0')
  localStorage.setItem('session_subject', user.session_subject || 'staff')
  localStorage.setItem('service_point_id', user.service_point_id || '')
  localStorage.setItem(
    'service_point_name',
    servicePointSession
      ? user.username || user.service_point_name || ''
      : ''
  )
  localStorage.setItem('order_source', user.source || user.order_source || '')
  localStorage.setItem('service_point_printer_ip', user.service_point_printer_ip || '')
  localStorage.setItem(
    'service_point_smart_print_app',
    user.service_point_smart_print_app ? '1' : '0'
  )
  if (servicePointSession && user.qrSessionToken) {
    localStorage.setItem('table_access_token', user.qrSessionToken)
  }
  return true
}
const persistAuthenticatedUser = async (dispatch, response, beforePersist = () => {}) => {
  const payload = response.data.data
  const user = Array.isArray(payload) ? payload[0] : payload
  const servicePointSession = user.session_subject === 'service_point'
  await dispatch('stripeTerminal/resetSession', null, { root: true })
  await dispatch('terminalPayments/resetSession', null, { root: true })
  beforePersist()
  persistAuthStorage(user)
  dispatch('set/user.id', servicePointSession ? null : user.id)
  dispatch('set/user.access', user.access)
  dispatch('set/user.token', user.token)
  dispatch('set/user.shopid', user.shopid)
  dispatch('setAuthentication', true, { root: true })
  dispatch(
    'set/user.module_permissions',
    Array.isArray(user.module_permissions) ? user.module_permissions : null
  )
  dispatch('set/user.is_primary_admin', Boolean(user.is_primary_admin))
  dispatch('set/user.session_subject', user.session_subject || 'staff')
  dispatch('set/user.service_point_id', user.service_point_id || null)
  dispatch(
    'set/user.service_point_name',
    servicePointSession ? user.username || user.service_point_name || null : null
  )
  dispatch('set/user.order_source', user.source || null)
  dispatch('set/user.service_point_printer_ip', user.service_point_printer_ip || '')
  dispatch(
    'set/user.service_point_smart_print_app',
    user.service_point_smart_print_app || false
  )
  return user
}
const restoreAuthenticatedUser = (dispatch) => {
  const token = localStorage.getItem('token')
  const access = localStorage.getItem('access')
  const shopid = localStorage.getItem('shopid')
  const sessionSubject = localStorage.getItem('session_subject') || 'staff'

  if (!token || !access || !shopid || isTokenExpired(token)) return false

  dispatch('set/user.id', localStorage.getItem('idUser'))
  dispatch('set/user.access', Number(access))
  dispatch('set/user.token', token)
  dispatch('set/user.shopid', Number(shopid))
  dispatch('set/user.module_permissions', JSON.parse(localStorage.getItem('module_permissions') || 'null'))
  dispatch('set/user.is_primary_admin', localStorage.getItem('is_primary_admin') === '1')
  dispatch('set/user.session_subject', sessionSubject)
  dispatch('set/user.service_point_id', localStorage.getItem('service_point_id') || null)
  dispatch('set/user.service_point_name', localStorage.getItem('service_point_name') || null)
  dispatch('set/user.service_point_printer_ip', localStorage.getItem('service_point_printer_ip') || '')
  dispatch(
    'set/user.service_point_smart_print_app',
    localStorage.getItem('service_point_smart_print_app') === '1'
  )
  dispatch('set/user.order_source', localStorage.getItem('order_source') || null)
  dispatch('setAuthentication', true, { root: true })
  return true
}

const tableRequest = { qrCheckoutRequest: true, timeout: 12000 }
const isRejectedQr = (error) => [400, 401, 403, 404, 422].includes(error.response?.status)
const canRetryTableExchange = (error) =>
  !error.response || [408, 502, 503, 504].includes(error.response.status)

const bootstrapFor = (store) => {
  if (tableBootstraps.has(store)) return tableBootstraps.get(store)
  let verifiedBearer = null
  const assertCurrent = () => {
    if (tableBootstraps.get(store) !== bootstrap) {
      throw qrBootstrap.qrSessionError('QR_SESSION_UNAVAILABLE')
    }
  }
  const bootstrap = qrBootstrap.createQrSessionBootstrap({
    canReuse(token, { state, rootState, force, failedToken }) {
      const user = state.user
      return (!force || (failedToken && failedToken !== user.token)) &&
        rootState.authenticated && user.qrSessionReady && verifiedBearer === user.token &&
        user.qrSessionToken === token && !isTokenExpired(user.token)
    },
    async authenticate(token, { expected }) {
      const exchange = () => store.$axios.post(
        '/baseurl/api/v1/table-access',
        { token },
        tableRequest
      )
      let response
      try {
        response = await exchange().catch((error) => {
          if (!canRetryTableExchange(error)) throw error
          assertCurrent()
          return exchange()
        })
      } catch (error) {
        throw qrBootstrap.qrSessionError(isRejectedQr(error) ? 'QR_RESCAN_REQUIRED' : 'QR_SESSION_UNAVAILABLE')
      }
      const user = response?.data?.data
      const identity = qrBootstrap.tableSessionIdentity(user)
      if (response?.data?.success !== true || !identity || Number(user.access) !== 2 || isTokenExpired(user.token)) {
        throw qrBootstrap.qrSessionError('QR_SESSION_UNAVAILABLE')
      }
      if (expected && !qrBootstrap.sameTable(identity, expected)) {
        throw qrBootstrap.qrSessionError('QR_RESCAN_REQUIRED')
      }
      assertCurrent()
      return { response, user, identity, initialData: [] }
    },
    async loadInitialData({ user, identity, initialData }, { dispatch }) {
      // Apply only after every response was verified for the same active table.
      const options = {
        ...tableRequest,
        token: user.token,
        stageInitialData: (apply) => initialData.push(apply),
      }
      const [shop, products, points] = await Promise.all([
        dispatch('shop/getCurrentShopInfo', { ...options, shopId: identity.shopId }, { root: true }),
        dispatch('products/getProducts', options, { root: true }),
        dispatch('servicePoints/getAll', options, { root: true }),
      ])
      return [
        shop,
        products,
        Array.isArray(points) && points.some((point) => point.type === 'table' && Number(point.id) === identity.servicePointId),
      ]
    },
    async finish({ response, user, identity, initialData }, token, { dispatch, previous }) {
      assertCurrent()
      await dispatch('cart/bindTableCheckout', { ...identity, ...(previous && { previous }) }, { root: true })
      await persistAuthenticatedUser(dispatch, response, () => {
        assertCurrent()
        initialData.forEach((apply) => apply())
      })
      localStorage.setItem('table_access_token', token)
      dispatch('set/user.qrSessionToken', token)
      dispatch('set/user.qrSessionReady', true)
      verifiedBearer = user.token
    },
  })
  tableBootstraps.set(store, bootstrap)
  return bootstrap
}

const invalidateTableSession = async ({ dispatch, state, token, error }) => {
  const bearer = state.user.token
  const storedBearer = localStorage.getItem('token')
  const storedQrToken = localStorage.getItem('table_access_token')
  if (!storedBearer || storedBearer === bearer || storedQrToken === token) {
    sessionAuth.clearStoredAuth(localStorage)
  }
  if (error.code === 'QR_RESCAN_REQUIRED') {
    if (storedQrToken === token) localStorage.removeItem('table_access_token')
    dispatch('set/user.qrSessionToken', null)
  }
  dispatch('set/user.qrSessionReady', false)
  dispatch('set/user.token', null)
  await dispatch('clearAuthentication', null, { root: true })
}

export const actions = {
  ensureAuthenticatedStorage({ dispatch, state, rootState }) {
    const user = state.user || {}
    if (
      !user.token ||
      user.access === null ||
      user.shopid === null ||
      isTokenExpired(user.token)
    ) {
      return false
    }

    if (!rootState || !rootState.authenticated) {
      dispatch('setAuthentication', true, { root: true })
    }
    return persistAuthStorage(user)
  },
  restoreAuthenticatedUser({ dispatch }) {
    try {
      return restoreAuthenticatedUser(dispatch)
    } catch (error) {
      return false
    }
  },
  postRegister({ dispatch }, params) {
    params.shopid = localStorage.getItem('shopid')
    return this.$axios
      .post('/baseurl/api/v1/register', params)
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
  postLogin({ dispatch }, params) {
    return this.$axios
      .post('/baseurl/api/v1/login', params)
      .then(async (response) => {
        localStorage.removeItem('table_access_token')
        tableBootstraps.delete(this)
        await persistAuthenticatedUser(dispatch, response)
        dispatch('set/user.qrSessionReady', false)
        dispatch('set/user.qrSessionToken', null)
        dispatch('set/message', response.data.message)
        dispatch('notifications/success', response.data.message, { root: true })
        return true
      })
      .catch((error) => {
        const message =
          error.response?.data?.message || 'Connexion impossible.'
        dispatch('set/message', message)
        return false
      })
  },
  async bootstrapTableAccess(context, token) {
    const { state } = context
    const previous = qrBootstrap.tableSessionIdentity(state.user) || qrBootstrap.readStoredTable(localStorage)
    const result = await bootstrapFor(this)(token, { ...context, previous })
    const identity = qrBootstrap.tableSessionIdentity(state.user)
    if (!identity || !context.rootState.authenticated || !state.user.qrSessionReady) {
      throw qrBootstrap.qrSessionError('QR_SESSION_UNAVAILABLE')
    }
    return { ...result, ...identity }
  },
  async ensureTableCheckoutSession(context, { expected, force = false, failedToken } = {}) {
    const { dispatch, state, rootState } = context
    const current = qrBootstrap.tableSessionIdentity(state.user)
    if (rootState.authenticated && state.user.token && !current) {
      throw qrBootstrap.qrSessionError('QR_RESCAN_REQUIRED')
    }
    const previous = current || qrBootstrap.readStoredTable(localStorage)
    const requested = qrBootstrap.tableIdentity(expected)
    const target = requested || previous ||
      qrBootstrap.tableIdentity(rootState.cart?.tableCheckoutScope)
    if ((expected && !requested) ||
      (previous && !qrBootstrap.sameTable(previous, target))) {
      throw qrBootstrap.qrSessionError('QR_RESCAN_REQUIRED')
    }

    const token = state.user.qrSessionToken || localStorage.getItem('table_access_token')
    const bootstrap = bootstrapFor(this)
    try {
      const result = await bootstrap(token, { ...context, expected: target, previous, force, failedToken })
      const identity = qrBootstrap.tableSessionIdentity(state.user)
      if (!identity || (target && !qrBootstrap.sameTable(identity, target))) {
        throw qrBootstrap.qrSessionError('QR_RESCAN_REQUIRED')
      }
      if (result.reused) persistAuthStorage(state.user)
      return { ...result, ...identity }
    } catch (error) {
      const safeError = qrBootstrap.qrSessionError(error?.code)
      if (safeError.code !== 'QR_SESSION_BUSY' && tableBootstraps.get(this) === bootstrap && previous &&
        qrBootstrap.sameTable(previous, qrBootstrap.tableSessionIdentity(state.user))) {
        await invalidateTableSession({ dispatch, state, token, error: safeError })
      }
      throw safeError
    }
  },
  postClickAndCollectAccess({ dispatch }, shopId) {
    return this.$axios
      .post(`/baseurl/api/v1/shopInfo/click-and-collect/${shopId}/session`)
      .then(async (response) => {
        localStorage.removeItem('table_access_token')
        tableBootstraps.delete(this)
        const user = await persistAuthenticatedUser(dispatch, response)
        dispatch('set/user.qrSessionReady', false)
        dispatch('set/user.qrSessionToken', null)
        dispatch('set/message', response.data.message)
        return user || true
      })
      .catch((error) => {
        dispatch(
          'set/message',
          error.response?.data?.message || 'Click & Collect indisponible.'
        )
        return false
      })
  },
  clearAuthenticatedUser({ dispatch }) {
    tableBootstraps.delete(this)
    dispatch('stripeTerminal/resetSession', null, { root: true })
    dispatch('terminalPayments/resetSession', null, { root: true })
    dispatch('set/user.id', null)
    dispatch('set/user.access', null)
    dispatch('set/user.token', null)
    dispatch('set/user.shopid', null)
    dispatch('set/user.module_permissions', null)
    dispatch('set/user.is_primary_admin', false)
    dispatch('set/user.session_subject', null)
    dispatch('set/user.service_point_id', null)
    dispatch('set/user.service_point_name', null)
    dispatch('set/user.service_point_printer_ip', '')
    dispatch('set/user.service_point_smart_print_app', false)
    dispatch('set/user.order_source', null)
    dispatch('set/user.qrSessionReady', false)
    dispatch('set/user.qrSessionToken', null)
    return true
  },
  postLogout({ dispatch }) {
    const id = localStorage.getItem('idUser')
    return this.$axios
      .post(
        '/baseurl/api/v1/logout',
        { id },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
        }
      )
      .then((response) => {
        dispatch('orderEdit/cancel', null, { root: true })
        localStorage.removeItem('idUser')
        localStorage.removeItem('access')
        localStorage.removeItem('token')
        localStorage.removeItem('shopid')
        localStorage.removeItem('module_permissions')
        localStorage.removeItem('is_primary_admin')
        localStorage.removeItem('session_subject')
        localStorage.removeItem('service_point_id')
        localStorage.removeItem('service_point_name')
        localStorage.removeItem('service_point_printer_ip')
        localStorage.removeItem('service_point_smart_print_app')
        localStorage.removeItem('order_source')
        localStorage.removeItem('table_access_token')
        dispatch('clearAuthenticatedUser')
        dispatch('clearAuthentication', null, { root: true })
        dispatch('set/message', response.data.message)
        dispatch('set/alertSuccess', true)
        dispatch('notifications/success', response.data.message, { root: true })
        return true
      })
      .catch((error) => {
        dispatch('set/message', error.response.data.message)

        return false || error.response
      })
  },
  detailUser({ dispatch }, params) {
    return this.$axios
      .get(`/baseurl/api/v1/user/${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      })
      .then((response) => {
        dispatch('set/userDetail', response.data.data)
      })
      .catch((error) => {
        dispatch('set/message', error.response.data.message)
      })
  },
}
