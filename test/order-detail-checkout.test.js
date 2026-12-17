const assert = require('assert')
const fs = require('fs')
const path = require('path')
const { compileFunction } = require('node:vm')
const { test } = require('node:test')
const Vue = require('vue')
const { parseComponent } = require('vue-template-compiler')
const { transformSync } = require('@babel/core')

const root = path.resolve(__dirname, '..')
const detailSource = fs.readFileSync(
  path.join(root, 'pages/orders/detail/_id.vue'),
  'utf8'
)
const packageSource = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8')
)
const orderTicketPath = path.join(root, 'helpers/orderTicket.js')
const orderTicketSource = fs.existsSync(orderTicketPath)
  ? fs.readFileSync(orderTicketPath, 'utf8')
  : ''
const ordersSource = fs.readFileSync(
  path.join(root, 'pages/orders/index.vue'),
  'utf8'
)
const {
  buildOrderTicketPayload,
  buildOrderTicketEscPos,
  buildOrderTicketCloudXml,
  sendOrderTicket,
} = require('../helpers/orderTicket')
const { deliveryReferenceStatus } = require('../helpers/deliveryPresentation')

assert.match(detailSource, /v-if="canUseStaffOrderActions && canCollectOrder[^"]*"/)
assert.match(detailSource, /@click="openPaymentDialog"/)
assert.match(detailSource, /v-model="paymentDialog"/)
assert.match(detailSource, /v-for="method in paymentMethods"/)
assert.match(detailSource, /submitOrderPayment\(method\.value\)/)
assert.match(detailSource, /@click="openOrderDiscountDialog"/)
assert.match(detailSource, /v-model="orderDiscountDialog"/)
assert.match(detailSource, /applyOrderDiscount/)
assert.match(detailSource, /clearOrderDiscount/)
assert.match(detailSource, /v-model="receiptDialog"/)
assert.match(detailSource, /confirmOrderReceipt\(true\)/)
assert.match(detailSource, /confirmOrderReceipt\(false\)/)
assert.match(detailSource, /orders\/collectOrderPayment/)
assert.doesNotMatch(detailSource, /orders\/archiveOrder/)
assert.match(detailSource, /buildCashierReceiptPayload/)
assert.match(detailSource, /sendReceiptBundle/)
assert.doesNotMatch(detailSource, /sendCashierReceipt/)
assert.match(detailSource, /discountType: this\.archiveDiscountType/)
assert.match(detailSource, /discountValue: this\.archiveDiscountValue/)
assert.match(detailSource, /@click="printOrderTicket"/)
assert.match(detailSource, /canUseStaffOrderActions/)
assert.match(detailSource, /v-if="canUseStaffOrderActions && canApproveOrder[^"]*"/)
assert.match(detailSource, /@click="approveOrder"/)
assert.match(detailSource, /v-if="canUseStaffOrderActions && canFinishOrder[^"]*"/)
assert.match(detailSource, /@click="finishOrder"/)
assert.match(
  detailSource,
  /async updateOrderStatus\(status\)[\s\S]*?!this\.canUseStaffOrderActions/,
  'client order detail must not be able to call staff status updates'
)
assert.match(detailSource, /v-if="canCancelOrder[^"]*"/)
assert.match(detailSource, /@click="openCancelDialog"/)
assert.doesNotMatch(
  detailSource,
  /v-if="canUseStaffOrderActions && canCancelOrder[^"]*"/,
  'client order detail must keep cancellation available outside staff-only actions'
)
assert.match(detailSource, /isQrClientAccess\(this\.userAccess\)/)
assert.match(
  detailSource,
  /printOrderTicket\(\)[\s\S]*?!this\.canUseStaffOrderActions/,
  'client order detail must not be able to print staff order tickets'
)
assert.match(detailSource, /v-model="cancelOrderDialog"/)
assert.match(detailSource, /confirmCancelOrder/)
assert.match(detailSource, /orders\/updateOrder/)
assert.match(detailSource, /orders\/refundStripeOrder/)
assert.match(detailSource, /<span class="order-detail-header__label">Table<\/span>/)
assert.match(detailSource, /{{ orderTableLabel }}/)
assert.match(detailSource, /<span class="order-detail-header__label">Statut<\/span>/)
assert.match(detailSource, /{{ detailStatusMeta\.label }}/)
assert.match(detailSource, /<DeliveryStatus v-if="orderSummary\.delivery_status" :value="orderSummary\.delivery_status"/)
const orderReferenceSlot = ordersSource.split('item.ordernumber`')[1].split('</template>')[0]
const orderStatusSlot = ordersSource.split('item.status`')[1].split('</template>')[0]
assert.match(orderReferenceSlot, /class="order-reference__number"[\s\S]*?<DeliveryStatus v-if="isDeliveryOrder\(item\)" :value="item\.delivery_status" order-reference/)
assert.doesNotMatch(orderStatusSlot, /DeliveryStatus/)
assert.match(ordersSource, /class="orders-lane-order__number"[\s\S]*?<DeliveryStatus v-if="isDeliveryOrder\(order\)" :value="order\.delivery_status" order-reference/)
for (const [value, label] of [[undefined, 'Livraison'], ['assigned', 'Livraison'], ['in_transit', 'En route'], ['delivered', 'Livrée']]) {
  assert.strictEqual(deliveryReferenceStatus(value).label, label)
}
assert.match(detailSource, /:color="detailStatusMeta\.color"/)
assert.match(
  detailSource,
  /class="order-payment-chip-icon"[\s\S]*?{{ detailStatusMeta\.icon }}/,
  'order detail status chip must use the same dedicated icon spacing as ordersStatuses'
)
assert.match(
  detailSource,
  /detailStatusMeta\(\)[\s\S]*?icon:\s*'mdi-silverware-fork-knife'[\s\S]*?icon:\s*'mdi-check-decagram-outline'[\s\S]*?icon:\s*'mdi-close-octagon-outline'[\s\S]*?icon:\s*'mdi-timer-sand'/,
  'order detail status chip must reuse the ordersStatuses status icons'
)
assert.match(detailSource, /service_point_name/)
assert.match(
  detailSource,
  /paymentMeta\(item\)[\s\S]*?'mdi-check-circle-outline'[\s\S]*?'mdi-cash-register'[\s\S]*?'mdi-cash-clock'[\s\S]*?'mdi-timer-sand'[\s\S]*?'mdi-cash-refund'[\s\S]*?'mdi-alert-circle-outline'/,
  'order detail payment chip must reuse the ordersStatuses payment icons'
)
assert.match(
  detailSource,
  /{{ detailPaymentMeta\.label }}/,
  'order detail payment chip must render the mapped payment label'
)
assert.match(
  detailSource,
  /{{ detailPaymentMeta\.icon }}/,
  'order detail payment chip must render the mapped payment icon'
)
assert.match(
  detailSource,
  /\.order-chip--payment[\s\S]*?height:\s*28px\s*!important/,
  'order detail chips must use the same comfortable height as ordersStatuses chips'
)
assert.match(detailSource, /v-if="discountAmount > 0"/)
assert.match(detailSource, /subtotalBeforeDiscount/)
assert.match(detailSource, /discountLabel/)
assert.match(detailSource, /formatCurrency\(discountAmount\)/)
assert.match(detailSource, /order-detail-discount/)
assert.match(detailSource, /class="order-detail-action-bar"/)
assert.match(detailSource, /class="order-detail-action order-detail-action--primary/)
assert.match(
  detailSource,
  /class="mt-5 order-detail-actions-card"/,
  'order detail actions must keep their dedicated grey action rail'
)
assert.match(
  detailSource,
  /\.order-detail-actions-card[\s\S]*background:\s*#eef1f5\s*!important/,
  'order detail actions must keep a visible grey background behind the buttons'
)
assert.doesNotMatch(
  detailSource,
  /class="order-detail-action[^"]*"[\s\S]{0,220}?outlined/,
  'order detail action buttons must use filled colors instead of outlined buttons'
)
assert.doesNotMatch(
  detailSource,
  /color="error"[\s\S]{0,80}?outlined[\s\S]{0,120}?class="order-detail-action/,
  'cancel order detail action must be a filled danger button'
)
assert.doesNotMatch(
  detailSource,
  /color="primaryPurple"[\s\S]{0,80}?outlined[\s\S]{0,120}?class="order-detail-action/,
  'print order detail action must be a filled secondary button'
)
assert.match(
  detailSource,
  /\.order-detail-action-bar[\s\S]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(150px,\s*220px\)\)/,
  'desktop order detail actions must stay proportional instead of stretching across the whole row'
)
assert.match(
  detailSource,
  /\.order-detail-action-bar[\s\S]*justify-content:\s*end/,
  'desktop order detail actions must align as compact controls'
)
assert.match(detailSource, /\.order-detail-action[\s\S]*min-height:\s*60px/)
assert.match(
  detailSource,
  /\.order-detail-action[\s\S]*width:\s*100%/,
  'order detail actions must fill their bounded grid cell'
)
assert.match(detailSource, /\.order-detail-action-bar[\s\S]*@media[\s\S]*grid-template-columns:\s*repeat\(2/)
assert.match(
  detailSource,
  /@media \(max-width:\s*600px\)[\s\S]*\.order-detail-action-bar[\s\S]*justify-content:\s*stretch/,
  'mobile order detail actions must keep comfortable full-width tap targets'
)
assert.match(
  detailSource,
  /\.order-detail-action__icon[\s\S]*font-size:\s*22px/,
  'order detail action icons must stay proportional to compact buttons'
)
assert.doesNotMatch(
  detailSource,
  /\.order-detail-action--back\s*\{[\s\S]*?grid-column:\s*1 \/ -1/,
  'mobile order detail back action must not span the whole row'
)
assert.match(orderTicketSource, /buildOrderTicketPayload/)
assert.match(orderTicketSource, /sendOrderTicket/)
assert.match(orderTicketSource, /ticketType: 'commande'/)
assert.match(orderTicketSource, /step_name/)
assert.match(orderTicketSource, /saleMode/)
assert.match(orderTicketSource, /doubleHeightOn/)
assert.match(ordersSource, /sendOrderTicket/)
assert.match(packageSource.scripts.test, /test\/order-detail-checkout\.test\.js/)

const ticketPayload = buildOrderTicketPayload({
  order: { id: 42, service_point_name: 'Table 4' },
  details: [{ name: 'Salade', qty: 1 }],
})
assert.strictEqual(ticketPayload.table, 'Table 4')
const printCalls = []
assert.strictEqual(
  sendOrderTicket({
    payload: ticketPayload,
    smartPrint: false,
    dispatch: (action, params) => printCalls.push({ action, params }),
  }),
  true
)
assert.strictEqual(printCalls[0].params.ticketType, 'commande')

let smartPrintRequest
assert.strictEqual(
  sendOrderTicket({
    payload: ticketPayload,
    smartPrint: true,
    printerIp: '192.168.1.20',
    fetchImplementation: (url, options) => {
      smartPrintRequest = { url, options }
      return Promise.resolve({ ok: true })
    },
    dispatch: () => true,
  }),
  true
)
const smartPrintBody = JSON.parse(smartPrintRequest.options.body)
assert.strictEqual(smartPrintBody.ticketType, 'cuisine')
assert.ok(smartPrintBody.dataFormatESCPOS)
assert.ok(smartPrintBody.dataFormatXML)
assert.strictEqual(smartPrintBody.ticketData.schemaVersion, 1)
assert.strictEqual(smartPrintBody.ticketData.kind, 'order_ticket')
assert.strictEqual(smartPrintBody.ticketData.business.orderId, ticketPayload.orderId)
assert.ok(
  smartPrintBody.ticketData.render.sections.some(
    (section) => section.id === 'items'
  )
)

const enrichedPayload = buildOrderTicketPayload({
  order: {
    id: 43,
    ordernumber: '0043',
    created: '2026-08-14T10:20:00.000Z',
    is_takeaway: 1,
    payment: 'Carte',
    subtotal: 12,
  },
  details: [
    {
      name: 'Burger',
      qty: 1,
      total: 12,
      customizationList: [
        { step_name: 'Sauces', name: 'Ketchup' },
        { step_name: 'Sauces', name: 'Barbecue' },
      ],
    },
  ],
})
let enrichedSmartPrintRequest
sendOrderTicket({
  payload: enrichedPayload,
  smartPrint: true,
  printerIp: '192.168.1.20',
  fetchImplementation: (url, options) => {
    enrichedSmartPrintRequest = { url, options }
    return Promise.resolve({ ok: true })
  },
  dispatch: () => true,
})
const enrichedTicketData = JSON.parse(
  enrichedSmartPrintRequest.options.body
).ticketData
const renderedLines = enrichedTicketData.render.sections
  .flatMap((section) => section.lines || [])
  .map((line) => line.text || line.fallbackText || '')
  .join('\n')
assert.match(renderedLines, /Sauces : Ketchup/)
assert.match(renderedLines, /Sauces : Barbecue/)
assert.match(renderedLines, /12,00/)
assert.match(renderedLines, /TOTAL : 12,00/)
const cloudXml = buildOrderTicketCloudXml(enrichedPayload)
assert.match(cloudXml, /À emporter/)
assert.match(cloudXml, /Sauces : Ketchup/)
assert.match(cloudXml, /Sauces : Barbecue/)
assert.match(cloudXml, /QTE\s+PRODUIT\s{17}PRIX/)
assert.match(cloudXml, /------------------------------------/)
assert.match(
  cloudXml,
  /<text em="true" align="left" width="1" height="2">1x\s{3}Burger/
)
assert.match(
  cloudXml,
  /<text align="left">\s{2}- Sauces : Ketchup/
)
assert.match(
  cloudXml,
  /<text em="true" align="center" width="2" height="2">TOTAL : 12,00 €<\/text>/
)
assert.match(cloudXml, /width="2" height="2"/)
assert(
  cloudXml.indexOf('TOTAL :') < cloudXml.indexOf('À emporter'),
  'Le mode de vente doit être placé sous le total dans le ticket cloud'
)
const escPosText = buildOrderTicketEscPos(enrichedPayload).toString('latin1')
assert(
  escPosText.indexOf('TOTAL :') < escPosText.indexOf('À emporter'),
  'Le mode de vente doit être placé sous le total dans le ticket Smart Print'
)
assert.doesNotMatch(cloudXml, /Date\s*:/)
assert.doesNotMatch(escPosText, /Date\s*:/)
assert.match(cloudXml, /14\/08\/2026/)
assert.match(
  cloudXml,
  /<text em="true" align="center" width="1" height="1">14\/08\/2026/
)
assert.match(
  cloudXml,
  /<text em="true" align="center" width="2" height="2">À emporter<\/text>/
)
assert.match(
  cloudXml,
  /<text em="true" align="center" width="1" height="1">Paiement : Carte<\/text>/
)

console.log('order detail checkout tests passed')

const loadGiftModule = (file, source) => {
  const module = { exports: {} }
  const code = transformSync(source, { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code
  const loadDependency = (name) => {
    if (name === '@/helpers/orderEdit') return require('../helpers/orderEdit')
    if (name.startsWith('@/')) return {}
    return require(name.startsWith('.') ? path.resolve(path.dirname(file), name) : name)
  }
  compileFunction(code, ['module', 'exports', 'require', 'localStorage'])(
    module, module.exports, loadDependency, { getItem: () => 'staff-token' }
  )
  return module.exports
}
const detailPage = loadGiftModule(path.join(root, 'pages/orders/detail/_id.vue'), parseComponent(detailSource).script.content).default
test('modified order detail lets the badge style set both foreground and background', () => {
  const badge = detailPage.computed.detailStatusMeta.call({
    canUseStaffOrderActions: true,
    orderSummary: { status: 2, content_modified_at: '2026-12-17 13:15:00' },
  })
  assert.strictEqual(badge.label, 'Modifiée')
  assert.strictEqual(badge.color, undefined)
})

test('a checkout for a different order does not block editing', () => {
  const { requestOrderStart } = detailPage.methods
  const actions = []
  let checkoutOrderId = 99
  const detail = {
    loadedOrderId: '42',
    hasUnsafeCheckoutAttempt: true,
    hasLocalCart: true,
    startPendingOrder: () => actions.push('edit'),
    $store: { get: () => checkoutOrderId, dispatch: () => {} },
    $router: { push: (path) => actions.push(path) },
  }
  requestOrderStart.call(detail, 'edit')
  assert.deepStrictEqual(actions, ['edit'])
  checkoutOrderId = 42
  requestOrderStart.call(detail, 'edit')
  assert.deepStrictEqual(actions, ['edit', '/cart'])
})
const gift = { rewardId: 'dessert', name: 'Dessert offert', points: 40, productId: 7, conditions: '', status: 'requested', canAccept: true }
const acceptedGift = { ...gift, status: 'accepted', canAccept: false }
const giftPage = (accept) => {
  const calls = []
  const state = Vue.observable({
    authenticated: true,
    users: { user: { id: 2, access: 1, shopid: 7, session_subject: 'staff', token: 'staff-token' } },
    row: {
      id: 41, shopid: 7, subtotal: 21, payment_status: 'unpaid', loyaltyGiftRequest: gift,
      clientProfile: { customer: { shopId: 7 }, loyalty: { available: 60 } },
    },
  })
  const route = Vue.observable({ params: { id: '41' } })
  const page = new Vue({
    data: detailPage.data,
    computed: detailPage.computed,
    watch: detailPage.watch,
    beforeCreate() {
      this.$route = route
      this.$store = {
        state,
        get: key => key === 'orders/detailOrder' ? [state.row] : null,
        dispatch: (action, id) => {
          calls.push([action, id])
          if (action === 'orders/acceptLoyaltyGift') return accept()
          if (action === 'orders/getDetailOrder') {
            state.row = {
              ...state.row, id: Number(id), loyaltyGiftRequest: acceptedGift,
              clientProfile: { ...state.row.clientProfile, loyalty: { available: 20 } },
            }
            return Promise.resolve(true)
          }
          return Promise.resolve()
        },
      }
    },
    methods: detailPage.methods,
  })
  page.loadedOrderId = '41'
  return { page, state, route, calls }
}

test('gift approval uses its own endpoint, updates status and refreshes the order without collecting payment', async () => {
  const customerSection = detailSource.match(/<section aria-label="Client"[\s\S]*?<\/section>/)[0]
  assert.match(customerSection, /<OrderCustomerContact[\s\S]*?loyaltyGiftRequest\.name[\s\S]*?loyaltyGiftRequest\.points/)
  assert.match(customerSection, /Offre acceptée[\s\S]*?Accepter la demande/)
  let complete
  const f = giftPage(() => new Promise(resolve => { complete = resolve }))
  try {
    assert.equal(f.page.loyaltyGiftRequest.rewardId, 'dessert')
    const submission = f.page.acceptLoyaltyGiftRequest()
    await f.page.acceptLoyaltyGiftRequest()
    assert.deepEqual(f.calls, [['orders/acceptLoyaltyGift', '41']])
    complete({ ok: true, gift: acceptedGift })
    await submission
    assert.equal(f.page.loyaltyGiftRequest.status, 'accepted')
    assert.equal(f.page.clientProfile.loyalty.available, 20)
    assert.equal(f.page.orderSummary.subtotal, 21)
    assert.equal(f.page.orderSummary.payment_status, 'unpaid')
    await f.page.acceptLoyaltyGiftRequest()
    assert.equal(f.calls.filter(([action]) => action === 'orders/acceptLoyaltyGift').length, 1)
  } finally { f.page.$destroy() }
})

test('gift approval errors stay with the current request and preserve the order', async () => {
  const f = giftPage(() => Promise.resolve({ ok: false, code: 'LOYALTY_INSUFFICIENT_POINTS' }))
  try {
    await f.page.acceptLoyaltyGiftRequest()
    assert.match(f.page.loyaltyGiftError, /solde de points est insuffisant/)
    assert.equal(f.page.loyaltyGiftRequest.status, 'requested')
    assert.deepEqual(f.calls, [['orders/acceptLoyaltyGift', '41']])
  } finally { f.page.$destroy() }
})

test('gift approval ignores an old actor or order response and hides the request from clients', async () => {
  for (const change of [
    ({ state }) => { state.users.user = { access: 2, shopid: 7, session_subject: 'service_point' } },
    ({ state }) => { state.users.user = { ...state.users.user, shopid: 8 } },
    ({ route }) => { route.params.id = '42' },
  ]) {
    let complete
    const f = giftPage(() => new Promise(resolve => { complete = resolve }))
    try {
      const submission = f.page.acceptLoyaltyGiftRequest()
      change(f)
      complete({ ok: true, gift: acceptedGift })
      await submission
      assert.equal(f.page.loyaltyGiftError, '')
      assert.equal(f.calls.some(([action, id]) => action === 'orders/getDetailOrder' && id === '41'), false)
      if (f.route.params.id === '41') assert.equal(f.page.loyaltyGiftRequest, null)
    } finally { f.page.$destroy() }
  }
})

test('orders store posts an empty gift acceptance body and preserves domain error codes', async () => {
  const file = path.join(root, 'store/orders.js')
  const { actions } = loadGiftModule(file, fs.readFileSync(file, 'utf8'))
  const attempts = []
  const host = { $axios: { post: (...args) => {
    attempts.push(args)
    return Promise.reject(Object.assign(new Error('Unavailable'), {
      response: { data: { data: { code: 'LOYALTY_GIFT_UNAVAILABLE' } } },
    }))
  } } }
  assert.deepEqual(await actions.acceptLoyaltyGift.call(host, {}, '41'), { ok: false, code: 'LOYALTY_GIFT_UNAVAILABLE' })
  assert.deepEqual(attempts[0], ['/baseurl/api/v1/orders/41/loyalty-gift/accept', {}, {
    headers: { Authorization: 'Bearer staff-token' }, skipGlobalErrorNotification: true,
  }])
  host.$axios.post = () => Promise.resolve({ data: { data: acceptedGift } })
  assert.deepEqual(await actions.acceptLoyaltyGift.call(host, {}, '41'), { ok: true, gift: acceptedGift })
})
