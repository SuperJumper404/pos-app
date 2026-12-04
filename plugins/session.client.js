const {
  clearStoredAuth,
  getTokenExpiresAt,
  isQrSession,
  isTokenExpired,
} = require('../helpers/sessionAuth')
const {
  isTableCustomerRoute,
  rememberTableCheckout,
  tableSessionIdentity,
} = require('../helpers/qrSessionBootstrap')

export default ({ app, store, redirect }) => {
  let expiryTimer = null

  const expireSession = async () => {
    const user = (store.state.users && store.state.users.user) || {}
    const currentToken = user.token || localStorage.getItem('token')
    if (!store.state.authenticated || !isTokenExpired(currentToken)) return
    const table = tableSessionIdentity(user)
    const path = app?.router?.currentRoute?.path || ''
    if (table) {
      if (!isTableCustomerRoute(path)) return
      try {
        await store.dispatch('users/ensureTableCheckoutSession', { expected: table })
      } catch (error) {
        if (error.code === 'QR_RESCAN_REQUIRED' && app.router.currentRoute.path === path) {
          await store.dispatch('cart/markCheckoutAuthRedirect', true)
          if (app.router.currentRoute.path !== path) return
          rememberTableCheckout(localStorage, table, path)
          redirect('/session-expired')
        }
      }
      return
    }
    const qrSession = isQrSession(user) || Boolean(localStorage.getItem('table_access_token'))

    try {
      await store.dispatch('cart/markCheckoutAuthRedirect', true)
      await store.dispatch('clearAuthentication')
      await store.dispatch('users/clearAuthenticatedUser')
    } finally {
      clearStoredAuth(localStorage)
      redirect(qrSession ? '/session-expired' : '/login')
    }
  }

  const scheduleExpiry = () => {
    if (expiryTimer) clearTimeout(expiryTimer)
    expiryTimer = null

    const user = (store.state.users && store.state.users.user) || {}
    const token = user.token || localStorage.getItem('token')
    if (!token || isTokenExpired(token)) {
      if (store.state.authenticated) expiryTimer = setTimeout(expireSession, 0)
      return
    }

    const expiresAt = getTokenExpiresAt(token)
    if (expiresAt === null) return
    const delay = Math.min(Math.max(expiresAt - Date.now(), 0), 2147483647)
    expiryTimer = setTimeout(scheduleExpiry, delay)
  }

  store.watch(
    () => [
      store.state.authenticated,
      store.state.users && store.state.users.user && store.state.users.user.token,
    ],
    scheduleExpiry,
    { immediate: true }
  )
}
