/* eslint-disable no-new-func */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const load = (file, transform) => {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  return new Function('require', 'defaultMutations', 'EasyAccess', transform(source))(
    require,
    () => ({}),
    () => ({})
  )
}
const loadUsers = () =>
  load('store/users.js', (source) =>
    source.replace(/^import .*\r?\n/gm, '').replace(/export const /g, 'const ') +
    '\nreturn { state, actions }'
  )
const loadDefault = (file) =>
  load(file, (source) => source.replace('export default', 'return'))
const validBearer = (marker) =>
  `header.${Buffer.from(JSON.stringify({ exp: 4102444800, marker })).toString('base64url')}.signature`
const expiredBearer = 'header.eyJleHAiOjF9.signature'
const identity = { shopId: 8, servicePointId: 31 }

const fixture = (options = {}) => {
  const users = loadUsers()
  const state = {
    authenticated: true,
    cart: { tableCheckoutScope: identity, dataCart: [{ quantity: 2 }] },
    users: users.state(),
  }
  Object.assign(state.users.user, {
    token: options.token || expiredBearer,
    access: 2,
    shopid: 8,
    session_subject: 'service_point',
    order_source: 'table_qr',
    service_point_id: 31,
    qrSessionReady: true,
    qrSessionToken: 'table-access-credential',
  })
  const storage = new Map([
    ['table_access_token', 'table-access-credential'],
    ['token', state.users.user.token],
  ])
  global.localStorage = {
    getItem: (key) => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  }
  const events = []
  let calls = 0
  const dispatch = (type, payload, settings) => {
    if (!settings?.root && users.actions[type]) {
      return users.actions[type].call(store, { state: state.users, rootState: state, dispatch }, payload)
    }
    if (type.startsWith('users/')) return dispatch(type.slice(6), payload)
    if (type.startsWith('set/user.')) state.users.user[type.slice(9)] = payload
    if (type === 'setAuthentication') state.authenticated = payload
    if (type === 'clearAuthentication') state.authenticated = false
    events.push([type, payload])
    if (type === 'shop/getCurrentShopInfo' && options.applyShop) {
      if (payload.stageInitialData) payload.stageInitialData(options.applyShop)
      else options.applyShop()
    }
    if (Object.prototype.hasOwnProperty.call(options.loads || {}, type)) return options.loads[type]
    if (type === 'servicePoints/getAll') return [{ id: 31, type: 'table' }]
    return true
  }
  const store = {
    state,
    dispatch,
    $axios: {
      async post(url, body, config) {
        assert.equal(url, '/baseurl/api/v1/table-access')
        assert.equal(body.token, 'table-access-credential')
        assert.equal(config?.qrCheckoutRequest, true)
        calls++
        await options.waitForAuth
        if (options.failure) throw options.failure
        if (options.failures?.[calls - 1]) throw options.failures[calls - 1]
        return { data: { success: true, data: {
          access: 2,
          shopid: 8,
          service_point_id: options.returnTable || 31,
          session_subject: 'service_point',
          source: 'table_qr',
          token: validBearer(calls),
          username: 'Table 31',
          service_point_printer_ip: '192.0.2.1',
          service_point_smart_print_app: 1,
        } } }
      },
    },
  }
  return { state, events, store, dispatch, storage, authCalls: () => calls }
}

test('coalesces renewal and avoids a second refresh for a late 401 sent with the replaced token', async () => {
  const { dispatch, state, events, authCalls } = fixture()
  const renew = () => dispatch('users/ensureTableCheckoutSession', {
    expected: identity,
    force: true,
    failedToken: expiredBearer,
  })
  await Promise.all([renew(), renew()])
  await renew()
  assert.equal(authCalls(), 1)
  assert.equal(state.users.user.qrSessionReady, true)
  assert.equal(state.users.user.token, validBearer(1))
  assert.deepEqual(events.filter(([type]) => type === 'cart/bindTableCheckout'), [
    ['cart/bindTableCheckout', { ...identity, previous: identity }],
  ])
})

test('a restored ready flag does not bypass verification after reloading', async () => {
  const { dispatch, authCalls } = fixture({ token: validBearer('persisted') })
  await dispatch('users/ensureTableCheckoutSession', { expected: identity })
  assert.equal(authCalls(), 1)
})

test('retries a lost table exchange response once for all callers', async () => {
  const { dispatch, authCalls } = fixture({ failures: [new Error('response lost')] })
  const options = { expected: identity }
  const results = await Promise.all([
    dispatch('users/ensureTableCheckoutSession', options),
    dispatch('users/ensureTableCheckoutSession', options),
  ])
  assert.equal(authCalls(), 2)
  assert.ok(results.every((result) => result.ready))
})

test('publishes the verified table credentials only after loading all restaurant data', async () => {
  const { dispatch, events, state, storage } = fixture()
  const session = await dispatch('users/bootstrapTableAccess', 'table-access-credential')
  assert.deepEqual(session, { ready: true, reused: false, ...identity })
  assert.equal(storage.has('idUser'), false)
  assert.equal(storage.get('token'), state.users.user.token)
  assert.equal(storage.get('shopid'), '8')
  assert.equal(storage.get('service_point_id'), '31')
  assert.equal(storage.get('service_point_printer_ip'), '192.0.2.1')
  assert.equal(storage.get('service_point_smart_print_app'), '1')
  const loads = events.filter(([type]) => [
    'shop/getCurrentShopInfo', 'products/getProducts', 'servicePoints/getAll',
  ].includes(type))
  assert.equal(loads.length, 3)
  assert.ok(loads.every(([, load]) => load.qrCheckoutRequest && load.token === state.users.user.token))
  assert.ok(events.findIndex(([type]) => type === 'cart/bindTableCheckout') >
    events.findIndex(([type]) => type === 'servicePoints/getAll'))
})

test('rejects an unconfirmed menu load and does not publish its new bearer or bind the draft', async () => {
  let appliedShop = false
  const { dispatch, state, events } = fixture({
    loads: { 'products/getProducts': undefined },
    applyShop: () => { appliedShop = true },
  })
  await assert.rejects(dispatch('users/ensureTableCheckoutSession', { expected: identity }), /restaurant/i)
  assert.equal(state.users.user.qrSessionReady, false)
  assert.notEqual(state.users.user.token, validBearer(1))
  assert.equal(events.some(([type]) => type === 'cart/bindTableCheckout'), false)
  assert.equal(appliedShop, false)
  assert.deepEqual(state.cart.dataCart, [{ quantity: 2 }])
})

test('ignores a scan response for a different table during renewal', async () => {
  const { dispatch, state } = fixture({ returnTable: 42 })
  await assert.rejects(dispatch('users/ensureTableCheckoutSession', { expected: identity }), /table/i)
  assert.equal(state.users.user.service_point_id, 31)
  assert.deepEqual(state.cart.tableCheckoutScope, identity)
})

test('an Axios QR checkout 401 rejects as received without an auth side effect', async () => {
  const plugin = loadDefault('plugins/axios.js')
  const { store, events, state } = fixture()
  let onError
  plugin({
    $axios: { onError(handler) { onError = handler } },
    redirect(path) { events.push(['redirect', path]) },
    store,
  })
  const failure = Object.assign(new Error('expired'), {
    config: { qrCheckoutRequest: true },
    response: { status: 401 },
  })
  await assert.rejects(onError(failure), (error) => error === failure)
  assert.deepEqual(events, [])
  assert.equal(state.authenticated, true)
})

test('an expired background table request leaves the open cart in place during renewal', async () => {
  const plugin = loadDefault('plugins/axios.js')
  const { store, events, state, authCalls } = fixture()
  let onError
  plugin({
    app: { router: { currentRoute: { path: '/cart' } } },
    $axios: { onError(handler) { onError = handler } },
    redirect(path) { events.push(['redirect', path]) },
    store,
  })
  const failure = Object.assign(new Error('expired'), {
    config: { headers: { Authorization: 'Bearer ' + expiredBearer } },
    response: { status: 401 },
  })
  await assert.rejects(onError(failure), (error) => error === failure)
  assert.equal(authCalls(), 1)
  assert.equal(state.authenticated, true)
  assert.equal(events.some(([type]) => type === 'redirect'), false)
  assert.deepEqual(state.cart.dataCart, [{ quantity: 2 }])
})

test('a revoked QR asks for a new scan and resumes the cart only for the same table', async () => {
  const middleware = loadDefault('middleware/auth.js')
  const { store, storage, state } = fixture({
    failure: Object.assign(new Error('private upstream details'), { response: { status: 401 } }),
  })
  const redirects = []
  await middleware({ store, route: { path: '/cart' }, redirect: (path) => redirects.push(path) })
  assert.deepEqual(redirects, ['/session-expired'])
  assert.equal(storage.has('table_access_token'), false)
  assert.equal(state.users.user.token, null)
  assert.deepEqual(state.cart.dataCart, [{ quantity: 2 }])
  const { tableResumePath } = require('../helpers/qrSessionBootstrap')
  assert.equal(tableResumePath(localStorage, { shopId: 8, servicePointId: 42 }), '/menus')
  assert.equal(tableResumePath(localStorage, identity), '/cart')
})

test('table cart navigation waits for renewal without changing the destination', async () => {
  const middleware = loadDefault('middleware/auth.js')
  let release
  const { store, authCalls } = fixture({ waitForAuth: new Promise((resolve) => { release = resolve }) })
  const redirects = []
  const navigation = middleware({ store, route: { path: '/cart' }, redirect: (...args) => redirects.push(args) })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(authCalls(), 1)
  assert.deepEqual(redirects, [])
  release()
  await navigation
  assert.deepEqual(redirects, [])
})

test('does not replace an authenticated staff session because another table is stored', async () => {
  const middleware = loadDefault('middleware/auth.js')
  const { store, state, storage, authCalls } = fixture()
  Object.assign(state.users.user, { token: validBearer('staff'), session_subject: 'staff', access: 0 })
  storage.set('session_subject', 'service_point')
  storage.set('order_source', 'table_qr')
  storage.set('shopid', '8')
  storage.set('service_point_id', '31')
  const redirects = []
  await middleware({ store, route: { path: '/cart' }, redirect: (path) => redirects.push(path) })
  assert.equal(authCalls(), 0)
  assert.equal(state.users.user.session_subject, 'staff')
  assert.deepEqual(redirects, [])
})

test('an automatic table refresh cannot replace an authenticated non-table session', async () => {
  const { state, dispatch, authCalls } = fixture()
  Object.assign(state.users.user, { token: validBearer('staff'), session_subject: 'staff', access: 0 })
  await assert.rejects(dispatch('users/ensureTableCheckoutSession', { expected: identity }), /table/i)
  assert.equal(authCalls(), 0)
  assert.equal(state.users.user.session_subject, 'staff')
})

const triggerExpiry = async ({ store, events }) => {
  const plugin = loadDefault('plugins/session.client.js')
  store.watch = (_read, schedule) => schedule()
  const savedSetTimeout = global.setTimeout
  let expire
  try {
    global.setTimeout = (callback) => { expire = callback }
    plugin({
      app: { router: { currentRoute: { path: '/cart' } } },
      store,
      redirect: (path) => events.push(['redirect', path]),
    })
  } finally {
    global.setTimeout = savedSetTimeout
  }
  await expire()
}

test('the expiry timer renews the table session in place', async () => {
  const session = fixture()
  await triggerExpiry(session)
  const { events, state, authCalls } = session
  assert.equal(authCalls(), 1)
  assert.equal(state.users.user.token, validBearer(1))
  assert.equal(events.some(([type]) => type === 'redirect'), false)
})

test('a revoked session marks the cart recovery before leaving the current cart', async () => {
  const session = fixture({
    failure: Object.assign(new Error('revoked'), { response: { status: 401 } }),
  })
  await triggerExpiry(session)
  const { events, state } = session
  assert.deepEqual(events.filter(([type]) => ['cart/markCheckoutAuthRedirect', 'redirect'].includes(type)), [
    ['cart/markCheckoutAuthRedirect', true],
    ['redirect', '/session-expired'],
  ])
  assert.deepEqual(state.cart.dataCart, [{ quantity: 2 }])
})
