const assert = require('assert')
const fs = require('fs')
const path = require('path')

const source = fs.readFileSync(
  path.join(__dirname, '../pages/history/ticket/_id.vue'),
  'utf8'
)
const pdfSource = fs.readFileSync(path.join(__dirname, '../helpers/cashierTicketPdf.js'), 'utf8')

assert.match(source, /async loadReceiptData\(\)/)
assert.match(source, /history\/getAllArchivedOrders/)
assert.match(source, /history\/getDetailArchivedOrder/)
assert.match(source, /this\.generateReceiptPdf\(\)/)
assert.match(source, /if \(!this\.dataArchivedOrder\) return/)
assert.match(source, /if \(!this\.detailArchivedOrder\.length\) return/)
assert.match(source, /safePdfText\(value/)
assert.match(source, /buildCashierTicketPdf\(this\.receiptPayload, this\.receiptBundleTickets\)/)
assert.match(pdfSource, /write\(payload\.shopInfo\.shop_name/)
assert.match(pdfSource, /write\(payload\.table/)
assert.match(pdfSource, /receiptHeaderLines/)
assert.match(pdfSource, /receiptOrderLines/)
assert.match(source, /buildCardTicketPayload/)
assert.match(pdfSource, /cardTicketLines/)
assert.match(source, /buildReceiptBundle/)
assert.match(source, /sendReceiptBundle/)
assert.match(pdfSource, /payload\.paymentMethod/)
assert.match(source, /cardTicketPayload\(\)/)
assert.match(source, /receiptBundleTickets\(\)/)
assert.match(source, /hasTerminalCardTicket\(\)/)
assert.match(source, /stripe_terminal_amount_cents/)
assert.match(source, /stripe_terminal_charge_id/)
assert.match(source, /stripe_terminal_card_receipt_details/)
assert.match(source, /receipt_review_qr_url/)
assert.match(pdfSource, /addReviewQrCode/)
assert.ok(!source.includes('autoTable('))
assert.ok(!source.includes('getCashRegisterSettlement'))
assert.ok(!source.includes('cashRegisterSettlement'))
assert.match(source, /history-ticket-cockpit/)
assert.match(source, /history-ticket-kpis/)
assert.match(source, /receiptSummaryCards\(\)/)
assert.match(source, /printReadinessText\(\)/)
assert.match(source, /printFeedbackText\(\)/)
assert.match(source, /triggerReceiptPrint\(\)/)
assert.match(source, /downloadReceiptPdf\(\)/)
assert.match(source, /receiptPdfFilename\(\)/)
assert.match(source, /mdi-download/)
assert.match(source, /Télécharger PDF/)
assert.match(source, /Envoyer la facture/)
assert.match(source, /download = this\.receiptPdfFilename/)
assert.match(source, /prefers-reduced-motion/)
assert.match(
  source,
  /\.history-ticket-header__main\s*{[^}]*align-items: flex-start;/s
)
assert.match(source, /\.history-ticket-kpi\s*{[^}]*align-items: flex-start;/s)
assert.match(source, /\.history-ticket-header__icon\s*{[^}]*margin-top: 24px;/s)
assert.ok(
  !/\.history-ticket-kpi__icon\s*{[^}]*margin-top:/s.test(source),
  'KPI icons should align to the top of their text without vertical offset'
)
assert.match(source, /class="history-ticket-kpi__content"/)
assert.ok(
  !/\.history-ticket-kpi\s+span\s*{/.test(source),
  'KPI text styles must not override the icon container span'
)
assert.match(source, /label: 'Remise'[\s\S]*icon: 'mdi-percent-outline'/)
assert.ok(
  !/label: 'Remise'[\s\S]*icon: 'mdi-tag-percent-outline'/.test(source),
  'History ticket discount KPI must use an icon available in this MDI set'
)
const mountedSource = source.slice(
  source.indexOf('mounted()'),
  source.indexOf('methods:')
)
assert.ok(!mountedSource.includes('generateCleanTicketPDF'))
