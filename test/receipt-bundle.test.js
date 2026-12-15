const assert = require('assert')
const { buildCashierReceiptPayload, buildCashierCloudXml, buildCashierTicketData } = require('../helpers/cashierReceipt')
const { cashPrintDestinationForUser } = require('../helpers/smartPrint')
const { buildCardTicketPayload } = require('../helpers/cardTicket')
const {
  buildReceiptBundle,
  sendReceiptBundle,
} = require('../helpers/receiptBundle')

const receiptPayload = buildCashierReceiptPayload({
  order: {
    id: 42,
    ordernumber: 'A42',
    username: 'Comptoir',
    created: '2026-10-07 12:00:00',
    payment: 'Carte bancaire - TPE Stripe',
    subtotal: 12.5,
  },
  details: [{ name: 'Menu', qty: 1, total: 12.5 }],
  shopInfo: {
    shop_name: 'Le Test',
    shop_siret: '123456789',
    activate_tva: false,
  },
})

const splitPaymentParts = [
  { paymentMethod: 'Carte bancaire', amountCents: 2000, status: 'succeeded' },
  { paymentMethod: 'Espèces', amountCents: 500, status: 'succeeded' },
  { paymentMethod: 'Chèque', amountCents: 500, status: 'failed' },
]
for (const payload of [
  buildCashierReceiptPayload({ order: { id: 7, subtotal: 25 }, paymentParts: splitPaymentParts }),
  buildCashierReceiptPayload({
    order: { id: 7, subtotal: 25, payment_parts: JSON.stringify(splitPaymentParts.slice(0, 2)) },
  }),
]) {
  for (const ticket of [buildCashierCloudXml(payload), JSON.stringify(buildCashierTicketData(payload))]) {
    assert.match(ticket, /Carte bancaire : 20,00/)
    assert.match(ticket, /Espèces : 5,00/)
    assert.doesNotMatch(ticket, /Chèque/)
  }
}

const cardTicketPayload = buildCardTicketPayload({
  payment: {
    id: 91,
    orderId: 42,
    orderNumber: 'A42',
    amountCents: 1250,
    cardTicket: {
      brand: 'visa',
      last4: '4242',
      funding: 'debit',
      authorizationCode: '123456',
      network: 'visa',
      readMethod: 'contactless_emv',
      terminalPaymentId: 91,
    },
  },
  order: { id: 42, ordernumber: 'A42', created: '2026-10-07 12:00:00' },
  shopInfo: { shop_name: 'Le Test' },
})

assert.deepStrictEqual(
  buildReceiptBundle({ receiptPayload, cardTicketPayload }).map((ticket) => ticket.kind),
  ['cashier_receipt', 'card_ticket'],
  'combined receipt must always expose the cashier receipt before the card ticket'
)

const smartPrintCalls = []
sendReceiptBundle({
  receiptPayload,
  cardTicketPayload,
  smartPrint: true,
  printerIp: '192.168.1.20',
  fetchImplementation: (url, options) => {
    smartPrintCalls.push({ url, body: JSON.parse(options.body) })
    return { ok: true }
  },
  dispatch: () => true,
})

assert.deepStrictEqual(
  smartPrintCalls.map((call) => call.body.ticketType),
  ['caisse'],
  'SmartPrint must receive one cashier receipt that contains the card ticket'
)
assert.deepStrictEqual(
  smartPrintCalls.map((call) => call.body.ticketData.kind),
  ['cashier_receipt']
)
const smartTicketText = JSON.stringify(smartPrintCalls[0].body)
assert.deepStrictEqual(
  smartPrintCalls[0].body.ticketData.render.sections.find(section => section.id === 'card_ticket_1')
    .lines.filter(line => line.type === 'text').map(line => line.text),
  ['Ticket de paiement', 'Terminal : TPE', 'Référence : 91', 'Date : 07/10/2026 a 12:00', 'Carte : VISA',
    'Type : Débit', 'PAN : ************4242', 'Montant : 12,50 EUR', 'Paiement accepté']
)
assert.match(smartTicketText, /PAN : \*\*\*\*\*\*\*\*\*\*\*\*4242/)
assert.doesNotMatch(smartTicketText, /Paiement terminal|Charge/)
for (const printed of [smartPrintCalls[0].body.dataFormatXML,
  Buffer.from(smartPrintCalls[0].body.dataFormatESCPOS, 'base64').toString('latin1')]) {
  assert.doesNotMatch(printed, /Ticket carte|Lecture :|Reseau :|Autorisation :/)
  assert.match(printed, /Ticket de paiement/)
  assert.ok(printed.indexOf('Ticket de paiement') < printed.indexOf('Terminal :'))
  assert.match(printed, /Paiement accepté/)
}

const multiAgentCalls = []
sendReceiptBundle({
  receiptPayload,
  cardTicketPayload,
  smartPrint: true,
  printerIp: [{ ip: '192.168.1.20' }, { ip: '192.168.1.21' }, { ip: '192.168.1.20' }],
  fetchImplementation: (url, request) => {
    multiAgentCalls.push({ url, method: request.method, body: JSON.parse(request.body) })
    return { ok: true }
  },
})
assert.deepEqual(multiAgentCalls.map(call => [call.url, call.method]), [
  ['http://192.168.1.20:8989/print', 'POST'],
  ['http://192.168.1.21:8989/print', 'POST'],
])
assert.ok(multiAgentCalls.every(call => call.body.ticketType === 'caisse'))

const shopPrinters = {
  shop_printer_ip: '192.168.1.20',
  cash_printer_destinations: [
    { name: 'Comptoir', ip: '192.168.1.20', userIds: [11] },
    { name: 'Caisse 2', ip: '192.168.1.21', userIds: [12] },
  ],
}
for (const [user, ip] of [
  [{ id: '12', session_subject: 'staff' }, '192.168.1.21'],
  [{ id: 11, session_subject: 'staff' }, '192.168.1.20'],
  [{ id: 99, session_subject: 'staff' }, '192.168.1.20'],
  [{ id: 12, session_subject: 'service_point' }, '192.168.1.20'],
]) {
  const calls = []
  sendReceiptBundle({
    receiptPayload,
    cardTicketPayload,
    smartPrint: true,
    printerIp: cashPrintDestinationForUser(shopPrinters, user),
    fetchImplementation: (url, options) => {
      calls.push([url, options.method])
      return { ok: true }
    },
  })
  assert.deepEqual(calls, [[`http://${ip}:8989/print`, 'POST']])
}
assert.equal(cashPrintDestinationForUser({ shop_printer_ip: '127.0.0.1' }), '127.0.0.1')

const cloudCalls = []
sendReceiptBundle({
  receiptPayload,
  cardTicketPayloads: [cardTicketPayload],
  smartPrint: false,
  dispatch: (action, params) => {
    cloudCalls.push({ action, params })
    return true
  },
})

assert.deepStrictEqual(
  cloudCalls.map((call) => call.params.ticketType),
  ['caisse'],
  'cloud printing must receive one cashier receipt that contains the card ticket'
)
assert.ok(cloudCalls.every((call) => call.action === 'printing/postPrintingJob'))
assert.doesNotMatch(cloudCalls[0].params.requete, /Ticket carte|Lecture :|Reseau :|Autorisation :/)
assert.match(cloudCalls[0].params.requete, /Ticket de paiement/)
assert.match(cloudCalls[0].params.requete, /<text align="left" em="false">Terminal : TPE<\/text>/)
assert.match(cloudCalls[0].params.requete, /Paiement accepté/)
assert.match(cloudCalls[0].params.requete, /PAN : \*\*\*\*\*\*\*\*\*\*\*\*4242/)
