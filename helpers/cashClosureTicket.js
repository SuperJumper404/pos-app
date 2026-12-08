const { formatPrice } = require('./price-functions')
const { requestSmartPrint } = require('./smartPrint')
const { normalizePaymentSummary } = require('./paymentMethods')
const { reconciliationRows } = require('./cashReconciliation')

const PAPER_WIDTH = 32
const formatMoney = value => value == null ? '-' : `${formatPrice(value)} EUR`
const formatCents = value => formatMoney(value == null ? null : value / 100)
const formatDate = value => value ? new Date(value).toLocaleString('fr-FR') : '-'
const clean = value => Array.from(String(value ?? '').normalize('NFC'), character => {
  const code = character.codePointAt(0)
  return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) ? character : ' '
}).join('').replace(/\s+/g, ' ').trim()

const text = (value, options = {}) => (
  clean(value).match(/.{1,32}(?:\s|$)|.{1,32}/g) || []
).map(line => ({ type: 'text', text: line.trim(), ...options }))

const amount = (label, value, options = {}) => {
  const name = clean(label)
  const total = clean(value)
  if (name.length + total.length + 1 <= PAPER_WIDTH) {
    return [{ type: 'text', text: name.padEnd(PAPER_WIDTH - total.length) + total, ...options }]
  }
  return [...text(name, options), ...text(total, { ...options, align: 'right' })]
}

const section = (id, title, lines) => ({
  id, lines: [{ type: 'separator' }, ...text(title, { bold: true }), ...lines],
})

const xmlEscape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const buildClosurePrintJob = ({ closure, reportType = 'Z', shop = {}, cashRows = [] } = {}) => {
  const isOpenReport = reportType === 'X'
  if (isOpenReport) {
    if (!closure?.closed_at) throw new TypeError('Le Ticket X est indisponible.')
  } else if (!Number.isSafeInteger(Number(closure?.closure_number)) || Number(closure.closure_number) <= 0) {
    throw new TypeError('Seul un Ticket Z clôturé peut être imprimé avec SmartPrint.')
  }
  const payments = normalizePaymentSummary(closure.payments_summary || [])
  const taxes = closure.vat_summary || []
  const reconciliation = reconciliationRows(closure.reconciliation)
  const terminal = closure.standalone_terminal_summary
  const sections = [
    { id: 'header', lines: [
      ...text(shop.name, { align: 'center', bold: true }),
      ...text(shop.address, { align: 'center' }),
      ...text(shop.phone && `Tél. ${shop.phone}`, { align: 'center' }),
      ...text(shop.siret && `SIRET ${shop.siret}`, { align: 'center' }),
      ...text(shop.naf && `NAF ${shop.naf}`, { align: 'center' }),
      ...text(shop.vatNumber && `TVA ${shop.vatNumber}`, { align: 'center' }),
      ...text(isOpenReport ? 'Ticket X' : `Ticket Z #${closure.closure_number}`, { align: 'center', bold: true }),
    ] },
    section('period', isOpenReport ? 'Période ouverte' : 'Clôture de caisse', [
      ...text(`Du ${formatDate(closure.opened_at)}`),
      ...text(`${isOpenReport ? 'Situation au' : 'Au'} ${formatDate(closure.closed_at)}`),
      ...(isOpenReport ? [] : text(`Opérateur : ${closure.closed_by_name || closure.closed_by_user_id || '-'}`)),
      ...amount('Commandes', closure.orders_count ?? 0),
      ...amount('Total encaissé', formatMoney(closure.total_revenue), { bold: true }),
    ]),
    ...(payments.length ? [section('payments', 'Paiements', payments.flatMap(row => [
      ...amount(row.payment || 'Non renseigné', formatMoney(row.total)),
      ...(row.orders_count == null ? [] : text(`${row.orders_count} commande${row.orders_count === 1 ? '' : 's'}`)),
    ]))] : []),
    ...(terminal?.count ? [section('standalone', 'TPE autonomes', [
      ...amount('Paiements', terminal.count),
      ...amount('Inclus dans le total', formatMoney(terminal.total)),
      ...text('Sans ventilation de TVA.'),
    ])] : []),
    ...(taxes.length ? [section('vat', 'Ventilation de TVA', taxes.flatMap(row => [
      ...text(row.vat_rate == null || row.vat_rate === '' ? 'Taux non renseigné'
        : `TVA ${String(row.vat_rate).replace(/%$/, '')}%`, { bold: true }),
      ...amount('HT', formatMoney(row.total_ht)),
      ...amount('TVA', formatMoney(row.total_vat)),
      ...amount('TTC', formatMoney(row.total_ttc)),
    ]))] : []),
    ...(reconciliation.length ? [section('reconciliation', 'Rapprochement de caisse', reconciliation.flatMap(row => [
      ...text(row.label, { bold: true }),
      ...amount('Calculé', formatCents(row.expected)),
      ...amount('Déclaré', formatCents(row.declared)),
      ...amount('Écart', formatCents(row.difference)),
    ]))] : []),
    ...(cashRows.length ? [section('courier', 'Espèces et livraisons', cashRows.flatMap(row =>
      amount(row.label, formatCents(row.cents))))] : []),
    { id: 'footer', lines: [{ type: 'feed', lines: 4 }, { type: 'cut' }] },
  ]
  const lines = sections.flatMap(group => group.lines)
  const rule = '-'.repeat(PAPER_WIDTH)
  const escpos = '\x1B@\x1Bt\x10' + lines.map(line => {
    if (line.type === 'cut') return '\x1DV\x00'
    if (line.type === 'feed') return '\n'.repeat(line.lines)
    if (line.type === 'separator') return `\x1Ba\x00${rule}\n`
    return `\x1Ba${String.fromCharCode({ center: 1, right: 2 }[line.align] || 0)}` +
      `\x1BE${line.bold ? '\x01' : '\x00'}${line.text}\n\x1BE\x00`
  }).join('')
  const xml = lines.map(line => {
    if (line.type === 'cut') return '<cut/>'
    if (line.type === 'feed') return `<feed line="${line.lines}"/>`
    return `<text align="${line.align || 'left'}" em="${Boolean(line.bold)}">${xmlEscape(line.text || rule)}</text><feed line="1"/>`
  }).join('')
  return {
    ticketType: 'caisse',
    dataFormatESCPOS: Buffer.from(escpos, 'latin1').toString('base64'),
    dataFormatXML: `<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">${xml}</epos-print>`,
    ticketData: {
      schemaVersion: 1,
      kind: 'cashier_receipt',
      business: isOpenReport
        ? { documentType: 'cash_report', shop }
        : { documentType: 'cash_closure', closureNumber: closure.closure_number, shop },
      render: { paperWidth: PAPER_WIDTH, sections },
    },
  }
}

const sendClosureToSmartPrint = async ({ printerIp, job, fetchImplementation = fetch }) => {
  const host = Array.isArray(printerIp) ? printerIp : String(printerIp || '').trim()
  if (!host) throw new Error('Renseignez l’adresse SmartPrint dans les réglages.')
  const response = await requestSmartPrint(fetchImplementation, host, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    targetAddressSpace: 'local',
    body: JSON.stringify(job),
  })
  if (!response?.ok) throw new Error('SmartPrint a rejeté le ticket.')
  const result = await response.json?.().catch(() => null)
  if (result?.success === false) throw new Error('SmartPrint signale un échec.')
  return { partial: result?.partial === true }
}

module.exports = { buildClosurePrintJob, sendClosureToSmartPrint }
