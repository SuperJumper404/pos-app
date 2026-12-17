const moment = require('moment')
const { requestSmartPrint, notifySmartPrint } = require('./smartPrint')
const { normalizeVatBreakdown, normalizeDeliveryCharge, deliveryChargeFor } = require('./vat')
const { formatPrice, parsePrice, roundPrice } = require('./price-functions')
const { groupCustomizationSelections } = require('./customizations')
const { CARD_TICKET_TITLE, cardTicketLines } = require('./cardTicket')
const { isTerminalMethod, terminalReaderLabel } = require('./stripeTerminal')

const receiptPaymentMethod = (order = {}, fallback) => {
  const method = order.used_payment_method || order.payment || fallback || 'Caisse'
  return isTerminalMethod(order.payment_provider) || /tpe\s+(stripe|mollie)/i.test(String(method))
    ? terminalReaderLabel(order) : method
}

const isEnabled = (value) => [true, 1, '1', 'true'].includes(value)

const splitByWords = (value, maxLength = 30) => {
  const words = String(value || '').split(' ')
  const lines = []
  let current = ''

  words.forEach((word) => {
    if (!word) return
    if ((current + word).length > maxLength && current) {
      lines.push(current.trim())
      current = `${word} `
      return
    }
    current += `${word} `
  })

  if (current.trim()) lines.push(current.trim())
  return lines
}

const formatTicketNumber = (value) => formatPrice(value)

const normalizeReceiptParts = (value) => {
  let parts = value
  if (typeof parts === 'string') {
    try { parts = JSON.parse(parts) } catch (_) { return [] }
  }
  if (!Array.isArray(parts)) return []
  return parts.filter(part => part?.paymentMethod && Number.isSafeInteger(part.amountCents) &&
    part.amountCents > 0 && (part.status == null || part.status === 'succeeded'))
    .map(({ paymentMethod, amountCents }) => ({ paymentMethod, amountCents }))
}

const receiptPaymentLines = (payload) => {
  if (payload.ticketKind === 'commande') return ['A PAYER AU COMPTOIR']
  return [
    `Paiement : ${payload.paymentMethod}`,
    ...(payload.paymentParts || []).map(({ paymentMethod, amountCents }) =>
      `${paymentMethod} : ${formatTicketNumber(amountCents / 100)} EUR`),
  ]
}

const formatVatRate = (value) => `${String(value).replace('.', ',')} %`

const getItemVatRate = (item = {}) =>
  item.vat_rate !== undefined ? item.vat_rate : item.vatRate

const formatCompactVatRate = (item = {}) => {
  const value = Number(getItemVatRate(item))
  return Number.isFinite(value)
    ? `${String(value).replace('.', ',')}%`
    : ''
}

const formatReceiptProductHeader = (isTvaActive = false) =>
  isTvaActive
    ? `${'QTE'.padEnd(4)}${'PRODUIT'.padEnd(15)}${'TVA'.padEnd(5)}${'PRIX'.padStart(7)}`
    : 'QTE   PRODUIT                PRIX'

const formatReceiptProductLine = (item = {}, isTvaActive = false) => {
  const qty = `${item.qty}x`.padEnd(4)
  const name = String(item.name || '')
    .padEnd(isTvaActive ? 15 : 20)
    .slice(0, isTvaActive ? 15 : 20)
  const price = formatTicketNumber(item.total).padStart(7)
  if (!isTvaActive) return `${qty}${name}${price}`

  return `${qty}${name}${formatCompactVatRate(item).padStart(5)}${price}`
}

const getCustomizationSelections = (item = {}) =>
  [
    item.customization_selections,
    item.customizationSelections,
    item.customization_snapshots,
    item.customizationSnapshots,
    item.historical_customizations,
    item.historicalCustomizations,
  ].find((selections) => Array.isArray(selections) && selections.length) ||
  item.customizationList

const { weightLabel } = require('./weightedProduct')
const receiptCustomizationLines = (item = {}) =>
  item.weight_grams ? [`  ${weightLabel(item, 'EUR')}`] : groupCustomizationSelections(getCustomizationSelections(item))
    .flatMap((group) =>
      (group.choices || []).map((choice) => {
        const choiceName = String(choice.name || '').trim()
        if (!choiceName) return ''
        const label = [group.context?.replaceAll(' › ', ' / '), group.stepName]
          .filter(Boolean).join(' / ')
        return label ? `  - ${label} : ${choiceName}` : `  - ${choiceName}`
      })
    )
    .filter(Boolean)

const optionalText = (value) => String(value == null ? '' : value).trim()

const getSaleMode = (order = {}) => {
  if (order.fulfillment_type === 'delivery' || order.delivery_id != null) return 'Livraison'
  if (order.sale_mode || order.saleMode) return order.sale_mode || order.saleMode
  if (order.order_source === 'web' || order.source === 'click_collect') {
    return 'Click & Collect'
  }
  return isEnabled(order.is_takeaway) ? 'À emporter' : 'Sur place'
}

const getSellerName = (order = {}) =>
  optionalText(
    order.taken_by_name ||
      order.prepared_by_name ||
      order.seller_name ||
      order.username
  )

const getCashRegisterNumber = (order = {}, shopInfo = {}) =>
  optionalText(
    order.cash_register_number ||
      order.cashRegisterNumber ||
      order.service_point_cash_register_number ||
      shopInfo.cash_register_number
  )

const xmlEscape = (value) =>
  String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const sumDetails = (details) =>
  roundPrice(
    (Array.isArray(details) ? details : []).reduce(
      (sum, item) => sum + parsePrice(item && item.total),
      0
    )
  )

const buildCashierReceiptPayload = ({
  order = {},
  details = [],
  shopInfo = {},
  fallbackPaymentMethod = '',
  fallbackCustomer = 'Client comptoir',
  fallbackTable = 'Comptoir',
  fallbackRemark = '',
  ticketKind = 'caisse',
  deliveryCharge,
  paymentParts,
} = {}) => {
  const normalizedDetails = Array.isArray(details) ? details : []
  const charge = deliveryCharge === undefined ? deliveryChargeFor(order) : normalizeDeliveryCharge(deliveryCharge)
  const orderId = order.id || order.orderId
  const totalAmount = roundPrice(
    order.financials?.grand_total ?? (order.subtotal == null ? sumDetails(normalizedDetails) + (charge ? charge.feeCents / 100 : 0) : order.subtotal)
  )
  const subtotalBeforeDiscount = roundPrice(
    order.subtotal_before_discount == null
      ? totalAmount
      : parsePrice(order.subtotal_before_discount) + (charge ? charge.feeCents / 100 : 0)
  )
  const discountAmount = roundPrice(
    order.discount_amount == null
      ? Math.max(0, subtotalBeforeDiscount - totalAmount)
      : order.discount_amount
  )
  const confirmedParts = normalizeReceiptParts(paymentParts ?? order.payment_parts)
  const paymentMethod = confirmedParts.length ? 'Paiement fractionné' : receiptPaymentMethod(order, fallbackPaymentMethod)
  const normalizedTicketKind = ticketKind === 'commande' ? 'commande' : 'caisse'

  return {
    ticketKind: normalizedTicketKind,
    ticketType: normalizedTicketKind,
    ticketTitle:
      normalizedTicketKind === 'commande'
        ? 'TICKET DE COMMANDE'
        : 'Ticket de caisse',
    orderId,
    orderNumber: order.ordernumber || order.orderNumber || orderId || '',
    table:
      order.service_point_name || order.username || order.table || fallbackTable,
    customer: order.customer || order.customer_name || fallbackCustomer,
    created: order.created || new Date(),
    currentDate: moment(order.created || new Date())
      .local()
      .format('DD/MM/YYYY [à] HH:mm'),
    paymentMethod,
    ...(confirmedParts.length && { paymentParts: confirmedParts }),
    remark: order.remark || fallbackRemark || '',
    details: normalizedDetails,
    deliveryCharge: charge,
    paymentStatus: order.payment_status || '',
    shopInfo,
    totalAmount,
    subtotalBeforeDiscount,
    discountType: order.discount_type || 'none',
    discountValue: roundPrice(order.discount_value || 0),
    discountAmount,
    isTvaActive: Boolean(charge) || isEnabled(shopInfo.activate_tva),
    vatBreakdown: normalizeVatBreakdown(normalizedDetails, charge),
    itemCount: normalizedDetails.reduce(
      (sum, item) => sum + Math.max(0, Number(item.qty) || 0),
      0
    ),
    saleMode: getSaleMode(order),
    sellerName: getSellerName(order),
    cashRegisterNumber: getCashRegisterNumber(order, shopInfo),
  }
}

const getReceiptDetails = (order = {}) =>
  Array.isArray(order.receiptDetails)
    ? order.receiptDetails
    : Array.isArray(order.details)
      ? order.details
      : []

const getOrderNumber = (order = {}) =>
  order.ordernumber || order.orderNumber || order.id || order.orderId || ''

const getOrderTable = (order = {}, fallbackTable = 'Comptoir') =>
  order.service_point_name || order.username || order.table || fallbackTable

const buildGroupedCashierReceiptPayload = ({
  orders = [],
  shopInfo = {},
  fallbackPaymentMethod = '',
  fallbackCustomer = 'Clients',
  fallbackTable = 'Comptoir',
  fallbackRemark = '',
  ticketKind = 'caisse',
} = {}) => {
  const normalizedOrders = (Array.isArray(orders) ? orders : []).filter(Boolean)
  const orderGroups = normalizedOrders.map((order) => {
    const details = getReceiptDetails(order).slice()
    const deliveryCharge = deliveryChargeFor(order)
    const totalAmount = roundPrice(
      order.subtotal == null ? sumDetails(details) : order.subtotal
    )
    const subtotalBeforeDiscount = roundPrice(
      order.subtotal_before_discount == null
        ? totalAmount
        : parsePrice(order.subtotal_before_discount) + (deliveryCharge ? deliveryCharge.feeCents / 100 : 0)
    )
    const discountAmount = roundPrice(
      order.discount_amount == null
        ? Math.max(0, subtotalBeforeDiscount - totalAmount)
        : order.discount_amount
    )

    return {
      orderId: order.id || order.orderId,
      orderNumber: getOrderNumber(order),
      table: getOrderTable(order, fallbackTable),
      customer: order.customer || order.customer_name || fallbackCustomer,
      created: order.created,
      totalAmount,
      subtotalBeforeDiscount,
      discountAmount,
      details,
      deliveryId: order.delivery_id == null ? null : String(order.delivery_id),
      deliveryCharge,
      paymentStatus: order.payment_status || '',
    }
  })
  const deliveryCharges = [...new Map(orderGroups.filter(group => group.deliveryCharge)
    .map(group => [group.deliveryId || `order:${group.orderId}`, {
      deliveryId: group.deliveryId, orderNumber: group.orderNumber, charge: group.deliveryCharge,
    }])).values()]
  const orderIds = orderGroups
    .map((group) => Number(group.orderId))
    .filter((id) => Number.isSafeInteger(id) && id > 0)
  const orderNumbers = orderGroups
    .map((group) => optionalText(group.orderNumber))
    .filter(Boolean)
  const tables = [
    ...new Set(orderGroups.map((group) => optionalText(group.table)).filter(Boolean)),
  ]
  const details = orderGroups.flatMap((group) => group.details)
  const totalAmount = roundPrice(
    orderGroups.reduce((sum, group) => sum + group.totalAmount, 0)
  )
  const subtotalBeforeDiscount = roundPrice(
    orderGroups.reduce((sum, group) => sum + group.subtotalBeforeDiscount, 0)
  )
  const discountAmount = roundPrice(
    orderGroups.reduce((sum, group) => sum + group.discountAmount, 0)
  )
  const groupId = orderIds.length
    ? orderIds.join('-')
    : orderNumbers.join('-') || `group-${Date.now()}`

  return {
    ...buildCashierReceiptPayload({
      order: {
        id: groupId,
        ordernumber: orderNumbers.join(' / '),
        service_point_name: tables.length === 1 ? tables[0] : fallbackTable,
        customer: fallbackCustomer,
        created: normalizedOrders[0] && normalizedOrders[0].created,
        payment: [...new Set(normalizedOrders.map(order => receiptPaymentMethod(order, fallbackPaymentMethod)))].join(' / ') || fallbackPaymentMethod,
        subtotal: totalAmount,
        subtotal_before_discount: subtotalBeforeDiscount,
        discount_amount: discountAmount,
        discount_type: discountAmount > 0 ? 'grouped' : 'none',
        discount_value: 0,
      },
      details,
      shopInfo,
      fallbackPaymentMethod,
      fallbackCustomer,
      fallbackTable,
      fallbackRemark,
      ticketKind,
    }),
    orderId: groupId,
    orderIds,
    orderGroups,
    orderCount: orderGroups.length,
    deliveryCharges,
    isTvaActive: deliveryCharges.length > 0 || isEnabled(shopInfo.activate_tva),
    vatBreakdown: normalizeVatBreakdown(details, deliveryCharges.map(entry => entry.charge)),
    ...(deliveryCharges.length ? { saleMode: 'Livraison / groupe' } : {}),
  }
}

const receiptDeliveryLines = (payload = {}) => {
  const charges = payload.deliveryCharges || (payload.deliveryCharge ? [{ charge: payload.deliveryCharge }] : [])
  return charges.map(entry => `Livraison : ${formatTicketNumber(entry.charge.feeCents / 100)} EUR${entry.orderNumber ? ` (#${entry.orderNumber})` : ''}`)
}

const appendOptionalLine = (lines, label, value) => {
  const normalized = optionalText(value)
  if (normalized) lines.push(`${label} : ${normalized}`)
  return lines
}

const receiptHeaderLines = (payload) => {
  const shopInfo = payload.shopInfo || {}
  const lines = []
  appendOptionalLine(lines, 'TEL', shopInfo.shop_phone)
  appendOptionalLine(lines, 'SIRET', shopInfo.shop_siret)
  appendOptionalLine(lines, 'NAF', shopInfo.shop_naf)
  appendOptionalLine(lines, 'TVA', shopInfo.shop_vat_number)
  splitByWords(shopInfo.shop_adress || '').forEach((line) => lines.push(line))
  return lines
}

const receiptOrderLines = (payload) => {
  const lines = []
  appendOptionalLine(lines, 'Vendeur', payload.sellerName)
  appendOptionalLine(lines, 'Caisse', payload.cashRegisterNumber)
  appendOptionalLine(lines, 'Mode', payload.saleMode)
  appendOptionalLine(lines, 'Articles', payload.itemCount)
  if (payload.paymentStatus === 'refunded') lines.push('Remboursement confirme', 'Vente initiale conservee')
  ;(payload.orderGroups || []).filter(group => group.paymentStatus === 'refunded')
    .forEach(group => lines.push(`Remboursement confirme - commande #${group.orderNumber}`))
  return lines
}

const receiptDetailGroups = (payload = {}) => {
  if (Array.isArray(payload.orderGroups) && payload.orderGroups.length > 1) {
    return payload.orderGroups.map((group) => {
      const labelParts = [`Commande #${group.orderNumber || group.orderId || ''}`]
      if (group.customer) labelParts.push(group.customer)
      return {
        label: labelParts.filter(Boolean).join(' - '),
        details: Array.isArray(group.details) ? group.details : [],
      }
    })
  }

  return [
    {
      label: '',
      details: Array.isArray(payload.details) ? payload.details : [],
    },
  ]
}

const buildEscPosQrCode = (value, size = 6) => {
  const data = Buffer.from(String(value), 'utf8')
  const storeLength = data.length + 3
  return Buffer.concat([
    Buffer.from([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]),
    Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size]),
    Buffer.from([
      0x1d,
      0x28,
      0x6b,
      storeLength & 0xff,
      (storeLength >> 8) & 0xff,
      0x31,
      0x50,
      0x30,
    ]),
    data,
    Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]),
  ])
}

const buildCashierEscPos = (payload) => {
  const esc = (text) => Buffer.from(text, 'ascii')
  const alignLeft = () => Buffer.from([0x1b, 0x61, 0])
  const alignCenter = () => Buffer.from([0x1b, 0x61, 1])
  const alignRight = () => Buffer.from([0x1b, 0x61, 2])
  const boldOn = () => Buffer.from([0x1b, 0x45, 1])
  const boldOff = () => Buffer.from([0x1b, 0x45, 0])
  const doubleOn = () => Buffer.from([0x1d, 0x21, 0x11])
  const doubleOff = () => Buffer.from([0x1d, 0x21, 0x00])
  const line = () => esc('--------------------------------\n')
  const cut = () => Buffer.from([0x1d, 0x56, 0x00])
  const euroSymbol = Buffer.from([0x80])
  const output = []
  const push = (...buffers) => buffers.forEach((buffer) => output.push(buffer))
  const shopInfo = payload.shopInfo || {}

  push(Buffer.from([0x1b, 0x40]))
  push(Buffer.from([0x1b, 0x74, 0x10]))
  push(alignCenter(), boldOn(), doubleOn())
  push(esc(`${shopInfo.shop_name || ''}\n`))
  push(doubleOff(), boldOff())
  push(
    alignCenter(),
    boldOn(),
    esc(`${payload.ticketTitle || 'Ticket de caisse'}\n`),
    boldOff()
  )
  receiptHeaderLines(payload).forEach((lineText) => {
    push(alignCenter(), esc(`${lineText}\n`))
  })
  push(
    alignLeft(),
    boldOn(),
    esc(`${payload.table || ''}\n`),
    boldOff(),
    esc('Commande n° '),
    boldOn(),
    esc(`${payload.orderNumber}\n`),
    boldOff(),
    esc('Date : '),
    boldOn(),
    esc(`${payload.currentDate}\n`),
    boldOff()
  )
  receiptOrderLines(payload).forEach((lineText) => {
    push(alignLeft(), esc(`${lineText}\n`))
  })
  push(
    boldOn(),
    esc(`${formatReceiptProductHeader(payload.isTvaActive)}\n`),
    boldOff()
  )
  push(line())

  receiptDetailGroups(payload).forEach((group) => {
    if (group.label) {
      push(alignLeft(), boldOn(), esc(`${group.label}\n`), boldOff())
    }
    group.details.forEach((item) => {
      push(
        alignLeft(),
        esc(`${formatReceiptProductLine(item, payload.isTvaActive)} `),
        euroSymbol,
        esc('\n')
      )
      receiptCustomizationLines(item).forEach((lineText) => {
        push(alignLeft(), esc(`${lineText}\n`))
      })
    })
  })
  receiptDeliveryLines(payload).forEach(lineText => push(alignLeft(), esc(`${lineText}\n`)))
  push(line())

  if (payload.discountAmount > 0) {
    push(
      alignRight(),
      esc(`SOUS-TOTAL : ${formatTicketNumber(payload.subtotalBeforeDiscount)} `),
      euroSymbol,
      esc('\n'),
      alignRight(),
      esc(`REMISE : -${formatTicketNumber(payload.discountAmount)} `),
      euroSymbol,
      esc('\n')
    )
  }

  if (payload.isTvaActive) {
    payload.vatBreakdown.forEach((item) => {
      push(
        alignRight(),
        esc(`HT (${formatVatRate(item.vatRate)}) : ${formatTicketNumber(item.totalHt)} `),
        euroSymbol,
        esc('\n'),
        alignRight(),
        esc(`TVA (${formatVatRate(item.vatRate)}) : ${formatTicketNumber(item.totalVat)} `),
        euroSymbol,
        esc('\n')
      )
    })
  }

  push(alignRight(), boldOn(), doubleOn())
  push(
    esc(`TOTAL${payload.isTvaActive ? ' TTC' : '*'} : ${formatTicketNumber(payload.totalAmount)} `),
    euroSymbol,
    esc('\n'),
    doubleOff(),
    boldOff(),
    esc('\n'),
    alignRight(),
    esc(`${receiptPaymentLines(payload).join('\n')}\n`),
    line(),
    alignCenter()
  )
  const qrUrl =
    payload.ticketKind === 'commande'
      ? ''
      : optionalText(shopInfo.receipt_review_qr_url)
  if (qrUrl) {
    push(
      alignCenter(),
      esc(`${shopInfo.receipt_review_qr_label || 'Votre avis nous intéresse'}\n`),
      buildEscPosQrCode(qrUrl),
      esc('\n')
    )
  }
  if (payload.ticketKind === 'commande') {
    push(esc('Presentez ce ticket au comptoir\n'))
  } else {
    push(
      esc('À très bientôt !\n'),
      esc(`${shopInfo.shop_name || ''}\n`),
      esc('Made with smarteat.fr\n')
    )
  }
  if (!payload.isTvaActive) {
    push(esc('* TVA non applicable, art. 293 B du CGI\n'))
  }
  normalizeCardTicketPayloads(payload).forEach((cardPayload) => {
    push(line())
    push(alignCenter(), boldOn(), esc(`${CARD_TICKET_TITLE}\n`), boldOff())
    cardTicketLines(cardPayload).forEach(([label, value]) => {
      push(alignLeft(), esc(`${label} : ${value}\n`))
    })
    push(line(), alignCenter(), boldOn(), esc('Paiement accepté\n'), boldOff())
  })
  push(esc('\n\n\n\n'), cut())
  return Buffer.concat(output)
}

const buildCashierCloudXml = (payload) => {
  const shopInfo = payload.shopInfo || {}
  const headerXml = receiptHeaderLines(payload)
    .map(
      (line) =>
        `<text width="1" height="1" align="center">${xmlEscape(line)}</text><feed line="1"/>`
    )
    .join('')
  const orderInfoXml = receiptOrderLines(payload)
    .map(
      (line) =>
        `<text align="left">${xmlEscape(line)}</text><feed line="1"/>`
    )
    .join('')
  const productXml = receiptDetailGroups(payload)
    .map((group) => {
      const groupHeaderXml = group.label
        ? `<text em="true" align="left">${xmlEscape(group.label)}</text><feed line="1"/>`
        : ''
      const linesXml = group.details
        .map((item) => {
          const customizationXml = receiptCustomizationLines(item)
            .map(
              (line) =>
                `<text align="left">${xmlEscape(line)}</text><feed line="1"/>`
            )
            .join('')
          return (
            `<text em="true" align="left">${xmlEscape(formatReceiptProductLine(item, payload.isTvaActive))} \u20AC</text>` +
            '<feed line="1"/>' +
            customizationXml
          )
        })
        .join('')
      return groupHeaderXml + linesXml
    })
    .join('')
  const vatXml = payload.isTvaActive
    ? payload.vatBreakdown
        .map(
          (item) =>
            `<text align="right">HT (${xmlEscape(formatVatRate(item.vatRate))}): ${xmlEscape(formatPrice(item.totalHt))} \u20AC</text>` +
            '<feed line="1"/>' +
            `<text align="right">TVA (${xmlEscape(formatVatRate(item.vatRate))}): ${xmlEscape(formatPrice(item.totalVat))} \u20AC</text>` +
            '<feed line="1"/>'
        )
        .join('')
    : ''
  const totalLabel = `TOTAL${payload.isTvaActive ? ' TTC' : '*'}`
  const discountXml = payload.discountAmount > 0
    ? `<text align="right">SOUS-TOTAL : ${xmlEscape(formatPrice(payload.subtotalBeforeDiscount))} \u20AC</text>` +
      '<feed line="1"/>' +
      `<text align="right">REMISE : -${xmlEscape(formatPrice(payload.discountAmount))} \u20AC</text>` +
      '<feed line="1"/>'
    : ''

  return (
    '<?xml version="1.0" encoding="utf-8" ?>' +
    '<PrintRequestInfo><ePOSPrint><Parameter>' +
    '<devid>local_printer</devid><timeout>10000</timeout>' +
    '</Parameter><PrintData>' +
    '<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">' +
    '<text smooth="true"></text>' +
    `<text em="true" align="center" width="2" height="2">${xmlEscape(shopInfo.shop_name)}</text>` +
    '<feed line="1"/>' +
    `<text em="true" align="center">${xmlEscape(payload.ticketTitle || 'Ticket de caisse')}</text>` +
    '<feed line="1"/>' +
    headerXml +
    '<feed line="1"/>' +
    `<text em="true" align="left">${xmlEscape(payload.table)}</text>` +
    '<feed line="1"/>' +
    `<text em="false">Commande n° ${xmlEscape(payload.orderNumber)}</text>` +
    '<feed line="1"/>' +
    `<text>Date : ${xmlEscape(payload.currentDate)}</text>` +
    '<feed line="1"/>' +
    orderInfoXml +
    `<text>${xmlEscape(formatReceiptProductHeader(payload.isTvaActive))}\n</text>` +
    '<text>--------------------------------</text><feed line="1"/>' +
    productXml +
    receiptDeliveryLines(payload).map(line => `<text align="left">${xmlEscape(line)}</text><feed line="1"/>`).join('') +
    '<text>--------------------------------</text><feed line="1"/>' +
    discountXml +
    vatXml +
    `<text align="right" width="2" height="2">${totalLabel} : ${xmlEscape(formatPrice(payload.totalAmount))} \u20AC</text>` +
    '<feed line="2"/>' +
    (payload.ticketKind === 'commande'
      ? '<text align="center" em="true">A PAYER AU COMPTOIR</text>'
      : receiptPaymentLines(payload).map(text => `<text>${xmlEscape(text)}</text>`).join('<feed line="1"/>')) +
    '<feed line="1"/><text>--------------------------------</text><feed line="2"/>' +
    (payload.ticketKind !== 'commande' && optionalText(shopInfo.receipt_review_qr_url)
      ? `<text align="center">${xmlEscape(shopInfo.receipt_review_qr_label || 'Votre avis nous intéresse')}</text><feed line="1"/>` +
        `<symbol type="qrcode" level="h" width="6" height="6">${xmlEscape(shopInfo.receipt_review_qr_url)}</symbol><feed line="1"/>`
      : '') +
    (payload.ticketKind === 'commande'
      ? '<text align="center">Presentez ce ticket au comptoir</text>'
      : '<text align="center">À très bientôt !</text><feed line="1"/>' +
        `<text align="center">${xmlEscape(shopInfo.shop_name)}</text>` +
        '<feed line="1"/><text align="center">Made with smarteat.fr</text>') +
    normalizeCardTicketPayloads(payload)
      .map((cardPayload) => (
        '<feed line="1"/><text>--------------------------------</text><feed line="1"/>' +
        `<text align="center" em="true">${CARD_TICKET_TITLE}</text><feed line="1"/>` +
        cardTicketLines(cardPayload)
          .map(([label, value]) => (
            `<text align="left" em="false">${xmlEscape(label)} : ${xmlEscape(value)}</text><feed line="1"/>`
          ))
          .join('') +
        '<text>--------------------------------</text><feed line="1"/>' +
        '<text em="true" align="center">Paiement accepté</text><feed line="1"/>'
      ))
      .join('') +
    '<feed line="3"/><cut/></epos-print></PrintData></ePOSPrint></PrintRequestInfo>'
  )
}

const renderText = (text, options = {}) => ({
  type: 'text',
  text: String(text == null ? '' : text),
  align: options.align || 'left',
  bold: Boolean(options.bold),
  size: options.size || 'normal',
})

const renderSeparator = () => ({ type: 'separator' })

const renderFeed = (lines = 1) => ({ type: 'feed', lines })

const renderCut = () => ({ type: 'cut' })

const normalizeCardTicketPayloads = (payload = {}) => {
  const payloads = Array.isArray(payload.cardTicketPayloads)
    ? payload.cardTicketPayloads
    : [payload.cardTicketPayload]
  return payloads.filter(Boolean)
}

const renderColumns = (columns, fallbackText, options = {}) => ({
  type: 'columns',
  columns,
  fallbackText,
  align: options.align || 'left',
  bold: Boolean(options.bold),
  size: options.size || 'normal',
})

const buildCashierTicketData = (payload = {}) => {
  const shopInfo = payload.shopInfo || {}
  const shop = {
    name: optionalText(shopInfo.shop_name),
    phone: optionalText(shopInfo.shop_phone),
    address: optionalText(shopInfo.shop_adress),
    siret: optionalText(shopInfo.shop_siret),
    naf: optionalText(shopInfo.shop_naf),
    vatNumber: optionalText(shopInfo.shop_vat_number),
    receiptReviewQrUrl: optionalText(shopInfo.receipt_review_qr_url),
    receiptReviewQrLabel: optionalText(shopInfo.receipt_review_qr_label),
  }
  const details = Array.isArray(payload.details) ? payload.details : []
  const items = details.map((item) => ({
    name: optionalText(item.name),
    qty: Number(item.qty) || 0,
    total: roundPrice(item.total),
    vatRate: getItemVatRate(item),
    customizations: receiptCustomizationLines(item).map((line) =>
      line.replace(/^\s*-\s*/, '')
    ),
  }))
  const sections = [
    {
      id: 'shop_header',
      lines: [
        renderText(shop.name, { align: 'center', bold: true, size: 'double' }),
        renderText(payload.ticketTitle || 'Ticket de caisse', {
          align: 'center',
          bold: true,
        }),
        ...receiptHeaderLines(payload).map((line) =>
          renderText(line, { align: 'center' })
        ),
      ],
    },
    {
      id: 'order_header',
      lines: [
        renderText(payload.table || '', { bold: true }),
        renderText(`Commande n° ${payload.orderNumber || ''}`, { bold: true }),
        renderText(`Date : ${payload.currentDate || ''}`, { bold: true }),
      ],
    },
    {
      id: 'order_meta',
      lines: [...receiptOrderLines(payload), ...receiptDeliveryLines(payload)].map((line) => renderText(line)),
    },
    {
      id: 'items',
      lines: [
        renderText(formatReceiptProductHeader(payload.isTvaActive), {
          bold: true,
        }),
        renderSeparator(),
        ...receiptDetailGroups(payload).flatMap((group) => [
          ...(group.label ? [renderText(group.label, { bold: true })] : []),
          ...group.details.flatMap((item) => [
            renderColumns(
              [
                { key: 'qty', text: `${item.qty || 0}x`, width: 4 },
                { key: 'name', text: optionalText(item.name), width: 20 },
                {
                  key: 'vatRate',
                  text: formatCompactVatRate(item),
                  width: payload.isTvaActive ? 5 : 0,
                  align: 'right',
                },
                {
                  key: 'total',
                  text: `${formatTicketNumber(item.total)} EUR`,
                  width: 8,
                  align: 'right',
                },
              ].filter((column) => column.width > 0),
              `${formatReceiptProductLine(item, payload.isTvaActive)} EUR`
            ),
            ...receiptCustomizationLines(item).map((line) => renderText(line)),
          ]),
        ]),
        renderSeparator(),
      ],
    },
    {
      id: 'totals',
      lines: [
        ...(payload.discountAmount > 0
          ? [
              renderText(
                `SOUS-TOTAL : ${formatTicketNumber(
                  payload.subtotalBeforeDiscount
                )} EUR`,
                { align: 'right' }
              ),
              renderText(
                `REMISE : -${formatTicketNumber(payload.discountAmount)} EUR`,
                { align: 'right' }
              ),
            ]
          : []),
        ...(payload.isTvaActive
          ? payload.vatBreakdown.flatMap((item) => [
              renderText(
                `HT (${formatVatRate(item.vatRate)}) : ${formatTicketNumber(
                  item.totalHt
                )} EUR`,
                { align: 'right' }
              ),
              renderText(
                `TVA (${formatVatRate(item.vatRate)}) : ${formatTicketNumber(
                  item.totalVat
                )} EUR`,
                { align: 'right' }
              ),
            ])
          : []),
        renderText(
          `TOTAL${payload.isTvaActive ? ' TTC' : '*'} : ${formatTicketNumber(
            payload.totalAmount
          )} EUR`,
          { align: 'right', bold: true, size: 'double' }
        ),
        ...receiptPaymentLines(payload).map(text => renderText(text, { align: 'right' })),
        renderSeparator(),
      ],
    },
  ]
  if (payload.ticketKind !== 'commande' && shop.receiptReviewQrUrl) {
    sections.push({
      id: 'review_qr',
      lines: [
        {
          type: 'qr',
          label: shop.receiptReviewQrLabel || 'Votre avis nous intéresse',
          value: shop.receiptReviewQrUrl,
          align: 'center',
        },
      ],
    })
  }
  normalizeCardTicketPayloads(payload).forEach((cardPayload, index) => {
    sections.push({
      id: `card_ticket_${index + 1}`,
      lines: [
        renderSeparator(),
        renderText(CARD_TICKET_TITLE, { align: 'center', bold: true }),
        ...cardTicketLines(cardPayload).map(([label, value]) =>
          renderText(`${label} : ${value}`)
        ),
        renderSeparator(),
        renderText('Paiement accepté', { align: 'center', bold: true }),
      ],
    })
  })
  sections.push({
    id: 'footer',
    lines:
      payload.ticketKind === 'commande'
        ? [
            renderText('Presentez ce ticket au comptoir', { align: 'center' }),
            renderFeed(4),
            renderCut(),
          ]
        : [
            renderText('À très bientôt !', { align: 'center' }),
            renderText(shop.name, { align: 'center' }),
            renderText('Made with smarteat.fr', { align: 'center' }),
            ...(!payload.isTvaActive
              ? [renderText('* TVA non applicable, art. 293 B du CGI')]
              : []),
            renderFeed(4),
            renderCut(),
          ],
  })

  return {
    schemaVersion: 1,
    kind:
      payload.ticketKind === 'commande' ? 'order_ticket' : 'cashier_receipt',
    business: {
      orderId: payload.orderId,
      orderIds: payload.orderIds || [],
      orderNumber: payload.orderNumber,
      orderGroups: Array.isArray(payload.orderGroups)
        ? payload.orderGroups.map((group) => ({
            orderId: group.orderId,
            orderNumber: group.orderNumber,
            table: group.table,
            customer: group.customer,
            totalAmount: group.totalAmount,
          }))
        : [],
      ticketKind: payload.ticketKind,
      ticketType: payload.ticketType,
      ticketTitle: payload.ticketTitle,
      shop,
      table: payload.table,
      customer: payload.customer,
      created: payload.created,
      currentDate: payload.currentDate,
      paymentMethod: payload.paymentMethod,
      ...(payload.paymentParts?.length && { paymentParts: payload.paymentParts }),
      saleMode: payload.saleMode,
      sellerName: payload.sellerName,
      cashRegisterNumber: payload.cashRegisterNumber,
      itemCount: payload.itemCount,
      ...(payload.deliveryCharge ? { deliveryCharge: payload.deliveryCharge } : {}),
      ...(payload.deliveryCharges?.length ? { deliveryCharges: payload.deliveryCharges } : {}),
      paymentStatus: payload.paymentStatus,
      remark: payload.remark,
      items,
      totals: {
        totalAmount: payload.totalAmount,
        subtotalBeforeDiscount: payload.subtotalBeforeDiscount,
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        discountAmount: payload.discountAmount,
      },
      vatBreakdown: payload.vatBreakdown,
      isTvaActive: payload.isTvaActive,
    },
    render: {
      paperWidth: 32,
      sections,
    },
  }
}

const sendCashierReceipt = ({
  payload,
  smartPrint,
  printerIp,
  dispatch,
  fetchImplementation,
} = {}) => {
  if (!payload || !payload.orderId) {
    throw new TypeError('La commande est introuvable pour l’impression.')
  }

  if (isEnabled(smartPrint)) {
    const requestFetch =
      fetchImplementation || (typeof fetch === 'function' ? fetch : null)
    if (!requestFetch || !printerIp) {
      throw new TypeError('SmartPrint n’est pas configuré.')
    }
    try {
      Promise.resolve(
        requestSmartPrint(requestFetch, printerIp, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketType:
              payload.ticketKind === 'commande'
                ? 'cuisine'
                : payload.ticketType || 'caisse',
            dataFormatESCPOS: buildCashierEscPos(payload).toString('base64'),
            dataFormatXML: buildCashierCloudXml(payload),
            ticketData: buildCashierTicketData(payload),
          }),
        })
      ).then(async (result) => {
        if (Array.isArray(printerIp)) await notifySmartPrint(dispatch, result)
      }).catch(() => {})
    } catch (error) {
      // The job was attempted; printer transport errors are intentionally ignored.
    }
    if (!Array.isArray(printerIp) && typeof dispatch === 'function') {
      dispatch('notifications/success', 'Impression envoyée.', { root: true })
    }
    return true
  }

  if (typeof dispatch !== 'function') {
    throw new TypeError('Le service d’impression cloud est indisponible.')
  }
  try {
    Promise.resolve(
      dispatch('printing/postPrintingJob', {
        requete: buildCashierCloudXml(payload),
        ticketType: payload.ticketType || 'caisse',
        orderId: payload.orderId,
      })
    ).catch(() => {})
  } catch (error) {
    // The job was attempted; printer transport errors are intentionally ignored.
  }
  return true
}

module.exports = {
  buildCashierCloudXml,
  buildCashierEscPos,
  buildCashierTicketData,
  buildGroupedCashierReceiptPayload,
  buildCashierReceiptPayload,
  formatReceiptProductHeader,
  formatReceiptProductLine,
  receiptHeaderLines,
  receiptOrderLines,
  receiptDeliveryLines,
  buildEscPosQrCode,
  sendCashierReceipt,
  splitByWords,
}
