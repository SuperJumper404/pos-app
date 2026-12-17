const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')

const root = path.resolve(__dirname, '..')
const pagePath = path.join(root, 'pages/cashregister/payout/_id.vue')
const terminalMethod = 'stripe_terminal'
const reader = {
  id: 7, label: 'Caisse S710', serialNumber: '123', deviceType: 'stripe_s710',
  status: 'online', isActive: true, assignedUserId: 4, assignedServicePointId: null,
}
const order = (id = 1, extra = {}) => ({
  id, ordernumber: `A${id}`, subtotal: 12, status: 3, service_point_id: 7,
  customerID: 70, payment_status: 'unpaid',
  payment: 'Paiement au comptoir', ...extra,
})
const payment = (status = 'processing', extra = {}) => {
  const dto = { id: 91, readerId: 7, status, amountCents: 1200, currency: 'eur',
    orderIds: [1], failureCode: null, failureMessage: null, ...extra }
  if (status === 'succeeded' && !dto.allocations) dto.allocations = dto.orderIds.map(orderId => ({
    orderId, amountCents: dto.amountCents / dto.orderIds.length,
  }))
  return dto
}
const deferred = () => {
  let settle, fail
  const promise = new Promise((resolve, reject) => { settle = resolve; fail = reject })
  return { promise, resolve: settle, reject: fail }
}
const storage = () => {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

const make = (options = {}) => {
  const calls = []
  const timers = new Map()
  let timerId = 0
  const sessionStorage = options.storage || storage()
  const state = {
    orders: options.orders || [order()], reader: { ...reader }, activePayment: null,
    details: options.details || [],
    error: null, authenticated: true, user: { id: 4, shopid: 2 },
    provider: 'stripe',
  }
  const responses = {}
  const load = (filename) => {
    if (!fs.existsSync(filename)) return {}
    let source = fs.readFileSync(filename, 'utf8')
    if (filename.endsWith('.vue')) source = compiler.parseComponent(source).script.content
    const code = babel.transformSync(source, {
      babelrc: false, configFile: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
    }).code
    const module = { exports: {} }
    vm.runInNewContext(code, {
      module, exports: module.exports,
      require: (name) => {
        if (name.startsWith('@/') || name.startsWith('.')) {
          let target = name.startsWith('@/')
            ? path.join(root, name.slice(2)) : path.resolve(path.dirname(filename), name)
          if (!path.extname(target)) target += '.js'
          return load(target)
        }
        return require(name)
      },
      sessionStorage,
      setTimeout: (callback, delay) => {
        assert.ok(delay >= 1000 && delay <= 10000, 'Polling interval must be bounded')
        const id = ++timerId
        timers.set(id, callback)
        return id
      },
      clearTimeout: (id) => timers.delete(id),
    }, { filename })
    return module.exports
  }
  const page = load(pagePath).default
  const route = { params: { id: options.tableName || 'Table 1' }, query: {
    modals: 'true', orders: options.routeOrderIds || state.orders.map(x => x.id),
    ...(options.tableMode ? { mode: 'table', tableId: options.tableId || 7,
      settlementKey: options.settlementKey || 'table-key-1' } : {}),
    ...(options.routeQuery || {}),
  }, path: '/cashregister/payout/Table%201' }
  const instance = {
    $route: route,
    $router: {
      push: (value) => { calls.push({ name: 'navigate', payload: value }); return Promise.resolve() },
      replace: (value) => { calls.push({ name: 'replace', payload: value }); return Promise.resolve() },
    },
    $store: {
      get: (key) => ({
        authenticated: state.authenticated,
        'users/user': state.user,
        'orders/dataOrders': state.orders,
        'orders/detailOrder': state.details,
        'stripeTerminal/currentReader': state.reader,
        'stripeTerminal/activePayment': state.activePayment,
        'stripeTerminal/error': state.error,
        'shop/shop_payment_methods': ['Espèces', 'Carte bancaire'],
        'shop/active_payment_provider': state.provider,
      })[key],
      dispatch: async (name, payload) => {
        await Promise.resolve()
        calls.push({ name, payload })
        if (Object.hasOwnProperty.call(responses, name)) {
          const answer = responses[name]
          return typeof answer === 'function' ? answer(payload) : answer
        }
        if (name === 'stripeTerminal/getCurrentReader') return state.reader
        if (name === 'stripeTerminal/startPayment') {
          state.activePayment = payment()
          return state.activePayment
        }
        if (name === 'stripeTerminal/refreshPayment') return state.activePayment || payment()
        if (name === 'stripeTerminal/cancelPayment') return payment('canceled')
        return true
      },
    },
  }
  Object.assign(instance, page.data.call(instance))
  instance.$options = page
  for (const mixin of page.mixins || []) Object.assign(instance, mixin.methods)
  for (const [name, method] of Object.entries(page.methods)) instance[name] = method.bind(instance)
  for (const [name, getter] of Object.entries(page.computed)) {
    Object.defineProperty(instance, name, { get: () => getter.call(instance) })
  }
  const initialize = async () => { await page.mounted.call(instance) }
  const tick = async () => {
    const next = timers.entries().next().value
    assert.ok(next, 'Expected a scheduled status refresh')
    timers.delete(next[0])
    await next[1]()
  }
  return { instance, state, calls, responses, timers, initialize, tick, page, storage: sessionStorage, load }
}

const tests = []
const test = (name, run) => tests.push({ name, run })
const count = (h, name) => h.calls.filter(call => call.name === name).length
const noSettlement = (h) => {
  assert.strictEqual(h.instance.receiptDialog, false)
  assert.strictEqual(count(h, 'orders/archiveOrder'), 0)
}
const start = async (h) => {
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  await h.instance.requestReceiptChoice()
}

test('express terminal checkout reads the held order and recovers its pending payment', async () => {
  const h = make({
    orders: [],
    routeOrderIds: [1],
    tableName: '1',
    routeQuery: { terminal: '1', collectOnly: '1', expressPrepayment: '1', returnTo: '/menus' },
  })
  h.state.user.token = 'cashier-token'
  let held = order(1, {
    status: 0, pending_terminal_payment_id: 91, terminal_provider: 'stripe',
    subtotal_before_discount: 14, discount_type: 'amount', discount_value: 2, discount_amount: 2,
  })
  h.instance.$axios = {
    async get(url, config) {
      assert.equal(url, '/baseurl/api/v1/cash-register/terminal-prepayments/1')
      assert.equal(config.headers.Authorization, 'Bearer cashier-token')
      return { data: { data: held } }
    },
  }
  await h.initialize()
  assert.equal(count(h, 'orders/getAllOrder'), 0)
  assert.equal(count(h, 'stripeTerminal/startPayment'), 0)
  assert.equal(h.instance.terminalState, 'processing')
  held = { ...held, status: 1, payment_status: 'paid', payment_provider: terminalMethod }
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  await h.tick()
  assert.equal(h.instance.terminalReceiptOrders[0].discount_amount, 2)
  await h.instance.completeTerminalCheckout(false)
  assert.equal(count(h, 'orders/archiveOrder'), 0)
  assert.equal(count(h, 'notifications/success'), 1)
  assert.equal(h.calls.find(call => call.name === 'navigate').payload, '/menus')
})

test('manual methods retain receipt choice then archive with their original method', async () => {
  for (const method of ['Espèces', 'Carte bancaire']) {
    const h = make()
    await h.initialize()
    h.instance.selectedPaymentMethod = method
    await h.instance.requestReceiptChoice()
    assert.strictEqual(h.instance.receiptDialog, true)
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
    await h.instance.confirmReceiptChoice(false)
    assert.strictEqual(h.calls.find(x => x.name === 'orders/archiveOrder').payload.payment_method, method)
  }
})

test('a cashier resumes and cancels a Mollie payment after another provider becomes active', async () => {
  const h = make()
  h.state.provider = 'mollie'
  h.state.reader = { ...reader, provider: 'mollie' }
  const current = payment('processing', { provider: 'mollie' })
  h.responses['stripeTerminal/startPayment'] = current
  await h.initialize()
  assert.ok(h.instance.paymentMethods.includes('mollie_terminal'))
  h.instance.selectedPaymentMethod = 'mollie_terminal'
  await h.instance.requestReceiptChoice()
  assert.equal(h.calls.find(call => call.name === 'stripeTerminal/startPayment').payload.provider, 'mollie')

  const reloaded = make({ storage: h.storage })
  reloaded.responses['stripeTerminal/refreshPayment'] = current
  reloaded.responses['stripeTerminal/cancelPayment'] = { ...current, status: 'canceled' }
  await reloaded.initialize()
  assert.equal(count(reloaded, 'stripeTerminal/startPayment'), 0)
  assert.equal(reloaded.instance.selectedPaymentMethod, 'mollie_terminal')
  await reloaded.instance.cancelTerminalPayment()
  for (const name of ['stripeTerminal/refreshPayment', 'stripeTerminal/cancelPayment']) {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(reloaded.calls.find(call => call.name === name).payload)), {
      id: current.id, provider: 'mollie',
    })
  }
})

test('an in-flight order projection restores the Mollie origin without browser storage', async () => {
  const h = make({ orders: [order(1, { pending_terminal_payment_id: 91, terminal_provider: 'mollie' })] })
  h.responses['stripeTerminal/refreshPayment'] = payment('processing', { provider: 'mollie' })
  await h.initialize()
  assert.equal(count(h, 'stripeTerminal/startPayment'), 0)
  const request = h.calls.find(call => call.name === 'stripeTerminal/refreshPayment')
  assert.equal(request.payload.id, 91)
  assert.equal(request.payload.provider, 'mollie')
  assert.equal(h.instance.terminalState, 'processing')
})

test('delivery-only TPE payouts keep Stripe even when Mollie is active', async () => {
  const deliveryOrder = order(1, { fulfillment_type: 'delivery', delivery_id: '71' })
  const h = make({ orders: [deliveryOrder] })
  h.state.provider = 'mollie'
  await h.initialize()
  assert.equal(h.calls.find(call => call.name === 'stripeTerminal/getCurrentReader').payload, 'stripe')
  assert.ok(h.instance.paymentMethods.includes('stripe_terminal'))
  assert.ok(!h.instance.paymentMethods.includes('mollie_terminal'))

  const mixed = make({ orders: [deliveryOrder, order(2)] })
  mixed.state.provider = 'mollie'
  mixed.state.reader = { ...reader, provider: 'mollie' }
  await mixed.initialize()
  assert.ok(!mixed.instance.paymentMethods.some(method => method.endsWith('_terminal')))
})

test('table mode settles every order once with the manual method and global discount', async () => {
  const h = make({ tableMode: true, orders: [order(), order(2)] })
  h.responses['orders/createTableSettlement'] = {
    ok: true,
    settlement: { id: 401, archivedOrders: [{ id: 1 }, { id: 2 }] },
  }
  await h.initialize()
  h.instance.selectedPaymentMethod = 'Espèces'
  h.instance.discountType = 'percent'
  h.instance.discountValue = 10
  await h.instance.requestReceiptChoice()
  const pending = h.instance.confirmReceiptChoice(false)
  assert.strictEqual(h.instance.confirmDisabled, true)
  await pending
  assert.strictEqual(count(h, 'orders/createTableSettlement'), 1)
  assert.strictEqual(count(h, 'orders/archiveOrder'), 0)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(h.calls.find(x => x.name === 'orders/createTableSettlement').payload)), {
    orderIds: [1, 2],
    paymentMethod: 'Espèces',
    discountType: 'percent',
    discountValue: 10,
    idempotencyKey: 'table-key-1',
  })
  assert.strictEqual(h.instance.tableSettlement.id, 401)
})

test('manual table settlement restores and replays its immutable draft after reload', async () => {
  const saved = storage()
  const first = make({ tableMode: true, storage: saved, orders: [order(2), order(1)],
    settlementKey: 'manual-replay-key', tableName: 'Terrasse' })
  first.responses['orders/createTableSettlement'] = { ok: false, code: 'NETWORK_ERROR', message: 'Réponse perdue.' }
  await first.initialize()
  first.instance.selectedPaymentMethod = 'Espèces'
  first.instance.discountType = 'amount'
  first.instance.discountValue = 1.25
  await first.instance.requestReceiptChoice()
  await first.instance.confirmReceiptChoice(false)
  const stored = JSON.parse(saved.getItem('cashregister-table-settlement:2:4'))
  assert.deepStrictEqual(stored.records['manual-replay-key'], {
    mode: 'table', settlementKey: 'manual-replay-key', tableId: 7, tableName: 'Terrasse',
    orderIds: [1, 2], paymentMethod: 'Espèces', discountType: 'amount', discountValue: 1.25,
  })

  const reloaded = make({ tableMode: true, storage: saved, orders: [], routeOrderIds: [2, 1],
    settlementKey: 'manual-replay-key', tableName: 'Terrasse' })
  reloaded.responses['orders/createTableSettlement'] = {
    ok: true, settlement: { id: 501, idempotentReplay: true, archivedOrders: [] },
  }
  await reloaded.initialize()
  assert.strictEqual(count(reloaded, 'orders/createTableSettlement'), 1)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(reloaded.calls.find(x => x.name === 'orders/createTableSettlement').payload)), {
    orderIds: [1, 2], paymentMethod: 'Espèces', discountType: 'amount', discountValue: 1.25,
    idempotencyKey: 'manual-replay-key',
  })
  assert.strictEqual(saved.getItem('cashregister-table-settlement:2:4'), null)
})

test('table settlement preserves the cash drawer only after a new successful cash payment', async () => {
  for (const outcome of ['success', 'replay', 'failure']) {
    const h = make({ tableMode: true })
    const drawerMethods = []
    h.instance.openCashDrawerForCashPayment = method => drawerMethods.push(method)
    h.responses['orders/createTableSettlement'] = outcome === 'failure'
      ? { ok: false, code: 'NETWORK_ERROR' }
      : { ok: true, settlement: { id: 401, idempotentReplay: outcome === 'replay', archivedOrders: [{ id: 1 }] } }
    await h.initialize()
    h.instance.selectedPaymentMethod = 'Espèces'
    await h.instance.requestReceiptChoice()
    await h.instance.confirmReceiptChoice(false)
    assert.deepStrictEqual(drawerMethods, outcome === 'success' ? ['Espèces'] : [])
  }
})

test('table settlement Terminal receipt preserves the confirmed bank ticket', async () => {
  const h = make({ tableMode: true })
  await h.initialize()
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', {
    cardTicket: { brand: 'visa', last4: '4242', authorizationCode: '123456' },
  })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment_provider: 'stripe_terminal',
      stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1200 })]
    return true
  }
  h.responses['orders/createTableSettlement'] = { ok: true, settlement: {
    id: 401, totalAmount: 12, subtotalBeforeDiscount: 12, discountAmount: 0,
    archivedOrders: [{ id: 31, ordernumber: 'A1', details: [] }],
  } }
  await h.tick()
  await h.instance.confirmReceiptChoice(true)
  const printJobs = h.calls.filter(call => call.name === 'printing/postPrintingJob')
  assert.strictEqual(printJobs.length, 1)
  assert.match(printJobs[0].payload.requete, /Ticket de paiement/)
  assert.match(printJobs[0].payload.requete, /PAN : \*{12}4242/)
})

const until = async predicate => {
  for (let turn = 0; turn < 30 && !predicate(); turn += 1) await Promise.resolve()
  assert.ok(predicate(), 'Expected the requested asynchronous boundary')
}
test('table settlement owner boundary drops old successful POST effects and preserves both drafts', async () => {
  for (const change of ['cashier', 'token', 'destroy']) {
    const h = make({ tableMode: true })
    await h.initialize()
    h.state.user.token = 'old-token'
    h.instance.selectedPaymentMethod = 'Espèces'
    await h.instance.requestReceiptChoice()
    const post = deferred()
    h.responses['orders/createTableSettlement'] = () => post.promise
    const prints = []
    const drawers = []
    h.instance.printTableSettlementReceipt = value => prints.push(value)
    h.instance.openCashDrawerForCashPayment = value => drawers.push(value)
    const request = h.instance.confirmReceiptChoice(true)
    await until(() => count(h, 'orders/createTableSettlement') === 1)
    const oldDraft = h.storage.getItem('cashregister-table-settlement:2:4')
    if (change === 'cashier') {
      h.state.user = { id: 99, shopid: 3, token: 'new-token' }
      h.page.watch.cashierIdentity.call(h.instance)
    } else if (change === 'token') h.state.user.token = 'new-token'
    else h.page.beforeDestroy.call(h.instance)
    const newKey = h.instance.tableSettlementStorageKey
    h.storage.setItem(newKey, '{"newOwnerDraft":true}')
    h.instance.tableSettlement = { id: 999 }
    h.instance.tableSettlementDraft = { settlementKey: 'new-draft' }
    h.instance.loadingBtn = true
    const afterChange = h.calls.length
    post.resolve({ ok: true, settlement: { id: 401, archivedOrders: [{ id: 1 }] } })
    await request
    assert.strictEqual(h.instance.tableSettlement.id, 999)
    assert.strictEqual(h.instance.tableSettlementDraft.settlementKey, 'new-draft')
    assert.strictEqual(h.instance.loadingBtn, true, 'An old finally must not unlock the new request')
    assert.deepStrictEqual(prints, [])
    assert.deepStrictEqual(drawers, [])
    assert.ok(!h.calls.slice(afterChange).some(call => /notifications|navigate|replace/.test(call.name)))
    assert.strictEqual(h.storage.getItem(newKey), '{"newOwnerDraft":true}')
    if (change === 'cashier') assert.strictEqual(h.storage.getItem('cashregister-table-settlement:2:4'), oldDraft)
  }
})
test('table settlement owner boundary stops a changed owner after preflight before POST or draft writes', async () => {
  for (const loaded of [true, false]) {
    const h = make({ tableMode: true })
    await h.initialize()
    h.instance.selectedPaymentMethod = 'Espèces'
    await h.instance.requestReceiptChoice()
    const refresh = deferred()
    const refreshes = count(h, 'orders/getAllOrder')
    h.responses['orders/getAllOrder'] = () => refresh.promise
    const request = h.instance.confirmReceiptChoice(false)
    await until(() => count(h, 'orders/getAllOrder') > refreshes)
    h.state.user = { id: 99, shopid: 3, token: 'new-token' }
    h.page.watch.cashierIdentity.call(h.instance)
    h.instance.loadingBtn = true
    const afterChange = h.calls.length
    refresh.resolve(loaded)
    await request
    assert.strictEqual(count(h, 'orders/createTableSettlement'), 0)
    assert.strictEqual(h.storage.getItem(h.instance.tableSettlementStorageKey), null)
    assert.strictEqual(h.instance.ordersLoaded, false)
    assert.strictEqual(h.instance.loadingBtn, true)
    assert.ok(!h.calls.slice(afterChange).some(call => /notifications|navigate/.test(call.name)))
  }
})
test('table settlement owner boundary ignores stale failure and cleanup in confirmation and both replay callers', async () => {
  for (const caller of ['confirm', 'initialize', 'retry']) {
    const h = make({ tableMode: true })
    if (caller !== 'initialize') await h.initialize()
    h.instance.selectedPaymentMethod = 'Espèces'
    h.instance.pendingPaymentMethod = 'Espèces'
    if (caller !== 'confirm') h.instance.persistTableSettlementDraft(h.instance.buildTableSettlementDraft(false))
    else await h.instance.requestReceiptChoice()
    const post = deferred()
    h.responses['orders/createTableSettlement'] = () => post.promise
    const request = caller === 'initialize' ? h.initialize()
      : caller === 'retry' ? h.instance.retryTerminalPayment() : h.instance.confirmReceiptChoice(false)
    await until(() => count(h, 'orders/createTableSettlement') === 1)
    h.state.user = { id: 99, shopid: 3, token: 'new-token' }
    h.page.watch.cashierIdentity.call(h.instance)
    h.instance.loadingBtn = true
    h.instance.terminalNotice = 'New request notice'
    const afterChange = h.calls.length
    if (caller === 'retry') post.reject(new Error('Old rejected request'))
    else post.resolve({ ok: false, code: 'TABLE_ORDERS_CHANGED', message: 'Old failure' })
    await request
    assert.strictEqual(h.instance.loadingBtn, true, `${caller} must not release another request's lock`)
    assert.strictEqual(h.instance.terminalNotice, 'New request notice')
    assert.ok(!h.calls.slice(afterChange).some(call => /notifications|navigate/.test(call.name)))
  }
})
test('table settlement owner boundary discards an old printer result and preserves new loading and dialog state', async () => {
  for (const result of [false, true]) {
    const h = make({ tableMode: true })
    await h.initialize()
    h.state.user.token = 'old-token'
    h.instance.selectedPaymentMethod = 'Espèces'
    await h.instance.requestReceiptChoice()
    h.responses['orders/createTableSettlement'] = { ok: true, settlement: { id: 401, archivedOrders: [] } }
    const print = deferred()
    h.responses['printing/postPrintingJob'] = () => print.promise
    const request = h.instance.confirmReceiptChoice(true)
    await until(() => count(h, 'printing/postPrintingJob') === 1)
    h.state.user.token = 'new-token'
    h.instance.loadingBtn = true
    h.instance.receiptPrinting = true
    h.instance.dialog = true
    const afterChange = h.calls.length
    print.resolve(result)
    await request
    assert.strictEqual(h.instance.dialog, true)
    assert.strictEqual(h.instance.loadingBtn, true)
    assert.strictEqual(h.instance.receiptPrinting, true)
    assert.ok(!h.calls.slice(afterChange).some(call => /notifications|navigate/.test(call.name)))
  }
})
test('table settlement owner boundary keeps only the latest request for the same cashier and token', async () => {
  const h = make({ tableMode: true })
  await h.initialize()
  h.instance.pendingPaymentMethod = 'Espèces'
  const draft = h.instance.buildTableSettlementDraft(false)
  h.instance.persistTableSettlementDraft(draft)
  const first = deferred()
  const second = deferred()
  let requests = 0
  h.responses['orders/createTableSettlement'] = () => (++requests === 1 ? first.promise : second.promise)
  const oldRequest = h.instance.finalizeTableSettlement({ draft })
  const newRequest = h.instance.finalizeTableSettlement({ draft })
  await until(() => requests === 2)
  second.resolve({ ok: false, code: 'NETWORK_ERROR', message: 'Latest failure' })
  assert.strictEqual(await newRequest, false)
  const savedDraft = h.storage.getItem(h.instance.tableSettlementStorageKey)
  h.instance.tableSettlement = { id: 999 }
  h.instance.loadingBtn = true
  const afterLatest = h.calls.length
  first.resolve({ ok: true, settlement: { id: 401, archivedOrders: [] } })
  assert.strictEqual(await oldRequest, false)
  assert.strictEqual(h.instance.tableSettlement.id, 999)
  assert.strictEqual(h.instance.loadingBtn, true)
  assert.strictEqual(h.storage.getItem(h.instance.tableSettlementStorageKey), savedDraft)
  assert.ok(!h.calls.slice(afterLatest).some(call => /notifications|navigate/.test(call.name)))
})
test('table settlement owner boundary binds a restored draft before the initial refresh resolves', async () => {
  const h = make({ tableMode: true })
  h.state.user.token = 'old-token'
  h.instance.pendingPaymentMethod = 'Espèces'
  h.instance.persistTableSettlementDraft(h.instance.buildTableSettlementDraft(false))
  const refresh = deferred()
  h.responses['orders/getAllOrder'] = () => refresh.promise
  const request = h.initialize()
  await until(() => count(h, 'orders/getAllOrder') === 1)
  h.state.user = { id: 99, shopid: 3, token: 'new-token' }
  refresh.resolve(true)
  await request
  assert.strictEqual(count(h, 'orders/createTableSettlement'), 0, 'A new owner must never replay the restored old draft')
  assert.strictEqual(h.storage.getItem(h.instance.tableSettlementStorageKey), null)
  assert.ok(h.storage.getItem('cashregister-table-settlement:2:4'))
})

test('discounted table Terminal reload replays the immutable draft without another start', async () => {
  const saved = storage()
  const h = make({ tableMode: true, storage: saved, orders: [order(), order(2)], settlementKey: 'stable-table-key' })
  h.responses['stripeTerminal/startPayment'] = payment('processing', { orderIds: [1, 2], amountCents: 2275 })
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  h.instance.discountType = 'amount'
  h.instance.discountValue = 1.25
  await h.instance.requestReceiptChoice()
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { orderIds: [1, 2], amountCents: 2275,
    allocations: [{ orderId: 1, amountCents: 1138 }, { orderId: 2, amountCents: 1137 }] })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = h.state.orders.map(item => ({ ...item, payment_status: 'paid', payment: 'Carte bancaire',
      payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1200 }))
    return true
  }
  await h.tick()
  h.responses['orders/createTableSettlement'] = { ok: false, code: 'NETWORK_ERROR', message: 'Réponse perdue.' }
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(count(h, 'orders/createTableSettlement'), 1)
  assert.strictEqual(h.instance.terminalState, 'recovery')
  assert.strictEqual(h.instance.settlementKey, 'stable-table-key')
  assert.strictEqual(h.instance.terminalReceiptOrders.length, 2)
  assert.deepStrictEqual(JSON.parse(saved.getItem('cashregister-table-settlement:2:4')).records['stable-table-key'], {
    mode: 'table', settlementKey: 'stable-table-key', tableId: 7, tableName: 'Table 1',
    orderIds: [1, 2], paymentMethod: 'stripe_terminal', discountType: 'amount', discountValue: 1.25,
    terminalPaymentId: 91,
  })

  h.page.beforeDestroy.call(h.instance)
  const reloaded = make({ tableMode: true, storage: saved, orders: [], routeOrderIds: [1, 2], settlementKey: 'stable-table-key' })
  reloaded.responses['orders/createTableSettlement'] = { ok: true, settlement: { id: 402, idempotentReplay: true, archivedOrders: [] } }
  await reloaded.initialize()
  const replay = reloaded.calls.filter(x => x.name === 'orders/createTableSettlement')
  assert.strictEqual(replay.length, 1)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.strictEqual(count(reloaded, 'stripeTerminal/startPayment'), 0)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(replay[0].payload)), {
    orderIds: [1, 2], paymentMethod: 'stripe_terminal', discountType: 'amount', discountValue: 1.25,
    terminalPaymentId: 91, idempotencyKey: 'stable-table-key',
  })
})

test('table mode refuses a first payment when a selected order belongs to another table', async () => {
  const h = make({ tableMode: true, orders: [order(1), order(2, { service_point_id: 99 })] })
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  await h.instance.requestReceiptChoice()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(count(h, 'orders/createTableSettlement'), 0)
  assert.ok(h.calls.some(call => call.name === 'notifications/error' && call.payload.toLowerCase().includes('actualis')))
})

test('route identity changes reset table settlement state and reinitialize payout', async () => {
  for (const queryChange of [
    { settlementKey: 'other-key' },
    { mode: 'customers' },
    { tableId: 99 },
  ]) {
    const h = make({ tableMode: true })
    await h.initialize()
    h.instance.tableSettlement = { id: 401 }
    const before = count(h, 'orders/getAllOrder')
    const to = { ...h.instance.$route, query: { ...h.instance.$route.query, ...queryChange } }
    h.instance.$route = to
    await h.page.watch.$route.call(h.instance, to)
    assert.strictEqual(h.instance.tableSettlement, null)
    assert.strictEqual(count(h, 'orders/getAllOrder'), before + 1)
  }
})

test('legacy route changing only to table mode resets once with the new settlement identity', async () => {
  const h = make({
    routeQuery: { tableId: 7, settlementKey: 'legacy-to-table-key' },
  })
  await h.initialize()
  h.instance.tableSettlement = { id: 401 }
  let disposeCount = 0
  const disposeTerminalFlow = h.instance.disposeTerminalFlow
  h.instance.disposeTerminalFlow = () => {
    disposeCount += 1
    return disposeTerminalFlow()
  }
  const refreshCount = count(h, 'orders/getAllOrder')
  const to = {
    ...h.instance.$route,
    query: { ...h.instance.$route.query, mode: 'table' },
  }
  h.instance.$route = to

  await h.page.watch.$route.call(h.instance, to)

  assert.strictEqual(disposeCount, 1)
  assert.strictEqual(count(h, 'orders/getAllOrder'), refreshCount + 1)
  assert.strictEqual(h.instance.tableMode, true)
  assert.strictEqual(h.instance.tableId, 7)
  assert.strictEqual(h.instance.settlementKey, 'legacy-to-table-key')
  assert.strictEqual(h.instance.tableSettlement, null)
})

test('Terminal choice requires the authenticated current cashier and active assignment', async () => {
  const h = make()
  await h.initialize()
  assert.ok(Array.isArray(h.instance.paymentMethods), 'Terminal-aware payment choices must exist')
  assert.ok(h.instance.paymentMethods.includes(terminalMethod))
  for (const patch of [{ isActive: false }, { assignedUserId: 99 }, { assignedUserId: null }]) {
    h.state.reader = { ...reader, ...patch }
    assert.ok(!h.instance.paymentMethods.includes(terminalMethod))
  }
  h.state.reader = reader
  h.state.authenticated = false
  assert.ok(!h.instance.paymentMethods.includes(terminalMethod))
})

test('Terminal starts before receipt, sends IDs and cent discount only, and blocks double clicks', async () => {
  const h = make()
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  h.instance.discountType = 'amount'
  h.instance.discountValue = 1.25
  const pending = deferred()
  h.responses['stripeTerminal/startPayment'] = pending.promise
  const first = h.instance.requestReceiptChoice()
  await Promise.resolve()
  await h.instance.requestReceiptChoice()
  for (let i = 0; i < 10; i++) await Promise.resolve()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  noSettlement(h)
  assert.strictEqual(h.instance.confirmDisabled, true)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(h.calls.find(x => x.name === 'stripeTerminal/startPayment').payload)), {
    orderIds: [1], discountType: 'amount', discountValue: 125,
  })
  pending.resolve(payment())
  await first
  assert.strictEqual(h.instance.terminalState, 'processing')
  assert.strictEqual(h.timers.size, 1)
})

test('only local succeeded opens receipt and archives without a manual payment override', async () => {
  const h = make()
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.tick()
  assert.strictEqual(h.timers.size, 0)
  assert.strictEqual(h.instance.receiptDialog, true)
  assert.strictEqual(h.instance.terminalState, 'succeeded')
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(h.calls.find(x => x.name === 'orders/archiveOrder').payload.payment_method, null)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
})

for (const status of ['failed', 'canceled']) {
  test(`${status} stops polling and keeps orders due`, async () => {
    const h = make()
    await start(h)
    h.responses['stripeTerminal/refreshPayment'] = payment(status)
    await h.tick()
    assert.strictEqual(h.timers.size, 0)
    assert.strictEqual(h.instance.terminalState, status)
    assert.strictEqual(h.instance.paymentSummary.dueAmount, 12)
    noSettlement(h)
  })
}

test('refresh errors enter recovery without another start or archive', async () => {
  const h = make()
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = false
  await h.tick()
  assert.strictEqual(h.instance.terminalState, 'recovery')
  assert.strictEqual(h.timers.size, 0)
  await h.instance.retryTerminalPayment()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  noSettlement(h)
})

test('polling has a finite budget and a manual recovery action', async () => {
  const h = make()
  await start(h)
  let attempts = 0
  while (h.timers.size && attempts < 200) { await h.tick(); attempts++ }
  assert.ok(attempts > 0 && attempts < 200)
  assert.strictEqual(h.instance.terminalState, 'recovery')
  noSettlement(h)
})

test('reload resumes a remembered local payment ID without starting another payment', async () => {
  const first = make()
  await start(first)
  first.page.beforeDestroy.call(first.instance)
  const h = make({ storage: first.storage })
  await h.initialize()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(h.calls.find(x => x.name === 'stripeTerminal/refreshPayment').payload, 91)
  assert.strictEqual(h.instance.terminalState, 'processing')
  noSettlement(h)
})

test('in-memory session discovery refreshes a matching active session', async () => {
  const h = make()
  h.state.activePayment = payment()
  await h.initialize()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(count(h, 'stripeTerminal/refreshPayment'), 1)
  noSettlement(h)
})

test('paid-but-unarchived reload closes through receipt/archive without startPayment', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })] })
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  await h.initialize()
  await h.instance.requestReceiptChoice()
  assert.strictEqual(h.instance.receiptDialog, true)
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(count(h, 'orders/archiveOrder'), 1)
})

test('partial archive failure retries only remaining paid orders', async () => {
  const h = make({ orders: [order(), order(2)] })
  h.responses['stripeTerminal/startPayment'] = payment('processing', { orderIds: [1, 2], amountCents: 2400 })
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { orderIds: [1, 2], amountCents: 2400 })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = h.state.orders.map(o => ({ ...o, payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 }))
    return true
  }
  await h.tick()
  h.responses['orders/archiveOrder'] = ({ id }) => id === 1
  await h.instance.confirmReceiptChoice(false)
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [2])
  assert.strictEqual(h.instance.requiresPaymentMethod, false)
  h.responses['orders/archiveOrder'] = true
  await h.instance.requestReceiptChoice()
  await h.instance.confirmReceiptChoice(false)
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'orders/archiveOrder').map(x => x.payload.id), [1, 2, 2])
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
})

test('cancel is locked until acknowledged and a processing reply is not cancellation', async () => {
  const h = make()
  await start(h)
  const pending = deferred()
  h.responses['stripeTerminal/cancelPayment'] = pending.promise
  const cancel = h.instance.cancelTerminalPayment()
  await h.instance.cancelTerminalPayment()
  assert.strictEqual(count(h, 'stripeTerminal/cancelPayment'), 1)
  assert.strictEqual(h.instance.terminalCanceling, true)
  assert.strictEqual(h.timers.size, 0)
  noSettlement(h)
  pending.resolve(payment())
  await cancel
  assert.strictEqual(h.instance.terminalState, 'processing')
  assert.strictEqual(h.timers.size, 1)
  assert.ok(h.instance.terminalNotice)
})

test('destroy invalidates an in-flight start and never schedules polling afterward', async () => {
  const h = make()
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  const pending = deferred()
  h.responses['stripeTerminal/startPayment'] = pending.promise
  const request = h.instance.requestReceiptChoice()
  for (let i = 0; i < 10; i++) await Promise.resolve()
  h.page.beforeDestroy.call(h.instance)
  pending.resolve(payment('succeeded'))
  await request
  assert.strictEqual(h.timers.size, 0)
  noSettlement(h)
})

test('destroy clears a scheduled poll and stale poll cannot open receipt', async () => {
  const h = make()
  await start(h)
  const pending = deferred()
  h.responses['stripeTerminal/refreshPayment'] = pending.promise
  const request = h.tick()
  request.catch(() => {})
  h.page.beforeDestroy.call(h.instance)
  pending.resolve(payment('succeeded'))
  await request
  assert.strictEqual(h.timers.size, 0)
  noSettlement(h)
})

test('uncertain start recovery first refreshes paid orders and never starts again', async () => {
  const h = make()
  h.responses['stripeTerminal/startPayment'] = false
  await start(h)
  assert.strictEqual(h.instance.terminalState, 'recovery')
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.instance.retryTerminalPayment()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.strictEqual(h.instance.receiptDialog, true)
})

test('unrelated returned payment cannot settle the selection', async () => {
  const h = make()
  h.responses['stripeTerminal/startPayment'] = payment('succeeded', { orderIds: [99] })
  await start(h)
  assert.strictEqual(h.instance.terminalState, 'idle')
  assert.ok(h.instance.terminalNotice.includes('autres commandes'))
  noSettlement(h)
})

test('failed order refresh blocks payment and archive even with cached orders', async () => {
  const h = make()
  h.responses['orders/getAllOrder'] = false
  await h.initialize()
  h.instance.selectedPaymentMethod = terminalMethod
  await h.instance.requestReceiptChoice()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  noSettlement(h)
})

test('receipt and archive cannot be called directly while Terminal is processing', async () => {
  const h = make()
  await start(h)
  await h.instance.confirmReceiptChoice(false)
  await h.instance.btnYes(false)
  noSettlement(h)
})

test('Terminal status renders semantic, accessible states and safe recovery actions', () => {
  const filename = path.join(root, 'components/cashregister/TerminalPaymentStatus.vue')
  assert.ok(fs.existsSync(filename), 'Terminal status component must exist')
  const parsed = compiler.parseComponent(fs.readFileSync(filename, 'utf8'))
  const compiled = compiler.compile(parsed.template.content)
  assert.deepStrictEqual(compiled.errors, [])
  const component = vm.compileFunction(parsed.script.content.replace('export default', 'return'), [])()
  for (const state of ['idle', 'starting', 'processing', 'succeeded', 'failed', 'canceled', 'recovery']) {
    const title = component.computed.title.call({ state, canceling: false })
    assert.ok(typeof title === 'string' && title.length > 0, `Missing ${state} heading`)
  }
  assert.ok(component.computed.title.call({ state: 'processing', canceling: true }).includes('Annulation'))
})

test('reader refresh failure cannot expose a previously cached Terminal choice', async () => {
  const h = make()
  h.responses['stripeTerminal/getCurrentReader'] = false
  await h.initialize()
  assert.ok(!h.instance.paymentMethods.includes(terminalMethod))
})

test('route change clears the timer and ignores the previous payment response', async () => {
  const h = make()
  await start(h)
  const pending = deferred()
  h.responses['stripeTerminal/refreshPayment'] = pending.promise
  const poll = h.tick()
  await Promise.resolve()
  const to = { params: { id: 'Table 2' }, query: { orders: [2], modals: 'true' }, path: '/cashregister/payout/Table%202' }
  h.state.orders = [order(2)]
  h.instance.$route = to
  await h.page.watch.$route.call(h.instance, to)
  pending.resolve(payment('succeeded'))
  await poll
  assert.strictEqual(h.instance.id, 'Table 2')
  assert.strictEqual(h.timers.size, 0)
  noSettlement(h)
})

test('leaving the payout never reinitializes its watcher on the parent route', async () => {
  const h = make()
  await start(h)
  const before = count(h, 'orders/getAllOrder')
  const to = { path: '/cashregister', params: {}, query: {} }
  h.page.beforeRouteLeave.call(h.instance, to, h.instance.$route, () => {})
  h.instance.$route = to
  await h.page.watch.$route.call(h.instance, to)
  assert.strictEqual(count(h, 'orders/getAllOrder'), before)
  assert.strictEqual(h.timers.size, 0)
})

test('cancel success race follows confirmed payment into receipt choice', async () => {
  const h = make()
  await start(h)
  h.responses['stripeTerminal/cancelPayment'] = payment('succeeded')
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.instance.cancelTerminalPayment()
  assert.strictEqual(h.instance.terminalState, 'succeeded')
  assert.strictEqual(h.instance.receiptDialog, true)
  assert.strictEqual(h.timers.size, 0)
})

test('confirmed Terminal archive never reapplies the pre-payment discount', async () => {
  const h = make()
  await h.initialize()
  h.instance.discountType = 'amount'
  h.instance.discountValue = 1.25
  h.instance.selectedPaymentMethod = terminalMethod
  await h.instance.requestReceiptChoice()
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { amountCents: 1075 })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { subtotal: 10.75, payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.tick()
  await h.instance.confirmReceiptChoice(false)
  const archive = h.calls.find(x => x.name === 'orders/archiveOrder').payload
  assert.strictEqual(archive.discountType, undefined)
  assert.strictEqual(archive.discountValue, undefined)
})

test('unreliable archive refresh retains paid retry IDs and never requests another payment', async () => {
  const h = make({ orders: [order(), order(2)] })
  h.responses['stripeTerminal/startPayment'] = payment('processing', { orderIds: [1, 2], amountCents: 2400 })
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { orderIds: [1, 2], amountCents: 2400 })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = h.state.orders.map(o => ({ ...o, payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 }))
    return true
  }
  await h.tick()
  h.responses['orders/getAllOrder'] = () => { h.state.orders = []; return false }
  h.responses['orders/archiveOrder'] = ({ id }) => id === 1
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(h.instance.requiresPaymentMethod, false)
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [2])
  h.responses['orders/archiveOrder'] = true
  await h.instance.requestReceiptChoice()
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'orders/archiveOrder').map(x => x.payload.id), [1, 2, 2])
})

test('cashier switch invalidates pending work and cannot offer a previous receipt', async () => {
  const h = make()
  await start(h)
  const pending = deferred()
  h.responses['stripeTerminal/refreshPayment'] = pending.promise
  const poll = h.tick()
  h.state.user = { id: 99, shopid: 2 }
  h.page.watch.cashierIdentity.call(h.instance)
  pending.resolve(payment('succeeded'))
  await poll
  assert.strictEqual(h.timers.size, 0)
  assert.strictEqual(h.instance.dialog, false)
  noSettlement(h)
})

test('manual partial archive retry can settle its remaining due order by Terminal', async () => {
  const h = make()
  await h.initialize()
  h.instance.selectedPaymentMethod = 'Espèces'
  h.responses['orders/archiveOrder'] = false
  await h.instance.requestReceiptChoice()
  await h.instance.confirmReceiptChoice(false)
  assert.strictEqual(h.instance.retryActive, true)
  h.instance.selectedPaymentMethod = terminalMethod
  await h.instance.requestReceiptChoice()
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.tick()
  assert.strictEqual(h.instance.receiptDialog, true)
  assert.strictEqual(h.instance.requiresPaymentMethod, false)
})

test('completed archive can leave while an unfinished archive blocks route changes', async () => {
  const h = make()
  await h.initialize()
  h.instance.loadingBtn = true
  const answers = []
  h.page.beforeRouteLeave.call(h.instance, {}, {}, value => answers.push(value))
  h.instance.dialog = false
  h.page.beforeRouteLeave.call(h.instance, {}, {}, value => answers.push(value))
  assert.deepStrictEqual(answers, [false, undefined])
})

test('cancellation control stays present but locked during cancellation confirmation', async () => {
  const h = make()
  await start(h)
  const pending = deferred()
  h.responses['stripeTerminal/cancelPayment'] = pending.promise
  const cancel = h.instance.cancelTerminalPayment()
  assert.strictEqual(h.instance.canCancelTerminalPayment, true)
  assert.strictEqual(h.instance.terminalBusy, true)
  await h.instance.cancelTerminalPayment()
  pending.resolve(payment('canceled'))
  await cancel
  assert.strictEqual(count(h, 'stripeTerminal/cancelPayment'), 1)
})

test('confirmed cancellation closes the cash-register terminal modal without settlement', async () => {
  const h = make()
  await start(h)
  await h.instance.cancelTerminalPayment()
  assert.strictEqual(h.instance.terminalBusy, false)
  assert.strictEqual(h.instance.terminalCanceling, false)
  assert.strictEqual(h.instance.dialog, false)
  assert.strictEqual(h.instance.receiptDialog, false)
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'navigate').map(x => x.payload), ['/cashregister'])
  noSettlement(h)
})

test('a fresh retry after final failure receives a new bounded polling budget', async () => {
  const h = make()
  await start(h)
  h.instance.terminalPollCount = 59
  h.responses['stripeTerminal/refreshPayment'] = payment('failed')
  await h.tick()
  h.state.activePayment = payment('failed')
  await h.instance.requestReceiptChoice()
  assert.strictEqual(h.instance.terminalState, 'processing')
  assert.strictEqual(h.timers.size, 1)
})

test('raw service messages never enter the payment status copy', async () => {
  const h = make()
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('failed', { failureCode: 'raw-unknown', failureMessage: 'secret-stripe-message' })
  await h.tick()
  assert.ok(!h.instance.terminalNotice.includes('secret-stripe-message'))
  assert.ok(!h.instance.terminalNotice.includes('raw-unknown'))
})

test('recovery matching requires exact, order-insensitive due IDs', () => {
  const { matchesCashRegisterTerminalAttempt: matches } = require('../helpers/cashRegister')
  assert.strictEqual(matches({ orderIds: [1, 2] }, [2, 1]), true)
  for (const ids of [[1], [1, 2, 3], [2, 3], [], [1, 1]]) {
    assert.strictEqual(matches({ orderIds: [1, 2] }, ids), false)
  }
})

test('unmatched unknown recovery is never replayed on subset or superset reload', async () => {
  for (const ids of [[1], [1, 2, 3]]) {
    const saved = storage()
    saved.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1, 2], discountType: 'none', discountValue: 0 }))
    const h = make({ storage: saved, orders: ids.map(id => order(id)) })
    await h.initialize()
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
    noSettlement(h)
  }
})

test('recovery records preserve unresolved A when B is recorded and resolved', async () => {
  const h = make()
  await h.initialize()
  h.instance.rememberTerminalAttempt({ orderIds: [1], paymentId: 91 })
  h.instance.rememberTerminalAttempt({ orderIds: [2], paymentId: 92 })
  let saved = JSON.parse(h.storage.getItem('cashregister-terminal:2:4'))
  assert.strictEqual(saved.version, 2)
  assert.strictEqual(Object.keys(saved.records).length, 2)
  h.instance.rememberTerminalAttempt(null)
  saved = JSON.parse(h.storage.getItem('cashregister-terminal:2:4'))
  assert.deepStrictEqual(Object.values(saved.records).map(x => x.paymentId), [91])
  const reloaded = make({ storage: h.storage })
  await reloaded.initialize()
  assert.strictEqual(count(reloaded, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(reloaded.instance.terminalPayment.id, 91)
})

test('A processing then B attempted then reload A never loses or repays A', async () => {
  const a = make()
  await start(a)
  a.page.beforeDestroy.call(a.instance)
  const b = make({ storage: a.storage, orders: [order(2)] })
  b.responses['stripeTerminal/startPayment'] = payment()
  await start(b)
  assert.strictEqual(b.instance.terminalPayment.id, 91)
  assert.ok(b.instance.terminalNotice.includes('autres commandes'))
  noSettlement(b)
  b.page.beforeDestroy.call(b.instance)
  const reloaded = make({ storage: a.storage })
  await reloaded.initialize()
  assert.strictEqual(count(reloaded, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(reloaded.instance.terminalPayment.id, 91)
})

test('known mismatched session reconciles by ID without replaying unselected orders', async () => {
  const saved = storage()
  saved.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1, 2], paymentId: 91 }))
  const h = make({ storage: saved })
  h.responses['stripeTerminal/refreshPayment'] = payment('processing', { orderIds: [1, 2], amountCents: 2400 })
  await h.initialize()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(h.instance.terminalPayment.id, 91)
  noSettlement(h)
})

test('a settled allocation supplies the receipt total and discount rather than the stale order subtotal', async () => {
  const h = make()
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { amountCents: 1075 })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 })]
    return true
  }
  await h.tick()
  const printed = []
  h.instance.printReceiptsForOrders = orders => printed.push(...orders)
  await h.instance.confirmReceiptChoice(true)
  assert.strictEqual(printed[0].subtotal, 10.75)
  assert.strictEqual(printed[0].subtotal_before_discount, 12)
  assert.strictEqual(printed[0].discount_amount, 1.25)
  const { buildCashierReceiptPayload } = require('../helpers/cashierReceipt')
  const receipt = buildCashierReceiptPayload({ order: printed[0], details: [], shopInfo: {} })
  assert.strictEqual(receipt.totalAmount, 10.75)
  assert.strictEqual(receipt.discountAmount, 1.25)
  assert.strictEqual(receipt.subtotalBeforeDiscount, 12)
})

test('recovery explicitly switches the real store away from another cached payment ID', async () => {
  const h = make()
  await h.initialize()
  const real = h.load(path.join(root, 'store/stripeTerminal.js'))
  const terminal = real.state()
  terminal.activePayment = payment('processing', { id: 92, orderIds: [2] })
  const previousGet = h.instance.$store.get
  h.instance.$store.get = key => key === 'stripeTerminal/activePayment' ? terminal.activePayment : previousGet(key)
  const previousDispatch = h.instance.$store.dispatch
  const localDispatch = (name, payload) => { terminal[name.slice(4)] = payload }
  h.instance.$store.dispatch = (name, payload) => {
    if (!['stripeTerminal/resetPayment', 'stripeTerminal/refreshPayment'].includes(name)) return previousDispatch(name, payload)
    h.calls.push({ name, payload })
    return real.actions[name.split('/')[1]].call({ $axios: {
      get: () => Promise.resolve({ data: { code: 200, success: true, data: payment() } }),
    } }, { state: terminal, dispatch: localDispatch }, payload)
  }
  h.instance.terminalAttempt = { orderIds: [1], paymentId: 91 }
  await h.instance.retryTerminalPayment()
  assert.strictEqual(h.instance.terminalState, 'processing')
  assert.strictEqual(terminal.activePayment.id, 91)
  assert.ok(h.calls.findIndex(x => x.name === 'stripeTerminal/resetPayment') < h.calls.findIndex(x => x.name === 'stripeTerminal/refreshPayment'))
})

test('mixed selection archives only succeeded session orders then leaves the other order payable', async () => {
  const saved = storage()
  saved.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1], paymentId: 91 }))
  const h = make({ storage: saved, orders: [order(), order(2)] })
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { amountCents: 1075 })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 }), order(2)]
    return true
  }
  await h.initialize()
  assert.strictEqual(h.instance.receiptDialog, true)
  await h.instance.confirmReceiptChoice(false)
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'orders/archiveOrder').map(x => x.payload.id), [1])
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [2])
  assert.strictEqual(h.instance.requiresPaymentMethod, true)
  assert.strictEqual(h.instance.paymentControlsLocked, false)
  assert.strictEqual(h.instance.dialog, 'true')
  h.responses['stripeTerminal/startPayment'] = payment('processing', { id: 92, orderIds: [2] })
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.deepStrictEqual(Array.from(h.calls.find(x => x.name === 'stripeTerminal/startPayment').payload.orderIds), [2])
})

test('sub-minimum discounts keep the form editable and never create a recovery record', async () => {
  for (const [type, value] of [['percent', 100], ['amount', 11.51], ['amount', 20]]) {
    const h = make()
    await h.initialize()
    h.instance.selectedPaymentMethod = terminalMethod
    h.instance.discountType = type
    h.instance.discountValue = value
    await h.instance.requestReceiptChoice()
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
    assert.strictEqual(h.instance.terminalAttempt, null)
    assert.strictEqual(h.storage.getItem('cashregister-terminal:2:4'), null)
    assert.strictEqual(h.instance.paymentControlsLocked, false)
    h.instance.selectPaymentMethod('Espèces')
    assert.strictEqual(h.instance.selectedPaymentMethod, 'Espèces')
    noSettlement(h)
  }
})

test('close button is disabled throughout Terminal work', () => {
  const parsed = compiler.parseComponent(fs.readFileSync(pagePath, 'utf8'))
  const template = compiler.compile(parsed.template.content)
  const find = node => {
    if (node.attrsMap && node.attrsMap['aria-label'] === "Fermer la modal d'encaissement") return node
    return (node.children || []).map(find).find(Boolean)
  }
  const button = find(template.ast)
  assert.strictEqual(button.attrsMap[':disabled'], 'loadingBtn || terminalBusy')
})

test('paid recovery survives receipt dismissal and clears only after every allocated order closes', async () => {
  const h = make({ orders: [order(), order(2)] })
  h.responses['stripeTerminal/startPayment'] = payment('processing', { orderIds: [1, 2], amountCents: 2400 })
  await start(h)
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { orderIds: [1, 2], amountCents: 2150 })
  await h.tick()
  assert.strictEqual(Object.values(JSON.parse(h.storage.getItem('cashregister-terminal:2:4')).records)[0].paymentId, 91)
  h.page.beforeDestroy.call(h.instance)
  for (const id of [1, 2]) {
    const reloaded = make({ storage: h.storage, orders: [order(id)] })
    reloaded.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { orderIds: [1, 2], amountCents: 2150 })
    await reloaded.initialize()
    assert.strictEqual(count(reloaded, 'stripeTerminal/startPayment'), 0)
    assert.strictEqual(reloaded.instance.terminalReceiptOrders[0].subtotal, 10.75)
    await reloaded.instance.confirmReceiptChoice(false)
    if (id === 1) assert.ok(h.storage.getItem('cashregister-terminal:2:4'))
    else assert.strictEqual(h.storage.getItem('cashregister-terminal:2:4'), null)
  }
})

test('reconciled unrelated paid A remains recoverable without preventing a new payment for B', async () => {
  const h = make({ orders: [order(2)] })
  h.storage.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1], paymentId: 91 }))
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  await start(h)
  noSettlement(h)
  assert.strictEqual(h.instance.paymentControlsLocked, false)
  assert.ok(h.storage.getItem('cashregister-terminal:2:4'))
  h.responses['stripeTerminal/startPayment'] = payment('processing', { id: 92, orderIds: [2] })
  await h.instance.requestReceiptChoice()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  const ids = Object.values(JSON.parse(h.storage.getItem('cashregister-terminal:2:4')).records).map(x => x.paymentId)
  assert.deepStrictEqual(ids, [91, 92])
})

test('mixed receipt identifies only the settled orders and preserves a failed paid archive retry', async () => {
  const h = make({ orders: [order(), order(2)] })
  h.storage.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1], paymentId: 91 }))
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded')
  await h.initialize()
  assert.strictEqual(h.instance.receiptOrderNumbers, '#A1')
  const template = compiler.parseComponent(fs.readFileSync(pagePath, 'utf8')).template.content
  assert.ok(/cashregister-receipt-modal__copy[\s\S]*?\{\{ receiptOrderNumbers \}\}/.test(template))
  h.responses['orders/archiveOrder'] = false
  h.responses['orders/getAllOrder'] = false
  await h.instance.confirmReceiptChoice(false)
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [1, 2])
  assert.deepStrictEqual(Array.from(h.instance.retryDueOrderIds), [2])
  h.responses['orders/archiveOrder'] = true
  await h.instance.requestReceiptChoice()
  await h.instance.confirmReceiptChoice(false)
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'orders/archiveOrder').map(x => x.payload.id), [1, 1])
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [2])
  assert.strictEqual(h.instance.requiresPaymentMethod, true)
  assert.strictEqual(h.instance.paymentControlsLocked, false)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
})

test('a selection paid elsewhere during preflight does not leave the form permanently starting', async () => {
  const h = make()
  await h.initialize()
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [order(1, { payment_status: 'paid', payment: 'Espèces' })]
    return true
  }
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  assert.strictEqual(h.instance.terminalState, 'idle')
  assert.strictEqual(h.instance.paymentControlsLocked, false)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(h.storage.getItem('cashregister-terminal:2:4'), null)
})

test('successive paid sessions each use their own authoritative receipt without starting payment', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91 }),
    order(2, { payment_status: 'paid', payment: 'Carte bancaire', payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 92 })] })
  h.responses['stripeTerminal/refreshPayment'] = id => payment('succeeded', { id, orderIds: [id === 91 ? 1 : 2], amountCents: 1075 })
  await h.initialize()
  const printed = []
  h.instance.printReceiptsForOrders = orders => printed.push(...orders)
  await h.instance.confirmReceiptChoice(true)
  await h.instance.requestReceiptChoice()
  await h.instance.confirmReceiptChoice(true)
  assert.deepStrictEqual(printed.map(o => [o.id, o.subtotal]), [[1, 10.75], [2, 10.75]])
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(count(h, 'stripeTerminal/refreshPayment'), 2)
})

test('another cashier closes authoritative paid A and leaves unpaid B available without payment-status authorization', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire - TPE Stripe',
    payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1075 }), order(2)] })
  h.state.user = { id: 99, shopid: 2 }
  h.state.reader = null
  h.responses['stripeTerminal/refreshPayment'] = false
  await h.initialize()
  assert.strictEqual(h.instance.receiptDialog, true)
  assert.strictEqual(count(h, 'stripeTerminal/refreshPayment'), 0)
  const printed = []
  h.instance.printReceiptsForOrders = orders => printed.push(...orders)
  await h.instance.confirmReceiptChoice(true)
  assert.deepStrictEqual(printed.map(o => [o.id, o.subtotal]), [[1, 10.75]])
  assert.deepStrictEqual(h.calls.filter(x => x.name === 'orders/archiveOrder').map(x => x.payload.id), [1])
  assert.deepStrictEqual(Array.from(h.instance.ordersToArchive), [2])
  assert.strictEqual(h.instance.requiresPaymentMethod, true)
  assert.strictEqual(h.instance.paymentControlsLocked, false)
  h.instance.selectPaymentMethod('Espèces')
  await h.instance.requestReceiptChoice()
  assert.strictEqual(h.instance.receiptDialog, true)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.strictEqual(count(h, 'stripeTerminal/cancelPayment'), 0)
})

test('unpaid, unlinked or malformed allocation data cannot bypass Terminal confirmation', async () => {
  for (const patch of [{ payment_status: 'unpaid' }, { stripe_terminal_amount_cents: null },
    { stripe_terminal_amount_cents: -1 }, { stripe_terminal_amount_cents: 10.5 },
    { payment_provider: 'stripe' }]) {
    const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire',
      payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1075, ...patch })] })
    h.responses['stripeTerminal/refreshPayment'] = false
    await h.initialize()
    noSettlement(h)
  }
})

test('Terminal paid receipts scale order and line VAT while the manual snapshot stays unchanged', async () => {
  const details = [{ id: 10, name: 'Menu', qty: 1, price: 12, total: 12, vat_rate: 20,
    total_ht: 10, total_vat: 2, unit_price_ht: 10, unit_vat: 2 }]
  for (const terminal of [true, false]) {
    const h = make({ orders: [order(1, { total_ht: 10, total_vat: 2 })], details })
    await h.initialize()
    h.instance.selectPaymentMethod(terminal ? terminalMethod : 'Espèces')
    await h.instance.requestReceiptChoice()
    if (terminal) {
      h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', { amountCents: 1075 })
      await h.tick()
    }
    const printed = []
    h.instance.printReceiptsForOrders = orders => printed.push(...orders)
    await h.instance.confirmReceiptChoice(true)
    const receiptOrder = printed[0]
    assert.strictEqual(receiptOrder.total_ht, terminal ? 8.96 : 10)
    assert.strictEqual(receiptOrder.total_vat, terminal ? 1.79 : 2)
    const { buildCashierReceiptPayload } = require('../helpers/cashierReceipt')
    const receipt = buildCashierReceiptPayload({ order: receiptOrder, details: receiptOrder.receiptDetails, shopInfo: { activate_tva: true } })
    assert.strictEqual(receipt.totalAmount, terminal ? 10.75 : 12)
    assert.strictEqual(receipt.discountAmount, terminal ? 1.25 : 0)
    assert.deepStrictEqual(JSON.parse(JSON.stringify(receipt.vatBreakdown)), [{ vatRate: 20,
      totalHt: terminal ? 8.96 : 10, totalVat: terminal ? 1.79 : 2, totalTtc: terminal ? 10.75 : 12 }])
    assert.strictEqual(receipt.details[0].total, receipt.totalAmount)
    assert.strictEqual(Math.round((receiptOrder.total_ht + receiptOrder.total_vat) * 100), Math.round(receipt.totalAmount * 100))
    assert.strictEqual(details[0].total_ht, 10, 'The source line must not be mutated')
  }
})

test('Terminal counter receipt also prints the card ticket', async () => {
  const h = make({ details: [{ id: 10, name: 'Menu', qty: 1, total: 10.75 }] })
  await h.initialize()
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  h.responses['stripeTerminal/refreshPayment'] = payment('succeeded', {
    amountCents: 1075,
    cardTicket: {
      brand: 'visa',
      last4: '4242',
      authorizationCode: '123456',
    },
  })
  h.responses['orders/getAllOrder'] = () => {
    h.state.orders = [
      order(1, {
        subtotal: 10.75,
        payment_status: 'paid',
        payment: 'Carte bancaire - TPE Stripe',
        payment_provider: 'stripe_terminal',
        stripe_terminal_payment_id: 91,
        stripe_terminal_amount_cents: 1075,
      }),
    ]
    return true
  }

  await h.tick()
  await h.instance.confirmReceiptChoice(true)

  const printJobs = h.calls.filter((call) => call.name === 'printing/postPrintingJob')
  assert.deepStrictEqual(
    printJobs.map((job) => job.payload.ticketType),
    ['caisse']
  )
  assert.strictEqual(printJobs[0].payload.orderId, 1)
  assert.match(printJobs[0].payload.requete, /Paiement accepté/)
  assert.match(printJobs[0].payload.requete, /PAN : \*\*\*\*\*\*\*\*\*\*\*\*4242/)
})

test('legacy invalid exact recovery is discarded so current discount edits can start a valid payment', async () => {
  for (const [discountType, discountValue] of [['percent', 100], ['amount', 1151], ['amount', 'invalid']]) {
    const h = make()
    h.storage.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1], discountType, discountValue }))
    h.instance.discountType = 'amount'
    h.instance.discountValue = 1.25
    await h.initialize()
    assert.strictEqual(h.storage.getItem('cashregister-terminal:2:4'), null)
    assert.strictEqual(h.instance.terminalAttempt, null)
    assert.strictEqual(h.instance.discountValue, 1.25, 'Recovery cannot overwrite current form edits')
    assert.strictEqual(h.instance.paymentControlsLocked, false)
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
    h.instance.selectPaymentMethod('Espèces')
    assert.strictEqual(h.instance.selectedPaymentMethod, 'Espèces')
    h.instance.clearDiscount()
    h.instance.discountType = 'amount'
    h.instance.discountValue = 1.25
    h.instance.selectPaymentMethod(terminalMethod)
    h.responses['stripeTerminal/startPayment'] = payment('processing', { amountCents: 1075 })
    await h.instance.requestReceiptChoice()
    assert.strictEqual(h.instance.terminalState, 'processing')
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
    assert.strictEqual(h.calls.find(x => x.name === 'stripeTerminal/startPayment').payload.discountValue, 125)
  }
})

test('discarding invalid pending A preserves unrelated recovery records', async () => {
  const h = make()
  h.storage.setItem('cashregister-terminal:2:4', JSON.stringify({ version: 2, records: {
    'pending:1': { orderIds: [1], discountType: 'percent', discountValue: 100 },
    '92:2': { orderIds: [2], paymentId: 92, status: 'succeeded' },
  } }))
  await h.initialize()
  const records = Object.values(JSON.parse(h.storage.getItem('cashregister-terminal:2:4')).records)
  assert.deepStrictEqual(records, [{ orderIds: [2], paymentId: 92, status: 'succeeded' }])
})

test('recovery never discards real session or PI identities even with an invalid saved discount', async () => {
  for (const identity of [{ paymentId: 91 }, { stripePaymentIntentId: 'pi_saved' },
    { stripe_payment_intent_id: 'pi_saved' }, { paymentIntentId: 'pi_saved' }]) {
    const h = make()
    h.storage.setItem('cashregister-terminal:2:4', JSON.stringify({ orderIds: [1], discountType: 'percent', discountValue: 100, ...identity }))
    await h.initialize()
    assert.ok(h.storage.getItem('cashregister-terminal:2:4'))
    assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
    if (!identity.paymentId) assert.strictEqual(h.instance.terminalState, 'recovery')
    noSettlement(h)
  }
})

test('an ambiguous valid start keeps its original recovery even if refreshed prices later make its discount invalid', async () => {
  const h = make()
  await h.initialize()
  h.instance.discountType = 'amount'
  h.instance.discountValue = 10
  h.responses['stripeTerminal/startPayment'] = false
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  h.state.orders = [order(1, { subtotal: 5 })]
  await h.instance.retryTerminalPayment()
  assert.ok(h.storage.getItem('cashregister-terminal:2:4'))
  assert.strictEqual(h.instance.terminalState, 'recovery')
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
})

test('authoritative paid recovery clears a stale real-store A context before B starts', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire',
    payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1075 }), order(2)] })
  const real = h.load(path.join(root, 'store/stripeTerminal.js'))
  const terminal = real.state()
  terminal.activePayment = payment()
  const previousGet = h.instance.$store.get
  h.instance.$store.get = key => key === 'stripeTerminal/activePayment' ? terminal.activePayment : previousGet(key)
  const previousDispatch = h.instance.$store.dispatch
  h.instance.$store.dispatch = (name, payload) => {
    if (!['stripeTerminal/resetPayment', 'stripeTerminal/refreshPayment', 'stripeTerminal/startPayment'].includes(name)) return previousDispatch(name, payload)
    h.calls.push({ name, payload })
    return real.actions[name.split('/')[1]].call({ $axios: {
      get: () => Promise.resolve({ data: { code: 403, success: false } }),
      post: () => Promise.resolve({ data: { code: 200, success: true, data: payment('processing', { id: 92, orderIds: [2] }) } }),
    } }, { state: terminal, dispatch: (name, value) => { terminal[name.slice(4)] = value } }, payload)
  }
  await h.initialize()
  await h.instance.confirmReceiptChoice(false)
  h.instance.selectPaymentMethod(terminalMethod)
  await h.instance.requestReceiptChoice()
  assert.strictEqual(h.instance.terminalState, 'processing')
  assert.strictEqual(terminal.activePayment.id, 92)
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.strictEqual(count(h, 'stripeTerminal/refreshPayment'), 0)
})

test('destroy during paid-order context reset cannot open a receipt afterward', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment: 'Carte bancaire',
    payment_provider: 'stripe_terminal', stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1075 })] })
  const pending = deferred()
  h.responses['stripeTerminal/resetPayment'] = pending.promise
  const loading = h.initialize()
  for (let i = 0; i < 10; i++) await Promise.resolve()
  h.page.beforeDestroy.call(h.instance)
  pending.resolve(true)
  await loading
  noSettlement(h)
  assert.strictEqual(h.timers.size, 0)
})

test('delivery and mixed selections disable inline discounts and preserve accepted settlement total', () => {
  const h = make({ orders: [order(1, { fulfillment_type: 'delivery', delivery_id: '9007199254740993', delivery_status: 'assigned', status: 1 }), order(2)] })
  h.instance.ordersToArchive = [1, 2]
  h.instance.ordersLoaded = true
  h.instance.discountType = 'percent'
  h.instance.discountValue = 50
  assert.strictEqual(h.instance.hasDeliveryOrders, true)
  assert.strictEqual(h.instance.discountAmount, 0)
  assert.strictEqual(h.instance.effectiveDueAmount, 24)
  h.instance.openDiscountDialog()
  assert.strictEqual(h.instance.discountDialog, false)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(h.instance.orderDiscountPayload(1))), {})
  assert.deepStrictEqual(JSON.parse(JSON.stringify(h.instance.orderDiscountPayload(2))), {})
  assert.strictEqual(h.instance.deliveryEditOrder.id, 1)
  h.state.orders[0].payment_status = 'paid'
  assert.strictEqual(h.instance.deliveryEditOrder, undefined)
  h.state.orders[0].payment_status = 'unpaid'
  h.state.orders[0].delivery_status = 'in_transit'
  assert.strictEqual(h.instance.deliveryEditOrder, undefined)
})

test('delivery Terminal receipt preserves product VAT and fee snapshot without scaling fee into products', async () => {
  const charge = { feeCents: 400, totalExclTaxCents: 333, taxCents: 67, vatRate: 20, fiscalPolicy: { mode: 'configured_rate', vatRate: 20 } }
  const source = order(1, { subtotal: 24, subtotal_before_discount: 20, discount_amount: 0,
    delivery_id: '9007199254740993', fulfillment_type: 'delivery', delivery_charge: charge,
    financials: { grand_total: 24, delivery_charge: charge } })
  const h = make({ orders: [source], details: [{ name: 'Menu', qty: 1, total: 20, vat_rate: 10, total_ht: 18.18, total_vat: 1.82 }] })
  h.instance.setTerminalReceiptOrders([source], payment('succeeded', { amountCents: 2400 }))
  const rows = await h.instance.buildReceiptOrdersWithDetails(h.instance.terminalReceiptOrders)
  assert.strictEqual(rows[0].receiptDetails[0].total, 20)
  assert.strictEqual(rows[0].receiptDetails[0].total_vat, 1.82)
  assert.strictEqual(rows[0].subtotal_before_discount, 20)
  const payload = h.load(path.join(root, 'helpers/cashierReceipt.js')).buildCashierReceiptPayload({ order: rows[0], details: rows[0].receiptDetails })
  assert.strictEqual(payload.totalAmount, 24)
  assert.strictEqual(payload.vatBreakdown[1].totalVat, 0.67)
  assert.strictEqual(payload.subtotalBeforeDiscount, 24)
})

test('paid recovery retains the historic terminal name in cash and card receipts', async () => {
  const h = make({ orders: [order(1, { payment_status: 'paid', payment_provider: 'stripe_terminal',
    stripe_terminal_payment_id: 91, stripe_terminal_amount_cents: 1200, terminal_reader_label: 'TPE terrasse' })] })
  await h.initialize()
  assert.strictEqual(h.instance.terminalReceiptOrders[0].terminal_reader_label, 'TPE terrasse')
  assert.strictEqual(h.instance.buildTerminalCardTicketPayloads(h.instance.terminalReceiptOrders)[0].readerLabel, 'TPE terrasse')
})

test('checkout handoff starts TPE and collects without archiving a pending order', async () => {
  const h = make()
  Object.assign(h.instance.$route.query, { terminal: '1', collectOnly: '1', receipt: '0', returnTo: '/caisse/menu' })
  await h.initialize()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 1)
  assert.strictEqual(count(h, 'orders/archiveOrder'), 0)
  assert.strictEqual(count(h, 'navigate'), 0)
  h.state.activePayment = payment('succeeded', { readerLabel: 'TPE terrasse' })
  await h.tick()
  await Promise.resolve()
  assert.strictEqual(count(h, 'orders/archiveOrder'), 0)
  assert.ok(h.calls.some(call => call.name === 'navigate' && call.payload === '/caisse/menu'))
  assert.strictEqual(h.state.orders[0].payment_status, 'unpaid', 'view must not forge local paid state')
})

test('checkout handoff reports an unavailable assigned terminal and allows closing', async () => {
  const h = make()
  h.state.reader = null
  Object.assign(h.instance.$route.query, { terminal: '1', collectOnly: '1', returnTo: '/orders/detail/1' })
  await h.initialize()
  assert.strictEqual(count(h, 'stripeTerminal/startPayment'), 0)
  assert.ok(h.instance.terminalNotice)
  h.instance.btnNo()
  await Promise.resolve()
  assert.ok(h.calls.some(call => call.name === 'navigate' && call.payload === '/orders/detail/1'))
})

const run = async () => {
  let failed = 0
  const selected = tests.filter(test => !process.env.TASK15_PAYOUT_FILTER || test.name.includes(process.env.TASK15_PAYOUT_FILTER))
  for (const { name, run } of selected) {
    try { await run(); console.log(`PASS ${name}`) } catch (error) {
      failed++
      console.error(`FAIL ${name}: ${error.message}`)
    }
  }
  console.log(`${selected.length - failed}/${selected.length} Terminal payout tests passed`)
  if (failed) process.exitCode = 1
}
run().catch(error => { console.error(error); process.exitCode = 1 })
