const assert = require('assert')
const fs = require('fs')
const path = require('path')

const source = fs.readFileSync(
  path.join(__dirname, '../pages/reports.vue'),
  'utf8'
)

assert.ok(!source.includes('v-tabs'))
assert.ok(!source.includes('<v-tab'))
assert.ok(!source.includes('<v-tabs-items'))
assert.ok(!source.includes('Commandes</v-tab>'))
assert.ok(source.includes('Clôture Z'))
assert.ok(source.includes('Historique Z'))
assert.ok(source.indexOf('Clôture Z') < source.indexOf('Historique Z'))
assert.ok(source.includes('class="reports-page full-width pa-5"'))
assert.ok(source.includes('reports-hero'))
assert.ok(source.includes('reports-summary'))
assert.ok(source.includes('reports-kpi'))
assert.ok(source.includes('reports-panel'))
assert.ok(source.includes('reports-z-current'))
assert.ok(source.includes('v-skeleton-loader'))
assert.ok(source.includes('Aucun Ticket Z clôturé'))
assert.ok(source.includes('Aucun paiement sur cette période'))
assert.ok(source.includes('Aucune TVA sur cette période'))
assert.ok(source.includes('currentClosure'))
assert.ok(source.includes('closureHistory'))
assert.ok(source.includes('summaryCards'))
assert.ok(source.includes('paymentRows'))
assert.ok(source.includes('vatRows'))
assert.ok(source.includes('closeClosureDialog'))
assert.ok(source.includes('cashClosures/getCurrent'))
assert.ok(source.includes('cashClosures/getHistory'))
assert.ok(source.includes('cashClosures/closeCurrent'))
assert.ok(source.includes('cashClosures/getDetail'))
assert.ok(source.includes('cashClosures/detail'))
assert.ok(source.includes('selectedClosureDetail'))
assert.ok(source.includes('Clôturer la caisse'))
assert.ok(source.includes('Ticket Z'))
assert.ok(source.includes('payments_summary'))
assert.ok(source.includes('vat_summary'))
assert.ok(source.includes(':disabled="closingClosure || !canCloseClosure"'))
assert.ok(source.includes('Date de cloture'))
assert.ok(source.includes('Operateur'))
assert.ok(source.includes('closed_by_name'))
assert.ok(source.includes('selectedClosureDetail.payments_summary'))
assert.ok(source.includes('selectedClosureDetail.vat_summary'))
assert.ok(source.includes('mdi-printer'))
assert.ok(source.includes('@click="printClosureDetail"'))
assert.ok(source.includes('window.print()'))
assert.ok(!source.includes("orders/getAllOrder"))
assert.match(source, /@click="printClosureWithSmartPrint"/)
assert.match(source, /Imprimer SmartPrint/)

const { buildClosurePrintJob, sendClosureToSmartPrint } = require('../helpers/cashClosureTicket')

const closure = {
  closure_number: 14,
  opened_at: '2026-12-03T08:00:00Z',
  closed_at: '2026-12-03T21:00:00Z',
  closed_by_name: 'Zoé\u001b@',
  total_revenue: '1234.56',
  orders_count: 7,
  payments_summary: [{ payment: 'Especes', orders_count: 3, total: '12.50' }],
  vat_summary: [{ vat_rate: 10, total_ht: '100.00', total_vat: '10.00', total_ttc: '110.00' }],
  reconciliation: { expected_cash_cents: 1250, declared_cash_cents: 1000, cash_difference_cents: -250 },
  standalone_terminal_summary: { count: 2, total: '14.00' },
}
const shop = { name: 'Café & Resto', siret: '12345678901234' }
const cashRows = [{ label: 'Remises physiques reçues en caisse', cents: 800 }]
const job = buildClosurePrintJob({ closure, shop, cashRows })
assert.equal(job.ticketType, 'caisse')
assert.equal(job.ticketData.kind, 'cashier_receipt')
assert.equal(job.ticketData.business.documentType, 'cash_closure')
const textLines = job.ticketData.render.sections.flatMap(section => section.lines)
  .filter(line => line.type === 'text').map(line => line.text)
for (const value of ['Ticket Z #14', '1 234,56 EUR', 'Rapprochement de caisse', '-2,50 EUR',
  'Paiements', 'TVA 10%', 'TPE autonomes', 'Remises physiques',
  '8,00 EUR']) assert.ok(textLines.some(line => line.includes(value)), value)
assert.ok(textLines.every(line => line.length <= 32 && !line.includes('\u001b')))
assert.match(job.dataFormatXML, /Café &amp; Resto/)
const escpos = Buffer.from(job.dataFormatESCPOS, 'base64')
assert.deepEqual([...escpos.subarray(0, 5)], [27, 64, 27, 116, 16])
assert.deepEqual([...escpos.subarray(-3)], [29, 86, 0])
assert.throws(() => buildClosurePrintJob({ closure: { ...closure, closure_number: null } }), /clôturé/)

const snapshot = {
  opened_at: closure.opened_at,
  closed_at: closure.closed_at,
  total_revenue: closure.total_revenue,
  orders_count: closure.orders_count,
  payments_summary: closure.payments_summary,
  vat_summary: closure.vat_summary,
}
const xJob = buildClosurePrintJob({ closure: snapshot, reportType: 'X', shop })
assert.equal(xJob.ticketType, 'caisse')
assert.equal(xJob.ticketData.business.documentType, 'cash_report')
assert.equal(xJob.ticketData.business.closureNumber, undefined)
assert.match(xJob.dataFormatXML, /Ticket X/)
assert.match(xJob.dataFormatXML, /Période ouverte/)
const xEscpos = Buffer.from(xJob.dataFormatESCPOS, 'base64')
assert.match(xEscpos.toString('latin1'), /Total encaissé +1 234,56 EUR/)
assert.deepEqual([...xEscpos.subarray(-3)], [29, 86, 0])

async function checkSmartPrint() {
  let submissions = 0
  const options = { printerIp: ' 192.0.2.10 ', job }
  const result = await sendClosureToSmartPrint({ ...options, fetchImplementation: async (url, request) => {
    submissions++
    assert.equal(url, 'http://192.0.2.10:8989/print')
    assert.equal(request.method, 'POST')
    assert.deepEqual(JSON.parse(request.body), job)
    return { ok: true, json: async () => ({ success: true }) }
  } })
  assert.equal(submissions, 1)
  assert.equal(result.partial, false)
  const partial = await sendClosureToSmartPrint({
    ...options, fetchImplementation: async () => ({ ok: true, json: async () => ({ success: true, partial: true }) }),
  })
  assert.equal(partial.partial, true)
  await assert.rejects(sendClosureToSmartPrint({ ...options, fetchImplementation: async () => ({ ok: false }) }))
  await assert.rejects(sendClosureToSmartPrint({ ...options, fetchImplementation: async () => {
    throw new Error('device unavailable')
  } }), /device unavailable/)
  const targets = []
  const multiAgent = await sendClosureToSmartPrint({
    printerIp: [{ ip: '192.168.1.20' }, { ip: '192.168.1.21' }],
    job: xJob,
    fetchImplementation: (url, request) => {
      targets.push(url)
      assert.equal(request.body, JSON.stringify(xJob))
      return Promise.resolve({ ok: url.includes('.21:') })
    },
  })
  assert.equal(multiAgent.partial, true)
  assert.deepEqual(targets, ['http://192.168.1.20:8989/print', 'http://192.168.1.21:8989/print'])
  console.log('reports ticket z tests passed')
}
checkSmartPrint().catch(error => { console.error(error); process.exitCode = 1 })
