const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const { compileFunction } = require('node:vm')
const { test } = require('node:test')
const { parseComponent } = require('vue-template-compiler')
const { readAttempt, saveAttempt } = require('../helpers/standaloneTerminal')
const { getPaymentMethodOptions, normalizePaymentMethod } = require('../helpers/paymentMethods')
const { terminalProvider, terminalPaymentReference } = require('../helpers/stripeTerminal')

const loadStore = (name) => {
  const filename = path.resolve(__dirname, '../store', name + '.js')
  const source = readFileSync(filename, 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export const /gm, 'const ')
  const { state, actions } = compileFunction(
    source + '\nreturn { state, actions }',
    ['EasyAccess', 'defaultMutations', 'require']
  )(() => ({}), () => ({}), createRequire(filename))
  const calls = []
  const context = {
    state: state(),
    rootState: { users: { user: { shopid: 1, id: 2 } }, shop: { active_payment_provider: 'mollie' } },
    dispatch(name, value) { context.state[name.slice(4)] = value },
  }
  const http = (method) => (url) => {
    calls.push([method, url])
    return Promise.resolve({ data: { code: 200, success: true, data: context.response } })
  }
  const store = { $axios: { get: http('GET'), post: http('POST'), patch: http('PATCH') } }
  const call = (action, input) => actions[action].call(store, context, input)
  return { call, context, calls }
}

test('a Mollie kiosk payment keeps its original endpoint after switching to Stripe', async () => {
  const { call, context, calls } = loadStore('stripeTerminal')
  context.response = { id: 1, label: 'Borne', status: 'online', provider: 'mollie', providerTerminalId: 'term_1' }
  assert.deepEqual(await call('getKioskCurrentReader'), context.response)
  context.response = {
    provider: 'mollie', providerPaymentId: 'tr_11', providerTerminalId: 'term_1',
    id: 11, orderId: 25, orderNumber: 'B25', readerId: 1, orderIds: [25],
    status: 'processing', outcome: 'pending', amountCents: 100, currency: 'eur', cardTicket: null,
  }
  const payment = await call('startKioskPayment', { provider: 'mollie' })
  assert.deepEqual(payment, context.response)
  context.rootState.shop.active_payment_provider = 'stripe'
  const reference = { id: payment.id, provider: payment.provider }
  assert.deepEqual(await call('refreshKioskPayment', reference), context.response)
  assert.deepEqual(await call('cancelKioskPayment', reference), context.response)
  assert.deepEqual(calls, [
    ['GET', '/baseurl/api/v1/mollie/terminal/kiosk/current-reader'],
    ['POST', '/baseurl/api/v1/mollie/terminal/kiosk/payments'],
    ['GET', '/baseurl/api/v1/mollie/terminal/kiosk/payments/11'],
    ['POST', '/baseurl/api/v1/mollie/terminal/kiosk/payments/11/cancel'],
  ])
})

test('standalone recovery retains Mollie and legacy attempts keep Stripe', async () => {
  const { call, context, calls } = loadStore('terminalPayments')
  const records = new Map()
  const storage = { setItem: (key, value) => records.set(key, value), getItem: key => records.get(key) }
  const attempt = { attemptKey: '93ca2f21-4cde-4a9f-90b1-5dbc402845fa', amountCents: 100, paymentId: 12 }
  assert.ok(saveAttempt(storage, 'mollie', { ...attempt, provider: 'mollie' }))
  assert.ok(saveAttempt(storage, 'legacy', attempt))
  const recovered = readAttempt(storage, 'mollie')
  assert.deepEqual(recovered, { ...attempt, provider: 'mollie' })
  assert.deepEqual(readAttempt(storage, 'legacy'), attempt)
  context.response = {
    id: 12, readerId: 1, paymentKind: 'standalone', amountCents: 100, currency: 'eur',
    status: 'processing', createdAt: '2026-11-29T12:00:00Z', confirmedAt: null,
    failureCode: null, failureMessage: null, cardTicket: null, attachmentsCount: 0,
    provider: 'mollie',
  }
  context.rootState.shop.active_payment_provider = 'stripe'
  assert.deepEqual(await call('refreshPayment', { id: recovered.paymentId, provider: recovered.provider }), context.response)
  assert.deepEqual(await call('cancelPayment', { id: recovered.paymentId, provider: recovered.provider }), context.response)
  context.rootState.shop.active_payment_provider = 'mollie'
  context.response = { ...context.response, provider: 'stripe' }
  assert.deepEqual(await call('refreshPayment', readAttempt(storage, 'legacy').paymentId), context.response)
  assert.deepEqual(calls, [
    ['GET', '/baseurl/api/v1/mollie/terminal/standalone-payments/12'],
    ['POST', '/baseurl/api/v1/mollie/terminal/standalone-payments/12/cancel'],
    ['GET', '/baseurl/api/v1/stripe/terminal/standalone-payments/12'],
  ])
})

test('an admin can sync an inactive Mollie provider without replacing the Stripe cashier reader', async () => {
  const { call, context, calls } = loadStore('stripeTerminal')
  const stripeReader = { id: 1, label: 'Caisse Stripe', assignedUserId: 2 }
  const mollieReader = {
    id: 2, label: 'Caisse Mollie', provider: 'mollie', providerTerminalId: 'term_2',
    serialNumber: null, deviceType: null, assignedUserId: 2, assignedServicePointId: null,
    status: 'online', isActive: true,
  }
  context.rootState.shop.active_payment_provider = 'stripe'
  context.state.currentReader = stripeReader
  context.response = [mollieReader]
  assert.deepEqual(await call('refreshReaders', 'mollie'), [mollieReader])
  assert.deepEqual(context.state.currentReader, stripeReader)
  context.response = mollieReader
  assert.deepEqual(await call('assignReader', { id: 2, assignedUserId: 2, provider: 'mollie' }), mollieReader)
  assert.deepEqual(context.state.currentReader, stripeReader)
  assert.deepEqual(calls, [
    ['POST', '/baseurl/api/v1/mollie/terminal/readers/refresh'],
    ['PATCH', '/baseurl/api/v1/mollie/terminal/readers/2/assignment'],
  ])
})

const loadKiosk = (sessionStorage) => {
  const root = path.resolve(__dirname, '..')
  const componentPath = path.join(root, 'pages/borne.vue')
  const source = parseComponent(readFileSync(componentPath, 'utf8')).script.content
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace('export default', 'return')
  return compileFunction(source,
    ['require', 'price', 'ProductCustomizationWizard', 'LoyaltyKiosk', 'terminalProvider', 'terminalPaymentReference', 'sessionStorage']
  )(name => require(path.join(root, name.slice(2))), {}, {}, {}, terminalProvider, terminalPaymentReference, sessionStorage)
}

test('a kiosk reload restores a known payment from the original provider for the same shop and point', async () => {
  const saved = new Map()
  const kiosk = loadKiosk({
    getItem: key => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
    removeItem: key => saved.delete(key),
  })
  const payment = { id: 11, provider: 'mollie', outcome: 'pending' }
  const requests = []
  const instance = (point) => {
    const vm = {
      ...kiosk.data(),
      $store: {
        get: (key) => ({ 'users/user': { shopid: 2, service_point_id: point }, 'shop/active_payment_provider': 'stripe' })[key],
        dispatch(action, payload) {
          requests.push([action, payload])
          return Promise.resolve({ ...payment, outcome: 'canceled' })
        },
      },
    }
    for (const [key, getter] of Object.entries(kiosk.computed)) {
      Object.defineProperty(vm, key, { get: () => getter.call(vm) })
    }
    for (const [key, method] of Object.entries(kiosk.methods)) vm[key] = method.bind(vm)
    vm.scheduleKioskTerminalPolling = () => {}
    vm.scheduleKioskTerminalSessionTimeout = () => {}
    return vm
  }
  const original = instance(7)
  await original.resolveTerminalPayment(payment)
  assert.equal(instance(8).restoreKioskTerminalPayment(), null)

  const reloaded = instance(7)
  const paymentId = reloaded.restoreKioskTerminalPayment()
  assert.equal(paymentId, payment.id)
  await reloaded.pollKioskTerminalPayment(paymentId)
  assert.deepEqual(requests[0], ['stripeTerminal/refreshKioskPayment', { id: 11, provider: 'mollie' }])
  assert.equal(instance(7).restoreKioskTerminalPayment(), null)
})

test('the kiosk keeps checking an expired Mollie payment if cancellation is still pending', async () => {
  const kiosk = loadKiosk()
  const payment = { id: 11, provider: 'mollie', outcome: 'pending' }
  const requests = []
  const polls = []
  const state = {
    kioskTerminalPayment: payment,
    terminalPaymentInProgress: true,
    clearKioskTerminalPolling() {},
    clearKioskTerminalSessionTimeout() {},
    resetKiosk() { assert.fail('an unconfirmed terminal payment must remain visible') },
    scheduleKioskTerminalPolling(id) { polls.push(id) },
    $store: {
      dispatch(action, payload) {
        requests.push([action, payload])
        return Promise.resolve(payment)
      },
    },
  }
  await kiosk.methods.handleKioskTerminalSessionTimeout.call(state, payment.id)
  assert.deepEqual(requests, [
    ['stripeTerminal/refreshKioskPayment', { id: 11, provider: 'mollie' }],
    ['stripeTerminal/cancelKioskPayment', { id: 11, provider: 'mollie' }],
  ])
  assert.deepEqual(polls, [11])
})

test('Mollie reader choices and historical payments retain distinct provider labels', () => {
  const reader = { isActive: true, label: 'Caisse', provider: 'mollie' }
  assert.equal(getPaymentMethodOptions(['Espèces'], reader)[1].value, 'mollie_terminal')
  assert.equal(normalizePaymentMethod('Caisse', 'mollie_terminal'), 'TPE Mollie')
  assert.equal(normalizePaymentMethod('Caisse', 'stripe_terminal'), 'TPE Stripe')
})

test('Mollie activation displays the server refusal and keeps Stripe active', async () => {
  const root = path.resolve(__dirname, '..')
  const pluginPath = path.join(root, 'plugins/axios.js')
  const plugin = compileFunction(
    readFileSync(pluginPath, 'utf8').replace('export default', 'return'),
    ['require']
  )(createRequire(pluginPath))
  const message = 'Terminez la vérification du compte et du profil auprès de Mollie.'
  const axios = require('axios').create({
    adapter: config => Promise.reject(Object.assign(new Error('Conflict'), {
      config,
      response: {
        status: 409,
        data: { success: false, message, data: { code: 'MOLLIE_PROFILE_NOT_READY' } },
      },
    })),
  })
  axios.onError = handler => axios.interceptors.response.use(
    undefined,
    error => handler(error) || Promise.reject(error)
  )
  const notifications = []
  plugin({ $axios: axios, store: { dispatch: (...args) => notifications.push(args) } })

  const source = parseComponent(readFileSync(path.join(root, 'components/settings/PaymentProviderSettings.vue'), 'utf8')).script.content
  const component = compileFunction(source.replace('export default', 'return'), ['localStorage'])({ getItem: () => 'admin' })
  const instance = {
    ...component.data(),
    $axios: axios,
    hasSavedProfile: true,
    settings: { activeProvider: 'stripe' },
  }
  for (const [name, method] of Object.entries(component.methods)) instance[name] = method.bind(instance)

  await instance.activate('terminal', 'mollie')

  assert.equal(instance.message, message)
  assert.equal(instance.messageType, 'warning')
  assert.equal(instance.settings.activeProvider, 'stripe')
  assert.equal(instance.busy, '')
  assert.deepEqual(notifications, [])

  const requests = []
  const settings = { activeProvider: 'stripe', qrProvider: 'mollie', mollie: { profileId: 'pfl_saved' } }
  instance.$store = { dispatch() {} }
  instance.$emit = () => {}
  instance.$axios = { patch: async (_endpoint, payload) => {
    requests.push(payload)
    return { data: { data: settings } }
  } }
  await instance.activate('qr', 'mollie')
  assert.deepEqual(requests, [{ provider: 'mollie', channel: 'qr' }])
  const channels = component.computed.channels.call(instance)
  assert.deepEqual(channels.map(({ key, active, target }) => [key, active, target]), [
    ['qr', 'mollie', 'stripe'],
    ['terminal', 'stripe', 'mollie'],
  ])
})
