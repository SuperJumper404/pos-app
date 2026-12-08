const assert = require('node:assert/strict')
const { setImmediate } = require('node:timers/promises')
const { test } = require('node:test')
const { buildOrderTicketPayload, sendOrderTicket } = require('../helpers/orderTicket')

const payload = buildOrderTicketPayload({
  order: { id: 42, ordernumber: '1234', subtotal: 12 },
  details: [{ name: 'Burger', qty: 1, total: 12 }],
  shopInfo: { shop_name: 'Test' },
})

test('both tills use the saved kitchen SmartPrint IP without a local agent', async () => {
  const sends = []
  const notifications = []
  const fetchImplementation = (url, options) => {
    sends.push({ url, options })
    return Promise.resolve({ ok: true })
  }
  for (const localSettings of [
    { smartPrint: true, printerIp: '127.0.0.1' },
    { smartPrint: false, printerIp: '' },
  ]) {
    assert.equal(sendOrderTicket({
      ...localSettings,
      payload,
      kitchenPrinterMode: 'smartprint',
      kitchenPrinterIp: '192.168.1.20',
      fetchImplementation,
      dispatch: (action) => notifications.push(action),
    }), true)
  }

  await setImmediate()
  assert.equal(sends.length, 2)
  for (const { url, options } of sends) {
    assert.equal(url, 'http://192.168.1.20:8989/print')
    assert.equal(options.targetAddressSpace, 'local')
    assert.equal(options.method, 'POST')
    const body = JSON.parse(options.body)
    assert.equal(body.ticketType, 'cuisine')
    assert.equal(body.ticketData.business.orderId, 42)
    assert.ok(body.dataFormatESCPOS)
    assert.match(body.dataFormatXML, /<PrintRequestInfo>/)
  }
  assert.deepEqual(notifications, ['notifications/success', 'notifications/success'])
})

test('a rejected or unreachable kitchen agent reports the failure and sends no second job', async () => {
  for (const fetchImplementation of [
    () => Promise.resolve({ ok: false }),
    () => Promise.reject(new Error('unreachable')),
  ]) {
    const actions = []
    assert.equal(sendOrderTicket({
      payload,
      kitchenPrinterMode: 'smartprint',
      kitchenPrinterIp: '192.168.1.20',
      fetchImplementation,
      dispatch: (action) => actions.push(action),
    }), true)
    await setImmediate()
    assert.deepEqual(actions, ['notifications/error'])
  }
})

test('uses one POST per kitchen agent and reports a partial outage', async () => {
  const calls = []
  const actions = []
  sendOrderTicket({
    payload,
    kitchenPrinterMode: 'smartprint',
    kitchenPrinterIp: [{ ip: '192.168.1.20' }, { ip: '192.168.1.21' }],
    fetchImplementation: (url, request) => {
      calls.push([url, request.method, JSON.parse(request.body).ticketType])
      return url.includes('.20:') ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: true })
    },
    dispatch: action => actions.push(action),
  })
  await setImmediate()
  assert.deepEqual(calls, [
    ['http://192.168.1.20:8989/print', 'POST', 'cuisine'],
    ['http://192.168.1.21:8989/print', 'POST', 'cuisine'],
  ])
  assert.deepEqual(actions, ['notifications/warning'])
})

test('explicit cloud mode queues only the kitchen ticket and default mode keeps the original routing', async () => {
  const actions = []
  const dispatch = (action, job) => actions.push({ action, job })
  sendOrderTicket({
    payload,
    smartPrint: true,
    printerIp: '127.0.0.1',
    kitchenPrinterMode: 'cloud',
    fetchImplementation: () => assert.fail('Cloud must not contact a local agent'),
    dispatch,
  })
  await setImmediate()
  assert.equal(actions[0].action, 'printing/postPrintingJobChecked')
  assert.equal(actions[0].job.ticketType, 'commande')
  assert.equal(actions[0].job.orderId, 42)
  assert.equal(actions[1].action, 'notifications/success')

  sendOrderTicket({ payload, smartPrint: false, dispatch })
  assert.equal(actions[2].action, 'printing/postPrintingJob')
})
