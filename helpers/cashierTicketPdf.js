const { jsPDF: JSPDF } = require('jspdf')
const { formatPrice } = require('./price-functions')
const { formatReceiptProductHeader, formatReceiptProductLine, receiptHeaderLines, receiptOrderLines, receiptDeliveryLines } = require('./cashierReceipt')
const { CARD_TICKET_TITLE, cardTicketLines } = require('./cardTicket')

const safePdfText = value => value == null ? '' : String(value)
const formatVatRate = value => String(value).replace('.', ',') + ' %'
const { weightLabel } = require('./weightedProduct')

const renderReceipt = (payload, tickets, size) => {
  const doc = new JSPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [58, size > 0 ? size + 10 : 500], // Format ticket thermique
  })

  const center = 29
  const left = 3
  const right = 55
  let y = 5
  const write = (value, { align = 'left', x = left, fontSize = 8, style = 'normal', gap = 3 } = {}) => {
    const text = safePdfText(value)
    if (!text) return
    doc.setFont('courier', style)
    doc.setFontSize(fontSize)
    doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - left - 2).forEach(line => {
      y += gap
      doc.text(line, x, y, { align })
    })
  }
  const drawLine = () => {
    drawDashLine(doc, (y += 3), 52, '-', 8, 58)
  }

  write(payload.shopInfo.shop_name, {
    align: 'center',
    x: center,
    fontSize: 10,
    style: 'bold',
  })
  write(payload.ticketTitle || 'Ticket de caisse', {
    align: 'center',
    x: center,
    fontSize: 8,
    style: 'bold',
  })

  receiptHeaderLines(payload).forEach((lineText) => {
    write(lineText, { align: 'center', x: center, fontSize: 7.5 })
  })
  write(payload.table, { style: 'bold' })
  write(`Commande n° ${payload.orderNumber}`)
  write(`Date : ${payload.currentDate}`)
  receiptOrderLines(payload).forEach((lineText) => write(lineText))

  write(formatReceiptProductHeader(payload.isTvaActive), { fontSize: 7.5 })
  drawLine()
  payload.details.forEach((item) => {
    write(`${formatReceiptProductLine(item, payload.isTvaActive)} €`, {
      fontSize: 7.5,
      gap: 3,
    })
    if (item.weight_grams) write(weightLabel(item), { fontSize: 7.5 })
  })
  receiptDeliveryLines(payload).forEach(lineText => write(lineText, { fontSize: 7.5 }))
  drawLine()

  if (payload.discountAmount > 0) {
    write(
      `SOUS-TOTAL : ${formatPrice(payload.subtotalBeforeDiscount)} €`,
      { align: 'right', x: right }
    )
    write(
      `REMISE : -${formatPrice(payload.discountAmount)} €`,
      { align: 'right', x: right }
    )
  }

  if (payload.isTvaActive) {
    payload.vatBreakdown.forEach((item) => {
      write(
        `HT (${formatVatRate(item.vatRate)}) : ${formatPrice(item.totalHt)} €`,
        { align: 'right', x: right }
      )
      write(
        `TVA (${formatVatRate(item.vatRate)}) : ${formatPrice(item.totalVat)} €`,
        { align: 'right', x: right }
      )
    })
  }

  write(
    `TOTAL${payload.isTvaActive ? ' TTC' : '*'} : ${formatPrice(payload.totalAmount)} €`,
    { align: 'right', x: right, fontSize: 10, style: 'bold', gap: 4 }
  )
  write(`Paiement : ${payload.paymentMethod}`, {
    align: 'right',
    x: right,
    gap: 4,
  })
  drawLine()

  const qrUrl = safePdfText(payload.shopInfo.receipt_review_qr_url).trim()
  if (qrUrl) {
    write(payload.shopInfo.receipt_review_qr_label || 'Votre avis nous intéresse', {
      align: 'center',
      x: center,
      fontSize: 7.5,
      gap: 4,
    })
    y = addReviewQrCode(doc, qrUrl, center, y + 1)
  }

  write('À très bientôt !', { align: 'center', x: center, gap: 4 })
  write(payload.shopInfo.shop_name, { align: 'center', x: center })
  write('Made with smarteat.fr', { align: 'center', x: center })

  if (!payload.isTvaActive) {
    write('* TVA non applicable, art. 293 B du CGI', {
      align: 'center',
      x: center,
      fontSize: 6,
      gap: 4,
    })
  }

  tickets
    .filter((ticket) => ticket.kind === 'card_ticket')
    .forEach((ticket) => {
      y += 6
      drawLine()
      write(CARD_TICKET_TITLE, {
        align: 'center', x: center, fontSize: 8, style: 'bold', gap: 4,
      })
      cardTicketLines(ticket.payload)
        .filter((line) => safePdfText(line[1]).trim())
        .forEach(([label, value]) => write(`${label} : ${value}`, { fontSize: 7.5 }))
      drawLine()
      write('Paiement accepté', {
        align: 'center',
        x: center,
        fontSize: 8,
        style: 'bold',
        gap: 4,
      })
    })

  return size ? doc : y
}

const addReviewQrCode = (doc, value, center, topY) => {
  if (typeof document === 'undefined') return topY

  const container = document.createElement('div')
  container.style.position = 'fixed'
  container.style.left = '-10000px'
  container.style.top = '0'
  document.body.appendChild(container)

  try {
    const QRCode = require('qrcode-js-package/qrcode.js')
    const qrCode = new QRCode(container, {
      text: value,
      width: 160,
      height: 160,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H,
    })
    const canvas = container.querySelector('canvas')
    const image = container.querySelector('img')
    const imageData = canvas
      ? canvas.toDataURL('image/png')
      : image && image.src
    if (!qrCode || !imageData) return topY

    const size = 22
    doc.addImage(imageData, 'PNG', center - size / 2, topY, size, size)
    return topY + size + 3
  } catch (error) {
    return topY
  } finally {
    container.remove()
  }
}

const drawDashLine = (
  doc,
  y,
  lineWidth = 50,
  char = '-',
  fontSize = 8,
  pageWidth = 58
) => {
  doc.setFont('courier', 'normal')
  doc.setFontSize(fontSize)

  const charWidth = doc.getTextWidth(char)
  const count = Math.floor(lineWidth / charWidth)
  const dashLine = char.repeat(count)

  const centerX = pageWidth / 2

  doc.text(dashLine, centerX, y, { align: 'center' })
}

const buildCashierTicketPdf = (payload, tickets = []) => {
  const height = renderReceipt(payload, tickets, 0)
  return renderReceipt(payload, tickets, height).output('blob')
}

const renderSettlement = (payload, size) => {
  const doc = new JSPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [58, size > 0 ? size + 10 : 1000],
  })
  const left = 3
  const right = 55
  const center = 29
  let y = 5
  const write = (value, options = {}) => {
    const text = String(value == null ? '' : value)
    if (!text) return
    const align = options.align || 'left'
    const x = options.x == null ? left : options.x
    doc.setFont('courier', options.style || 'normal')
    doc.setFontSize(options.fontSize || 7.5)
    y += options.gap || 3
    doc.text(text, x, y, { align })
  }
  const line = () => write('--------------------------------', { fontSize: 7 })

  write(payload.shopInfo.shop_name, { align: 'center', x: center, fontSize: 10, style: 'bold' })
  receiptHeaderLines(payload).forEach((text) => write(text, { align: 'center', x: center }))
  write(payload.table, { style: 'bold' })
  write(`Date : ${payload.currentDate}`)
  payload.orders.forEach((order) => {
    line()
    write(`Commande n° ${order.orderNumber}`, { style: 'bold' })
    write(formatReceiptProductHeader(payload.isTvaActive))
    order.details.forEach((item) => {
      write(`${formatReceiptProductLine(item, payload.isTvaActive)} EUR`)
    })
  })
  line()
  if (payload.discountAmount > 0) {
    write(`SOUS-TOTAL : ${payload.subtotalBeforeDiscount} EUR`, { align: 'right', x: right })
    write(`REMISE : -${payload.discountAmount} EUR`, { align: 'right', x: right })
  }
  if (payload.isTvaActive) {
    payload.vatBreakdown.forEach((item) => {
      write(`HT (${item.vatRate} %) : ${item.totalHt} EUR`, { align: 'right', x: right })
      write(`TVA (${item.vatRate} %) : ${item.totalVat} EUR`, { align: 'right', x: right })
    })
  }
  write(`TOTAL${payload.isTvaActive ? ' TTC' : ''} : ${payload.totalAmount} EUR`, {
    align: 'right', x: right, fontSize: 10, style: 'bold', gap: 4,
  })
  write(`Paiement : ${payload.paymentMethod}`, { align: 'right', x: right })
  payload.paymentParts.forEach(part => {
    write(`${part.paymentMethod} : ${part.amountCents / 100} EUR`, { align: 'right', x: right })
  })

  if (size === 0) return y
  return doc
}

const buildCashierSettlementPdf = (payload) => {
  const height = renderSettlement(payload, 0)
  return renderSettlement(payload, height).output('blob')
}

const buildCardTicketPdf = (payload) => {
  const lines = [[CARD_TICKET_TITLE, true],
    ...cardTicketLines(payload).map(([label, value]) => [`${label} : ${value}`, false]),
    ['Paiement accepté', true]]
  const measure = new JSPDF({ unit: 'mm', format: [58, 100] })
  measure.setFont('courier', 'normal')
  measure.setFontSize(8)
  const wrapped = lines.map(([line, bold]) => [measure.splitTextToSize(line, 50), bold])
  const height = Math.max(60, 12 + wrapped.reduce((sum, [line]) => sum + line.length * 4 + 2, 0))
  const doc = new JSPDF({ unit: 'mm', format: [58, height] })
  doc.setFontSize(8)
  let y = 7
  for (const [line, bold] of wrapped) {
    doc.setFont('courier', bold ? 'bold' : 'normal')
    doc.text(line, bold ? 29 : 4, y, { align: bold ? 'center' : 'left' })
    y += line.length * 4 + 2
  }
  return doc.output('blob')
}

module.exports = { buildCashierTicketPdf, buildCashierSettlementPdf, buildCardTicketPdf }
