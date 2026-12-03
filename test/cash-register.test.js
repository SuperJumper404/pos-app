const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')
const {
  archiveOrdersSafely,
  buildTableSettlementCandidate,
  buildCashRegisterCustomerRows,
  getCashRegisterPaymentSummary,
  isCashRegisterOrderArchivable,
  normalizeOrderIds,
  resolveRetryDueOrderIds,
  summarizeArchiveResults,
} = require('../helpers/cashRegister')

const root = path.resolve(__dirname, '..')
const deferred = () => {
  let settleResolve
  let settleReject
  const promise = new Promise((resolve, reject) => {
    settleResolve = resolve
    settleReject = reject
  })
  return { promise, resolve: settleResolve, reject: settleReject }
}

const loadModule = (filename) => {
  let source = fs.readFileSync(filename, 'utf8')
  if (filename.endsWith('.vue')) {
    source = compiler.parseComponent(source).script.content
  }
  const code = babel.transformSync(source, {
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    localStorage: { getItem: () => 'test-token' },
    require: (name) => {
      if (!name.startsWith('@/') && !name.startsWith('.')) return require(name)
      let target = name.startsWith('@/')
        ? path.join(root, name.slice(2))
        : path.resolve(path.dirname(filename), name)
      if (!path.extname(target)) target += '.js'
      return loadModule(target)
    },
  }, { filename })
  return module.exports
}

const orders = [
  {
    id: 1,
    customer: 'Alice',
    subtotal: 12,
    payment_status: 'paid',
    payment_provider: 'stripe',
    payment: 'Apple Pay',
  },
  {
    id: 2,
    customer: 'Alice',
    subtotal: 8,
    payment_status: 'unpaid',
    payment: 'Paiement au comptoir',
  },
  {
    id: 3,
    customer: 'Bob',
    subtotal: 5,
    payment_status: 'requires_payment',
    payment_provider: 'stripe',
    payment: 'Stripe',
  },
]

assert.deepStrictEqual(getCashRegisterPaymentSummary(orders), {
  dueAmount: 13,
  paidAmount: 12,
  totalAmount: 25,
  dueOrderIds: [2, 3],
  paidOrderIds: [1],
  allOrderIds: [1, 2, 3],
  hasAmountDue: true,
  hasAlreadyPaidAmount: true,
})

assert.deepStrictEqual(buildCashRegisterCustomerRows(orders), [
  {
    customer: 'Alice',
    sum_amount: 8,
    paid_amount: 12,
    total_amount: 20,
    ids: [1, 2],
    dueOrderIds: [2],
    paidOrderIds: [1],
    hasAmountDue: true,
    hasAlreadyPaidAmount: true,
  },
  {
    customer: 'Bob',
    sum_amount: 5,
    paid_amount: 0,
    total_amount: 5,
    ids: [3],
    dueOrderIds: [3],
    paidOrderIds: [],
    hasAmountDue: true,
    hasAlreadyPaidAmount: false,
  },
])

assert.deepStrictEqual(
  getCashRegisterPaymentSummary([
    {
      id: 6,
      customer: 'Counter Bug',
      subtotal: 4,
      payment_status: 'paid',
      payment: 'Paiement au comptoir',
    },
  ]),
  {
    dueAmount: 4,
    paidAmount: 0,
    totalAmount: 4,
    dueOrderIds: [6],
    paidOrderIds: [],
    allOrderIds: [6],
    hasAmountDue: true,
    hasAlreadyPaidAmount: false,
  }
)

assert.strictEqual(
  isCashRegisterOrderArchivable({
    payment_status: 'requires_payment',
    payment_provider: 'stripe',
    stock_reservation_status: 'released',
  }),
  false
)
assert.strictEqual(
  isCashRegisterOrderArchivable({
    payment_status: 'requires_payment',
    payment_provider: 'stripe',
    stock_reservation_status: 'reserved',
  }),
  true
)
assert.deepStrictEqual(
  buildCashRegisterCustomerRows([
    {
      id: 5,
      customer: 'Expired Stripe',
      subtotal: 15,
      payment_status: 'requires_payment',
      payment_provider: 'stripe',
      stock_reservation_status: 'released',
    },
  ]),
  []
)

assert.deepStrictEqual(
  buildCashRegisterCustomerRows([
    {
      id: 4,
      customer: 'Charlie',
      subtotal: 9,
      payment_status: 'paid',
      payment_provider: 'stripe',
      payment: 'Carte',
    },
  ]),
  [
    {
      customer: 'Charlie',
      sum_amount: 0,
      paid_amount: 9,
      total_amount: 9,
      ids: [4],
      dueOrderIds: [],
      paidOrderIds: [4],
      hasAmountDue: false,
      hasAlreadyPaidAmount: true,
    },
  ]
)

assert.deepStrictEqual(normalizeOrderIds(['1', 2, 'bad', null]), [1, 2])
assert.deepStrictEqual(normalizeOrderIds('7'), [7])
assert.deepStrictEqual(normalizeOrderIds(undefined), [])

assert.deepStrictEqual(
  buildTableSettlementCandidate([
    { id: 8, status: 3, subtotal: 6.5, payment_status: 'unpaid' },
    { id: '8', status: 3, subtotal: 6.5, payment_status: 'unpaid' },
    { id: 9, status: 3, subtotal: 4, payment_status: 'paid', payment: 'Carte' },
    { id: 10, status: 3, subtotal: 5, payment_status: 'requires_payment', payment_provider: 'stripe', stock_reservation_status: 'released' },
    { id: 11, status: 2, subtotal: 7, payment_status: 'unpaid' },
    { id: 12, status: 3, subtotal: 3.25, payment_status: 'requires_payment', payment_provider: 'stripe', stock_reservation_status: 'reserved' },
  ]),
  { orderIds: [8, 12], dueAmount: 9.75, hasEligibleOrders: true }
)
assert.deepStrictEqual(
  buildTableSettlementCandidate([
    { id: 20, status: 3, subtotal: 9, payment_status: 'paid', payment: 'Carte' },
  ]),
  { orderIds: [], dueAmount: 0, hasEligibleOrders: false }
)

assert.deepStrictEqual(summarizeArchiveResults([1, 2, 3], [true, false, true]), {
  successfulOrderIds: [1, 3],
  failedOrderIds: [2],
  allSucceeded: false,
})

assert.deepStrictEqual(summarizeArchiveResults(['1', 2], [true, true]), {
  successfulOrderIds: [1, 2],
  failedOrderIds: [],
  allSucceeded: true,
})

assert.deepStrictEqual(summarizeArchiveResults(['1', 2, '3'], [true]), {
  successfulOrderIds: [1],
  failedOrderIds: [2, 3],
  allSucceeded: false,
})

assert.deepStrictEqual(summarizeArchiveResults([], []), {
  successfulOrderIds: [],
  failedOrderIds: [],
  allSucceeded: false,
})

assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: [{ id: 2, payment_status: 'paid' }],
    refreshSucceeded: true,
  }),
  { reliable: true, orderIds: [2], dueOrderIds: [] }
)
assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: [{ id: 2, payment_status: 'unpaid' }],
    refreshSucceeded: true,
  }),
  { reliable: true, orderIds: [2], dueOrderIds: [2] }
)
assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: [{ id: 2, payment_status: 'paid' }],
    refreshSucceeded: false,
  }),
  { reliable: false, orderIds: [2], dueOrderIds: [2] }
)
assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: [],
    refreshSucceeded: true,
  }),
  { reliable: true, orderIds: [], dueOrderIds: [] }
)
assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: [{ id: 99, payment_status: 'refunded' }],
    refreshSucceeded: true,
  }),
  { reliable: true, orderIds: [], dueOrderIds: [] }
)
assert.deepStrictEqual(
  resolveRetryDueOrderIds({
    failedOrderIds: [2],
    fallbackDueOrderIds: [2],
    refreshedOrders: null,
    refreshSucceeded: true,
  }),
  { reliable: false, orderIds: [2], dueOrderIds: [2] }
)
for (const malformedOrders of [
  [{ payment_status: 'paid' }],
  [{ id: 'not-an-id', payment_status: 'paid' }],
  [{ id: 2 }],
  [{ id: 2, payment_status: 'unknown' }],
  [null],
]) {
  assert.deepStrictEqual(
    resolveRetryDueOrderIds({
      failedOrderIds: [2],
      fallbackDueOrderIds: [2],
      refreshedOrders: malformedOrders,
      refreshSucceeded: true,
    }),
    { reliable: false, orderIds: [2], dueOrderIds: [2] }
  )
}
const runAsyncAssertions = async () => {
  const attemptedOrderIds = []
  const archiveSummary = await archiveOrdersSafely(
    [1, 2, 3, 4],
    (orderId) => {
      attemptedOrderIds.push(orderId)
      if (orderId === 1) throw new Error('sync failure')
      if (orderId === 2) return Promise.reject(new Error('async failure'))
      if (orderId === 3) return false
      return true
    }
  )

  assert.deepStrictEqual(attemptedOrderIds, [1, 2, 3, 4])
  assert.deepStrictEqual(archiveSummary, {
    successfulOrderIds: [4],
    failedOrderIds: [1, 2, 3],
    allSucceeded: false,
  })

  const cashRegisterPage = loadModule(
    path.join(root, 'pages/cashregister/index.vue')
  ).default
  const refreshedOrders = [
    { id: 31, status: 3, service_point_id: 7, subtotal: 8, payment_status: 'unpaid' },
    { id: 32, status: 3, service_point_id: 7, subtotal: 4, payment_status: 'paid', payment: 'Carte' },
    { id: 33, status: 3, service_point_id: 7, subtotal: 5, payment_status: 'unpaid' },
  ]
  const navigationCalls = []
  const refreshRequest = deferred()
  let refreshCalls = 0
  const pageInstance = {
    selectedOrders: [],
    currentSelectedTable: null,
    tableCheckoutPending: false,
    dataTables: [{ id: 7, name: 'Terrasse' }],
    getAllOrders: [{ id: 30, status: 3, service_point_id: 7, subtotal: 99, payment_status: 'unpaid' }],
    $store: {
      dispatch: (name) => {
        assert.strictEqual(name, 'orders/getAllOrder')
        refreshCalls += 1
        return refreshRequest.promise.then(() => {
          pageInstance.getAllOrders = refreshedOrders
          return true
        })
      },
    },
    $router: { push: (route) => navigationCalls.push(route) },
  }
  for (const [name, method] of Object.entries(cashRegisterPage.methods)) {
    pageInstance[name] = method.bind(pageInstance)
  }
  const firstNavigation = pageInstance.goToTablePayout({
    tableId: 7,
    tableName: 'Terrasse',
    finished: pageInstance.getAllOrders,
  })
  const secondNavigation = pageInstance.goToTablePayout({
    tableId: 7,
    tableName: 'Terrasse',
    finished: pageInstance.getAllOrders,
  })
  assert.strictEqual(pageInstance.tableCheckoutPending, true)
  assert.strictEqual(refreshCalls, 1)
  refreshRequest.resolve()
  await Promise.all([firstNavigation, secondNavigation])
  assert.strictEqual(pageInstance.tableCheckoutPending, false)
  assert.strictEqual(navigationCalls.length, 1)
  assert.strictEqual(navigationCalls[0].path, '/cashregister/payout/Terrasse')
  assert.strictEqual(navigationCalls[0].query.mode, 'table')
  assert.strictEqual(navigationCalls[0].query.tableId, 7)
  assert.deepStrictEqual(Array.from(navigationCalls[0].query.orders), [31, 33])
  assert.match(navigationCalls[0].query.settlementKey, /^[0-9a-f]{8}-[0-9a-f-]{27}$/i)

  const cashRegisterTemplate = compiler.parseComponent(
    fs.readFileSync(path.join(root, 'pages/cashregister/index.vue'), 'utf8')
  ).template.content
  assert.ok(!cashRegisterTemplate.includes('Encaisser toute la table'))
  assert.ok(!cashRegisterTemplate.includes('@click="goToTablePayout(table)"'))
  assert.ok(cashRegisterTemplate.includes('@click="goToPayout(table)"'))
  assert.ok(cashRegisterTemplate.includes('Autres actions'))

  pageInstance.setOrderSelection(7, [{ ids: [33], hasAmountDue: true }])
  const clickCollect = { tableId: 7, pointType: 'click_collect', finished: [
    { ...refreshedOrders[2], payment_status: 'paid', payment_provider: 'counter', payment: 'Paiement au comptoir' },
  ] }
  assert.ok(pageInstance.canStartSplit(clickCollect))
  assert.ok(!pageInstance.canStartSplit({ ...clickCollect, finished: [
    { ...clickCollect.finished[0], payment: 'Carte bancaire' },
  ] }))
  const splitDialog = loadModule(path.join(root, 'components/cashregister/SplitPaymentDialog.vue')).default
  let assignedReader = null
  let submittedPart
  const dialog = {
    ...splitDialog.data(),
    amount: '5,25',
    snapshot: { remainingCents: 1250 },
    $store: {
      get: key => ({
        'users/user': { id: 21, shopid: 7 },
        'shop/active_payment_provider': 'stripe',
        'shop/shop_payment_methods': ['Carte bancaire'],
      }[key]),
      dispatch: async () => assignedReader,
    },
    addPart: part => { submittedPart = part },
  }
  for (const [name, getter] of Object.entries(splitDialog.computed)) {
    Object.defineProperty(dialog, name, { get: getter.bind(dialog) })
  }
  await splitDialog.methods.loadReader.call(dialog)
  assert.match(dialog.readerNotice, /Aucun TPE Stripe actif/)
  assert.strictEqual(dialog.methods[0].text, 'Carte bancaire · TPE externe')
  assignedReader = { provider: 'stripe', assignedUserId: 21, status: 'online', isActive: true, label: 'Comptoir' }
  await splitDialog.methods.loadReader.call(dialog)
  assert.strictEqual(dialog.method, 'TPE Stripe')
  splitDialog.methods.submit.call(dialog)
  assert.strictEqual(submittedPart.amountCents, 525)
  assert.strictEqual(submittedPart.paymentMethod, 'TPE Stripe')

  pageInstance.setOrderSelection(7, [
    { ids: [31], hasAmountDue: true }, { ids: [33], hasAmountDue: true },
  ])
  const counter = { tableId: 7, tableName: 'Comptoir #1', pointType: 'counter', finished: refreshedOrders }
  pageInstance.goToGroupedPayout(counter)
  const groupedRoute = navigationCalls[1]
  assert.strictEqual(groupedRoute.path, '/cashregister/payout/Comptoir%20%231')
  assert.strictEqual(groupedRoute.query.mode, 'selection')
  assert.deepStrictEqual(Array.from(groupedRoute.query.orders), [31, 33])
  pageInstance.goToGroupedPayout({ ...counter, finished: refreshedOrders.map(order => order.id === 33 ? { ...order, delivery_id: '13' } : order) })
  pageInstance.goToGroupedPayout({ tableId: 8, tableName: 'Salle' })
  assert.strictEqual(navigationCalls.length, 2)

  const failedNavigationCalls = []
  const notifications = []
  pageInstance.$router.push = (route) => failedNavigationCalls.push(route)
  pageInstance.$store.dispatch = (name, message) => {
    if (name === 'orders/getAllOrder') return Promise.reject(new Error('network down'))
    notifications.push({ name, message })
    return Promise.resolve(true)
  }
  await pageInstance.goToTablePayout({ tableId: 7, tableName: 'Terrasse', finished: [] })
  assert.deepStrictEqual(failedNavigationCalls, [])
  assert.strictEqual(notifications[0].name, 'notifications/error')
  assert.ok(notifications[0].message.includes("Impossible d'actualiser"))

  const ordersStore = loadModule(path.join(root, 'store/orders.js'))
  const posts = []
  const settlementDispatches = []
  const storeContext = { dispatch: (...args) => settlementDispatches.push(args) }
  const settlement = { id: 71, archivedOrders: [{ id: 31 }] }
  const success = await ordersStore.actions.createTableSettlement.call({
    $axios: { post: (...args) => Promise.resolve().then(() => {
      posts.push(args)
      return { data: { data: settlement } }
    }) },
  }, storeContext, {
    orderIds: [31, 33],
    paymentMethod: 'Espèces',
    discountType: 'percent',
    discountValue: 10,
    idempotencyKey: 'settlement-key',
  })
  assert.deepStrictEqual(JSON.parse(JSON.stringify(success)), { ok: true, settlement })
  assert.strictEqual(posts[0][0], '/baseurl/api/v1/cash-register/settlements')
  assert.deepStrictEqual(JSON.parse(JSON.stringify(posts[0][1])), {
    orderIds: [31, 33],
    paymentMethod: 'Espèces',
    discountType: 'percent',
    discountValue: 10,
    idempotencyKey: 'settlement-key',
  })

  const settlementError = new Error('Table orders changed.')
  settlementError.response = { data: {
    message: 'Table orders changed.', data: { code: 'TABLE_ORDERS_CHANGED' },
  } }
  const failure = await ordersStore.actions.createTableSettlement.call({
    $axios: { post: () => Promise.reject(settlementError) },
  }, storeContext, { orderIds: [31] })
  assert.deepStrictEqual(settlementDispatches, [], 'Settlement failures return to their scoped caller without publishing shared errors')
  assert.deepStrictEqual(JSON.parse(JSON.stringify(failure)), {
    ok: false,
    code: 'TABLE_ORDERS_CHANGED',
    message: 'Table orders changed.',
  })

  const orderDispatches = []
  const getAllResult = await ordersStore.actions.getAllOrder.call({
    $axios: { get: () => Promise.reject(new Error('offline')) },
  }, { dispatch: (...args) => orderDispatches.push(args) })
  assert.strictEqual(getAllResult, false)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(orderDispatches)), [
    ['set/message', 'Impossible de récupérer les commandes.'],
    ['set/dataOrders', []],
  ])

  const payoutSource = fs.readFileSync(
    path.join(__dirname, '../pages/cashregister/payout/_id.vue'),
    'utf8'
  )
  assert.ok(payoutSource.includes('archiveOrdersSafely'))
  assert.ok(!payoutSource.includes('Promise.allSettled'))
  assert.ok(payoutSource.includes('notify: false'))
  assert.ok(payoutSource.includes('this.$router.replace'))
  assert.ok(payoutSource.includes('if (!orderIds.length)'))
  assert.ok(payoutSource.includes('resolveRetryDueOrderIds'))
  assert.ok(
    payoutSource.includes(
      'this.ordersToArchive = retryDueResolution.orderIds'
    )
  )
  assert.ok(!payoutSource.includes('retryPaymentMethod'))
  assert.ok(payoutSource.includes('retryActive'))
  assert.ok(!payoutSource.includes('retryRequiresPaymentMethod'))
  assert.ok(!payoutSource.includes('paymentSummary.dueOrderIds.length'))
  assert.ok(payoutSource.includes('selectedPaymentMethod'))
  assert.ok(payoutSource.includes('paymentMethodIcon'))
  assert.ok(payoutSource.includes('discountDialog'))
  assert.ok(payoutSource.includes('applyDiscount'))
  assert.ok(payoutSource.includes('discountType: this.effectiveDiscountType'))
  assert.ok(payoutSource.includes('discountValue: this.effectiveDiscountValue'))
  assert.ok(payoutSource.includes(':disabled="loadingBtn || terminalBusy"'))
  assert.ok(payoutSource.includes('if (this.loadingBtn) return'))
  assert.ok(payoutSource.includes("this.$route.path !== '/cashregister'"))
  assert.ok(payoutSource.includes('displayOrderNumbers'))
  assert.ok(payoutSource.includes('ordernumber'))
  assert.ok(payoutSource.includes('cashregister-payout-total__orders'))
  assert.ok(payoutSource.includes('cashregister-payout-order'))
  assert.ok(payoutSource.includes('cashregister-payout-order__numbers'))
  assert.ok(payoutSource.includes('mdi-tag-percent-outline'))
  assert.ok(payoutSource.includes('mdi-percent'))
  assert.ok(payoutSource.includes('cashregister-discount-title'))
  assert.ok(payoutSource.includes('getPaymentMethodOptions'))
  const { getPaymentMethodOptions } = require('../helpers/paymentMethods')
  assert.deepStrictEqual(
    getPaymentMethodOptions(['ESPÈCES ', 'Ticket resto', 'Cheques'])
      .map(({ value, icon }) => [value, icon]),
    [
      ['Espèces', 'mdi-cash-multiple'],
      ['Ticket restaurant', 'mdi-ticket-confirmation'],
      ['Chèque', 'mdi-checkbook'],
    ]
  )
  assert.ok(!payoutSource.includes("ordersToArchive.join(', ')"))
  assert.ok(payoutSource.includes('receiptDialog'))
  assert.ok(payoutSource.includes('@click="requestReceiptChoice"'))
  assert.ok(payoutSource.includes('confirmReceiptChoice(true)'))
  assert.ok(payoutSource.includes('confirmReceiptChoice(false)'))
  assert.ok(payoutSource.includes('buildCashierReceiptPayload'))
  assert.ok(payoutSource.includes('sendReceiptBundle'))
  assert.ok(
    payoutSource.includes("'orders/getDetailOrder'"),
    'la cloture caisse doit charger les lignes produits de la commande active avant archive'
  )
  assert.ok(
    !payoutSource.includes("'history/getAllArchivedOrders'"),
    'la cloture caisse ne doit pas attendre les donnees archivees pour imprimer'
  )
  assert.ok(
    !payoutSource.includes("'history/getDetailArchivedOrder'"),
    'la cloture caisse doit eviter le detail history encore vide juste apres archive'
  )
  assert.ok(
    payoutSource.includes('details: order.receiptDetails || []'),
    'le ticket de caisse de cloture doit recevoir les lignes produits chargees'
  )
  assert.ok(
    payoutSource.includes("receipt_review_qr_url: this.$store.get('shop/receipt_review_qr_url')"),
    'le ticket de cloture doit reprendre les informations shop du ticket history'
  )
  assert.ok(payoutSource.includes('pendingPaymentMethod'))
  const btnYesSource = payoutSource.slice(payoutSource.indexOf('async btnYes'))
  assert.ok(btnYesSource.includes('? this.pendingPaymentMethod'))
  assert.ok(btnYesSource.includes('wantsReceipt'))
  assert.ok(
    btnYesSource.indexOf('buildReceiptOrdersWithDetails') <
      btnYesSource.indexOf('archiveOrdersSafely'),
    'les details produits doivent etre charges avant archiveOrdersSafely'
  )
  assert.ok(
    btnYesSource.indexOf('this.ordersToArchive = archiveSummary.failedOrderIds') <
      btnYesSource.indexOf("dispatch('orders/getAllOrder'")
  )

  const cashRegisterSource = fs.readFileSync(
    path.join(__dirname, '../pages/cashregister/index.vue'),
    'utf8'
  )
  assert.ok(cashRegisterSource.includes('tableDisplayName(table)'))
  assert.ok(cashRegisterSource.includes('tableServicePointId(table)'))
  assert.ok(cashRegisterSource.includes('x.service_point_id'))
  assert.ok(cashRegisterSource.includes("'servicePoints/getAll'"))
  assert.ok(cashRegisterSource.includes("this.$store.get('servicePoints/items')"))
  const cashRegisterDetailSource = fs.readFileSync(
    path.join(__dirname, '../pages/cashregister/details/_id.vue'),
    'utf8'
  )
  assert.ok(cashRegisterDetailSource.includes('servicePointId: this.user.id'))
  assert.ok(!cashRegisterDetailSource.includes('userId: this.user.id'))

  const ordersStoreSource = fs.readFileSync(
    path.join(__dirname, '../store/orders.js'),
    'utf8'
  )
  assert.match(ordersStoreSource, /servicePointId=\$\{encodeURIComponent\(expected\?\.servicePointId \|\| params\.servicePointId\)\}/)
  assert.ok(
    !cashRegisterSource.includes(
      'x.access === 2 || x.access === 0 || x.access === 3'
    )
  )
  assert.ok(cashRegisterSource.includes("table.name || table.username"))

  const ordersSource = fs.readFileSync(
    path.join(__dirname, '../store/orders.js'),
    'utf8'
  )
  const archiveOrderSource = ordersSource.slice(
    ordersSource.indexOf('archiveOrder'),
    ordersSource.indexOf('refundStripeOrder')
  )
  assert.ok(archiveOrderSource.includes('error.response?.data?.message'))
  assert.ok(archiveOrderSource.includes("Impossible d'archiver la commande."))
  assert.ok(archiveOrderSource.includes('params.notify !== false'))
  assert.ok(
    archiveOrderSource.includes('skipGlobalErrorNotification: params.notify === false')
  )

  console.log('cashRegister tests passed')
}

runAsyncAssertions().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
