const messages = {
  QR_RESCAN_REQUIRED: 'Scannez à nouveau le QR code de votre table pour continuer.',
  QR_LOAD_FAILED: 'Impossible de charger les données du restaurant. Réessayez.',
  QR_SESSION_UNAVAILABLE: 'Impossible de rétablir la session de votre table. Réessayez.',
  QR_SESSION_BUSY: 'Une session de table est en cours de chargement. Réessayez.',
}

const qrSessionError = (requestedCode) => {
  const code = Object.prototype.hasOwnProperty.call(messages, requestedCode)
    ? requestedCode
    : 'QR_SESSION_UNAVAILABLE'
  return Object.assign(new Error(messages[code]), { code })
}

const tableIdentity = (value) => {
  const shopId = Number(value?.shopId)
  const servicePointId = Number(value?.servicePointId)
  return Number.isSafeInteger(shopId) && shopId > 0 &&
    Number.isSafeInteger(servicePointId) && servicePointId > 0
    ? { shopId, servicePointId }
    : null
}

const tableSessionIdentity = (user) =>
  user?.session_subject === 'service_point' &&
  (user.order_source || user.source) === 'table_qr'
    ? tableIdentity({ shopId: user.shopid, servicePointId: user.service_point_id })
    : null

const sameTable = (left, right) =>
  Boolean(left && right && left.shopId === right.shopId && left.servicePointId === right.servicePointId)

const readStoredTable = (storage) =>
  tableSessionIdentity({
    session_subject: storage.getItem('session_subject'),
    order_source: storage.getItem('order_source'),
    shopid: storage.getItem('shopid'),
    service_point_id: storage.getItem('service_point_id'),
  })

const isTableCustomerRoute = (path = '') =>
  /^\/(?:menus|cart|ordersStatuses)\/*$|^\/orders\/detail\/[^/]+\/*$/.test(path)

const resumeKey = 'table_checkout_resume'
const rememberTableCheckout = (storage, identity, path) => {
  if (identity && /^\/cart\/*$/.test(path)) {
    storage.setItem(resumeKey, JSON.stringify(identity))
  }
}
const tableResumePath = (storage, identity) => {
  let previous
  try {
    previous = tableIdentity(JSON.parse(storage.getItem(resumeKey)))
  } catch (_) {}
  if (!sameTable(identity, previous)) return '/menus'
  storage.removeItem(resumeKey)
  return '/cart'
}

const createQrSessionBootstrap = ({
  authenticate,
  loadInitialData,
  finish = () => {},
  canReuse = () => false,
}) => {
  let inFlight = null

  return (token, options = {}) => {
    const normalizedToken = String(token || '').trim()
    if (!normalizedToken) throw qrSessionError('QR_RESCAN_REQUIRED')
    if (inFlight && inFlight.token !== normalizedToken) {
      throw qrSessionError('QR_SESSION_BUSY')
    }

    if (!inFlight && canReuse(normalizedToken, options)) {
      return { ready: true, reused: true }
    }

    if (!inFlight) {
      const promise = Promise.resolve().then(async () => {
        const authenticated = await authenticate(normalizedToken, options)
        if (!authenticated) throw qrSessionError('QR_RESCAN_REQUIRED')
        const results = await loadInitialData(authenticated, options)
        if (!Array.isArray(results) || !results.length || !results.every((result) => result === true)) {
          throw qrSessionError('QR_LOAD_FAILED')
        }
        await finish(authenticated, normalizedToken, options)
        return { ready: true, reused: false }
      }).finally(() => {
        inFlight = null
      })
      inFlight = { token: normalizedToken, promise }
    }
    return inFlight.promise
  }
}

module.exports = {
  createQrSessionBootstrap,
  isTableCustomerRoute,
  qrSessionError,
  readStoredTable,
  rememberTableCheckout,
  sameTable,
  tableIdentity,
  tableResumePath,
  tableSessionIdentity,
}
