const {
  parsePersistedState,
  serializePersistedState,
} = require('../helpers/persistedState')
const { clearStoredAuth, isQrSession } = require('../helpers/sessionAuth')
const {
  isTableCustomerRoute,
  rememberTableCheckout,
  tableSessionIdentity,
} = require('../helpers/qrSessionBootstrap')

const clearAuthState = (state) => {
  if (!state || typeof state !== 'object') return

  state.authenticated = false
  const user = state.users && state.users.user
  if (!user || typeof user !== 'object') return

  user.id = null
  user.access = null
  user.token = null
  user.shopid = null
  user.module_permissions = null
  user.is_primary_admin = false
  user.session_subject = null
  user.service_point_id = null
  user.service_point_name = null
  user.service_point_printer_ip = ''
  user.service_point_smart_print_app = false
  user.order_source = null
}

const isAuthStateCleared = (state) => {
  if (!state || state.authenticated !== false) return false

  const user = state.users && state.users.user
  return (
    !user ||
    (user.id === null &&
      user.access === null &&
      user.token === null &&
      user.shopid === null &&
      user.module_permissions === null &&
      user.is_primary_admin === false)
  )
}

const sanitizedAuthSnapshot = (state) => {
  if (!state || typeof state !== 'object') return state

  const users = state.users
  const user = users && users.user
  return {
    ...state,
    authenticated: false,
    ...(users && {
      users: {
        ...users,
        ...(user && {
          user: {
            ...user,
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
          },
        }),
      },
    }),
  }
}

export default function ({ $axios, app, redirect, store }) {
  let authRedirectInProgress = false

  const clearAuth = () => {
    clearStoredAuth(localStorage)
  }

  const markAuthRedirect = async () => {
    try {
      await store.dispatch('cart/markCheckoutAuthRedirect', true)
    } catch (error) {
      try {
        store.commit('cart/MARK_CHECKOUT_AUTH_REDIRECT', true)
      } catch (commitError) {
        try {
          if (store.state && store.state.cart) {
            store.state.cart.clientOrderAuthRedirect = true
          }
        } catch (stateError) {
          // Persisted auth is still scrubbed below before redirecting.
        }
      }
    }
  }

  const clearStoreAuth = async () => {
    try {
      await store.dispatch('orderEdit/cancel')
    } catch (error) {
      // Authentication cleanup must continue if no edit session is active.
    }

    try {
      await store.dispatch('clearAuthentication')
    } catch (error) {
      // The direct state fallback below still removes the expired session.
    }

    try {
      await store.dispatch('users/clearAuthenticatedUser')
    } catch (error) {
      // The direct state fallback below still removes the expired session.
    }

    if (!isAuthStateCleared(store.state)) {
      try {
        store.commit('CLEAR_AUTHENTICATION_STATE')
        store.commit('users/CLEAR_AUTHENTICATED_USER')
      } catch (error) {
        try {
          clearAuthState(store.state)
        } catch (stateError) {
          // Persisted auth is still scrubbed below before redirecting.
        }
      }
    }
  }

  const persistClearedAuth = () => {
    const persistedState = parsePersistedState(localStorage.getItem('vuex'))
    const stateToPersist = sanitizedAuthSnapshot(store.state || persistedState)

    if (!stateToPersist) {
      localStorage.removeItem('vuex')
      return
    }

    try {
      localStorage.setItem('vuex', serializePersistedState(stateToPersist))
    } catch (error) {
      localStorage.removeItem('vuex')
    }
  }

  const errorMessageByStatus = (status) => {
    const messages = {
      400: 'La demande est invalide.',
      401: 'Session expirée, veuillez vous reconnecter.',
      403: "Vous n'avez pas les droits nécessaires.",
      404: 'Ressource introuvable.',
      422: "L'action demandée est impossible.",
      500: 'Erreur serveur, veuillez réessayer plus tard.',
    }

    return messages[status] || 'Une erreur est survenue.'
  }

  $axios.onError(async (error) => {
    if (error.config?.qrCheckoutRequest === true) throw error
    const status = error.response && error.response.status
    // Nuxt Axios treats a fulfilled error handler as a recovered request.
    if (status !== 401 && error.config?.skipGlobalErrorNotification) throw error
    const route = app?.router?.currentRoute?.path
    const table = tableSessionIdentity(store.state?.users?.user)
    if (status === 401 && table && isTableCustomerRoute(route)) {
      const authorization = error.config?.headers?.Authorization
      const failedToken = typeof authorization === 'string' &&
        authorization.replace(/^Bearer\s+/i, '')
      try {
        await store.dispatch('users/ensureTableCheckoutSession', {
          expected: table,
          force: true,
          failedToken,
        })
      } catch (recoveryError) {
        if (recoveryError.code === 'QR_RESCAN_REQUIRED' && app.router.currentRoute.path === route) {
          await markAuthRedirect()
          if (app.router.currentRoute.path === route) {
            rememberTableCheckout(localStorage, table, route)
            redirect('/session-expired')
          }
        }
      }
      throw error
    }
    const backendMessage =
      error.response && error.response.data && error.response.data.message
    const message = backendMessage || errorMessageByStatus(status)

    if (!error.config || !error.config.skipGlobalErrorNotification) {
      store.dispatch('notifications/error', message)
    }

    if (status === 401) {
      const isTableAccessAttempt = /\/table-access(?:\/|$)/.test(
        String(error.config && error.config.url ? error.config.url : '')
      )
      if (isTableAccessAttempt) {
        redirect('/qr-scan-failed')
        return
      }
      if (authRedirectInProgress) return
      authRedirectInProgress = true
      const qrSession =
        isQrSession(store.state.users && store.state.users.user) ||
        Boolean(localStorage.getItem('table_access_token'))
      await markAuthRedirect()
      await clearStoreAuth()
      persistClearedAuth()
      clearAuth()
      redirect(qrSession ? '/session-expired' : '/login')
    }
  })
}
