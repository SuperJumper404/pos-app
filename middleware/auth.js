const kioskAccess = typeof require === 'function'
  ? require('../helpers/kioskAccess')
  : {
      canAccessKiosk: () => false,
      isKioskOnlyUser: () => false,
      isKioskRoute: () => false,
    }

const {
  canAccessKiosk,
  isKioskOnlyUser,
  isKioskRoute,
} = kioskAccess
const sessionAuth =
  typeof require === 'function'
    ? require('../helpers/sessionAuth')
    : { isQrSession: () => false, isTokenExpired: () => false }
const { isQrSession, isTokenExpired } = sessionAuth
const table = typeof require === 'function' ? require('../helpers/qrSessionBootstrap') : null
const courierAccess = typeof require === 'function' ? require('../helpers/staffRoles') : {
  isCourierUser: () => false, isCourierRoute: () => false, isPublicDeliveryTracking: () => false,
}

export default async function ({ store, redirect, route, router }) {
  if (courierAccess.isPublicDeliveryTracking(route)) return
  const storedToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null
  const storedQrToken =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('table_access_token')
      : null
  const user = store.state.users.user || {}
  const tableIdentity = table?.tableSessionIdentity(user) ||
    ((!store.state.authenticated || !user.token) && storedQrToken && table?.readStoredTable(localStorage))
  const mayResumeTable = tableIdentity || (!store.state.authenticated && storedQrToken)
  if (mayResumeTable && table?.isTableCustomerRoute(route.path)) {
    try {
      const session = await store.dispatch('users/ensureTableCheckoutSession')
      if (session?.ready === true) return
    } catch (_) {
      // The recovery page preserves the table and the cart destination.
    }
    if (typeof localStorage !== 'undefined') {
      table.rememberTableCheckout(localStorage, tableIdentity || store.state.cart?.tableCheckoutScope, route.path)
    }
    return redirect('/session-expired')
  }

  if (!store.state.authenticated) {
    if (typeof store.dispatch === 'function') {
      const restoredFromState = await store.dispatch(
        'users/ensureAuthenticatedStorage'
      )
      if (!restoredFromState) {
        store.dispatch('users/restoreAuthenticatedUser')
      }
    }
    if (!store.state.authenticated) {
      return redirect(storedQrToken ? '/session-expired' : '/login')
    }
  }

  if (typeof store.dispatch === 'function' && store.state.authenticated) {
    await store.dispatch('users/ensureAuthenticatedStorage')
  }

  const currentUser = store.state.users.user || {}
  const currentToken = currentUser.token || storedToken
  if (currentToken && isTokenExpired(currentToken)) {
    return redirect(
      isQrSession(currentUser) || storedQrToken
        ? '/session-expired'
        : '/login'
    )
  }

  const callScreen = route.path.replace(/\/$/, '') === '/borne-appel'
  const callSession = currentUser.session_subject === 'service_point' &&
    (currentUser.source || currentUser.order_source) === 'call_display'
  if (callSession) return callScreen ? undefined : redirect('/borne-appel')
  if (callScreen) return redirect('/')
  if (courierAccess.isCourierUser(currentUser) && !courierAccess.isCourierRoute(route) && !courierAccess.isPublicDeliveryTracking(route)) {
    return redirect('/livreur')
  }

  if (isKioskRoute(route) && !canAccessKiosk(currentUser)) {
    return redirect([2, 3].includes(Number(currentUser.access)) ? '/menus' : '/')
  }

  if (isKioskOnlyUser(currentUser) && !isKioskRoute(route)) {
    return redirect('/borne')
  }

  const allowedPaths = ['/menus', '/ordersStatuses', '/login', '/cart']
  const allowedPathName = ['orders-detail-id']
  const normalizedPath =
    route.path.length > 1 ? route.path.replace(/\/+$/, '') : route.path

  const isServicePointSession = currentUser.session_subject === 'service_point'
  const isClientAccess =
    !isServicePointSession && (currentUser.access === 2 || currentUser.access === 3)

  if (
    isClientAccess &&
    !allowedPaths.includes(normalizedPath) &&
    !allowedPathName.includes(route.name)
  ) {
    return redirect('/menus')
  }
}
