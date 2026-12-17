const moment = require('moment')
const { isLocalPrinterIp: isKitchenPrinterIp, requestSmartPrint, notifySmartPrint } = require('./smartPrint')
const { groupCustomizationSelections } = require('./customizations')

const xmlEscape = (value) =>
  String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const splitByWords = (value, maxLength = 30) => {
  const lines = []
  let current = ''

  String(value || '')
    .split(' ')
    .filter(Boolean)
    .forEach((word) => {
      if (current && current.length + word.length + 1 > maxLength) {
        lines.push(current)
        current = word
      } else {
        current = current ? `${current} ${word}` : word
      }
    })

  if (current) lines.push(current)
  return lines
}

const formatAmount = (value) => {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount.toFixed(2).replace('.', ',') : '0,00'
}

const isEnabled = (value) => [true, 1, '1', 'true'].includes(value)

const optionalText = (value) => String(value == null ? '' : value).trim()

const getSaleMode = (order = {}) =>
  order.fulfillment_type === 'delivery' || order.delivery_id != null ? 'Livraison' :
  order.sale_mode || order.saleMode ||
  (isEnabled(order.is_takeaway) ? 'À emporter' : 'Sur place')

const getChoiceName = (choice = {}) =>
  String(choice.choice_name || choice.choiceName || choice.name || '').trim()

const getStepName = (choice = {}) =>
  String(choice.step_name || choice.stepName || '').trim()

const getCustomizationLabel = (choice = {}) => {
  const choiceName = getChoiceName(choice)
  const stepName = getStepName(choice)
  if (!choiceName) return ''
  return stepName ? `${stepName} : ${choiceName}` : choiceName
}

const { weightLabel } = require('./weightedProduct')
const customizationLines = (item = {}) => {
  if (item.weight_grams) return [weightLabel(item, 'EUR')]
  const choices = Array.isArray(item.customizationList) ? item.customizationList : []
  if (!choices.some((choice) => choice.selection_path?.length > 1)) {
    return choices.map(getCustomizationLabel).filter(Boolean)
  }

  return groupCustomizationSelections(choices).flatMap((group) => {
    const label = [group.context?.replaceAll(' › ', ' / '), group.stepName]
      .filter(Boolean).join(' / ')
    return group.choices.map((choice) => label ? `${label} : ${choice.name}` : choice.name)
  })
}

const getItemPrice = (item = {}) =>
  item.total === undefined || item.total === null ? item.price : item.total

const ORDER_TICKET_PRODUCT_NAME_WIDTH = 24
const ORDER_TICKET_SEPARATOR = '------------------------------------'
const ORDER_TICKET_PRODUCT_HEADER = `QTE   ${'PRODUIT'.padEnd(
  ORDER_TICKET_PRODUCT_NAME_WIDTH
)}PRIX`

const sumDetails = (details) =>
  (Array.isArray(details) ? details : []).reduce(
    (sum, item) => sum + (Number(getItemPrice(item)) || 0),
    0
  )

const formatDate = (value) =>
  moment(value || new Date()).local().format('DD/MM/YYYY [à] HH:mm')

const buildOrderTicketPayload = ({
  order = {},
  details = [],
  shopInfo = {},
  fallbackTable = 'Comptoir',
  fallbackPaymentMethod = '',
} = {}) => {
  const normalizedDetails = Array.isArray(details) ? details : []
  return {
    orderId: order.id || order.orderId,
    orderNumber: order.ordernumber || order.orderNumber || order.id || '',
    table:
      order.service_point_name ||
      order.username ||
      order.table ||
      fallbackTable,
    customer: order.customer || order.customer_name || 'Client',
    created: order.created || new Date(),
    paymentMethod:
      order.payment || order.used_payment_method || fallbackPaymentMethod || '',
    saleMode: getSaleMode(order),
    total: order.subtotal == null ? sumDetails(normalizedDetails) : order.subtotal,
    remark: order.remark || '',
    details: normalizedDetails,
    shopInfo,
  }
}

const buildOrderTicketEscPos = (payload = {}) => {
  const esc = (text) => Buffer.from(String(text || ''), 'latin1')
  const alignLeft = () => Buffer.from([0x1b, 0x61, 0])
  const alignCenter = () => Buffer.from([0x1b, 0x61, 1])
  const boldOn = () => Buffer.from([0x1b, 0x45, 1])
  const boldOff = () => Buffer.from([0x1b, 0x45, 0])
  const doubleOn = () => Buffer.from([0x1d, 0x21, 0x11])
  const doubleHeightOn = () => Buffer.from([0x1d, 0x21, 0x01])
  const doubleOff = () => Buffer.from([0x1d, 0x21, 0x00])
  const tripleOn = () => Buffer.from([0x1d, 0x21, 0x22])
  const line = () => esc(`${ORDER_TICKET_SEPARATOR}\n`)
  const cut = () => Buffer.from([0x1d, 0x56, 0x00])
  const euroSymbol = Buffer.from([0x80])
  const output = []
  const push = (...buffers) => buffers.forEach((buffer) => output.push(buffer))
  const shop = payload.shopInfo || {}

  push(Buffer.from([0x1b, 0x40]), Buffer.from([0x1b, 0x74, 0x10]))
  push(alignCenter(), boldOn(), doubleOff(), esc(`${shop.shop_name || ''}\n`))
  push(doubleOff(), boldOff(), esc('\n'))

  push(
    alignCenter(),
    boldOn(),
    doubleOn(),
    esc('Commande\n'),
    tripleOn(),
    esc(`#${payload.orderNumber}\n`),
    boldOff(),
    doubleOff()
  )
  push(
    alignCenter(),
    boldOn(),
    doubleOn(),
    esc(`${payload.table || ''}\n`),
    doubleOff(),
    boldOff()
  )
  push(
    alignCenter(),
    boldOn(),
    doubleOn(),
    esc(`Client:${payload.customer || ''}\n`),
    doubleOff(),
    boldOff()
  )
  push(alignCenter(), boldOn(), esc(`${formatDate(payload.created)}\n\n`), boldOff())

  push(
    boldOn(),
    alignLeft(),
    esc(`${ORDER_TICKET_PRODUCT_HEADER}\n`),
    boldOff(),
    line()
  )

  payload.details.forEach((item) => {
    const qty = `${item.qty || 0}x`.padEnd(5)
    const name = String(item.name || '')
      .padEnd(ORDER_TICKET_PRODUCT_NAME_WIDTH)
      .slice(0, ORDER_TICKET_PRODUCT_NAME_WIDTH)
    const price = formatAmount(getItemPrice(item)).padStart(7)
    push(
      alignLeft(),
      boldOn(),
      doubleHeightOn(),
      esc(`${qty}${name}${price} `),
      euroSymbol,
      esc('\n'),
      doubleOff(),
      boldOff()
    )
    customizationLines(item).forEach((customization) => {
      splitByWords(customization).forEach((lineText) =>
        push(
          alignLeft(),
          boldOn(),
          esc(`  - ${lineText}\n`),
          boldOff()
        )
      )
    })
  })

  push(line(), esc('\n'), alignCenter(), boldOn(), doubleOn())
  push(esc(`TOTAL : ${formatAmount(payload.total)} `), euroSymbol)
  push(doubleOff(), boldOff(), esc('\n'))
  push(
    alignCenter(),
    boldOn(),
    doubleOn(),
    esc(`${payload.saleMode || ''}\n`),
    doubleOff(),
    boldOff(),
    esc('\n')
  )
  if (payload.paymentMethod) {
    push(
      alignCenter(),
      boldOn(),
      esc(`Paiement : ${payload.paymentMethod}\n`),
      boldOff(),
      esc('\n')
    )
  }
  push(line())

  if (payload.remark) {
    push(alignCenter(), doubleOn(), boldOn(), esc('----------\n'))
    push(alignLeft(), esc(`NOTE: ${payload.remark}\n`))
    push(alignCenter(), esc('----------\n'), doubleOff(), boldOff())
  }

  push(alignCenter(), esc('Made with smarteat.fr\n\n\n\n\n'), cut())
  return Buffer.concat(output)
}

const buildOrderTicketCloudXml = (payload = {}) => {
  const shop = payload.shopInfo || {}
  const paymentXml = payload.paymentMethod
    ? `<text em="true" align="center" width="1" height="1">Paiement : ${xmlEscape(payload.paymentMethod)}</text><feed line="2"/>`
    : ''
  const lines = payload.details
    .map((item) => {
      const qty = `${item.qty || 0}x`.padEnd(5)
      const name = String(item.name || '')
        .padEnd(ORDER_TICKET_PRODUCT_NAME_WIDTH)
        .slice(0, ORDER_TICKET_PRODUCT_NAME_WIDTH)
      const price = formatAmount(getItemPrice(item)).padStart(7)
      const customizations = customizationLines(item)
        .map(
          (customization) =>
            `<text align="left">  - ${xmlEscape(customization)}</text><feed line="1"/>`
        )
        .join('')
      return (
        `<text em="true" align="left" width="1" height="2">${xmlEscape(`${qty}${name}${price} €`)}</text>` +
        '<feed line="1"/>' +
        customizations
      )
    })
    .join('')

  return (
    '<?xml version="1.0" encoding="utf-8" ?>' +
    '<PrintRequestInfo><ePOSPrint><Parameter><devid>local_printer</devid><timeout>10000</timeout></Parameter><PrintData>' +
    '<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">' +
    `<text em="true" align="center" width="1" height="1">${xmlEscape(shop.shop_name)}</text><feed line="1"/>` +
    '<feed line="1"/>' +
    `<text em="true" align="center" width="3" height="3">Commande n°${xmlEscape(payload.orderNumber)}</text><feed line="1"/>` +
    `<text em="true" align="center" width="2" height="2">${xmlEscape(payload.table)}</text><feed line="1"/>` +
    `<text em="true" align="center" width="2" height="2">Client:${xmlEscape(payload.customer)}</text><feed line="1"/>` +
    `<text em="true" align="center" width="1" height="1">${xmlEscape(formatDate(payload.created))}</text><feed line="2"/>` +
    `<text align="left"> ${xmlEscape(ORDER_TICKET_PRODUCT_HEADER)}</text><feed line="1"/>` +
    `<text align="left">${ORDER_TICKET_SEPARATOR}</text><feed line="2"/>` +
    lines +
    `<text align="left">${ORDER_TICKET_SEPARATOR}</text><feed line="1"/>` +
    `<text em="true" align="center" width="2" height="2">TOTAL : ${xmlEscape(formatAmount(payload.total))} €</text><feed line="1"/>` +
    `<text em="true" align="center" width="2" height="2">${xmlEscape(payload.saleMode)}</text><feed line="2"/>` +
    paymentXml +
    `<text align="left">${ORDER_TICKET_SEPARATOR}</text><feed line="2"/>` +
    (payload.remark
      ? `<text em="true" align="left">NOTE: ${xmlEscape(payload.remark)}</text><feed line="1"/>`
      : '') +
    '<feed line="1"/><text align="center">Made with smarteat.fr</text><feed line="3"/><cut/></epos-print></PrintData></ePOSPrint></PrintRequestInfo>'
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

const renderColumns = (columns, fallbackText, options = {}) => ({
  type: 'columns',
  columns,
  fallbackText,
  align: options.align || 'left',
  bold: Boolean(options.bold),
  size: options.size || 'normal',
})

const buildOrderTicketData = (payload = {}) => {
  const shop = payload.shopInfo || {}
  const details = Array.isArray(payload.details) ? payload.details : []
  const items = details.map((item) => ({
    name: optionalText(item.name),
    qty: Number(item.qty) || 0,
    price: Number(getItemPrice(item)) || 0,
    customizations: customizationLines(item),
  }))
  const itemLines = [
    renderText(ORDER_TICKET_PRODUCT_HEADER, { bold: true }),
    renderSeparator(),
    ...details.flatMap((item) => {
      const qty = `${item.qty || 0}x`.padEnd(5)
      const name = String(item.name || '')
        .padEnd(ORDER_TICKET_PRODUCT_NAME_WIDTH)
        .slice(0, ORDER_TICKET_PRODUCT_NAME_WIDTH)
      const price = formatAmount(getItemPrice(item)).padStart(7)
      return [
        renderColumns(
          [
            { key: 'qty', text: `${item.qty || 0}x`, width: 5 },
            {
              key: 'name',
              text: optionalText(item.name),
              width: ORDER_TICKET_PRODUCT_NAME_WIDTH,
            },
            {
              key: 'price',
              text: `${formatAmount(getItemPrice(item))} EUR`,
              width: 10,
              align: 'right',
            },
          ],
          `${qty}${name}${price} EUR`,
          { bold: true, size: 'double' }
        ),
        ...customizationLines(item).flatMap((customization) =>
          splitByWords(customization).map((line) =>
            renderText(`  - ${line}`, { bold: true })
          )
        ),
      ]
    }),
    renderSeparator(),
  ]
  const sections = [
    {
      id: 'shop_header',
      lines: [
        renderText(shop.shop_name || '', { align: 'center', bold: true }),
      ],
    },
    {
      id: 'order_header',
      lines: [
        renderText('Commande', {
          align: 'center',
          bold: true,
          size: 'double',
        }),
        renderText(`#${payload.orderNumber || ''}`, {
          align: 'center',
          bold: true,
          size: 'triple',
        }),
        renderText(payload.table || '', {
          align: 'center',
          bold: true,
          size: 'double',
        }),
        renderText(`Client:${payload.customer || ''}`, {
          align: 'center',
          bold: true,
          size: 'double',
        }),
        renderText(formatDate(payload.created), { align: 'center', bold: true }),
      ],
    },
    { id: 'items', lines: itemLines },
    {
      id: 'totals',
      lines: [
        renderText(`TOTAL : ${formatAmount(payload.total)} EUR`, {
          align: 'center',
          bold: true,
          size: 'double',
        }),
        renderText(payload.saleMode || '', {
          align: 'center',
          bold: true,
          size: 'double',
        }),
      ],
    },
  ]
  if (payload.paymentMethod) {
    sections.push({
      id: 'payment',
      lines: [
        renderText(`Paiement : ${payload.paymentMethod}`, {
          align: 'center',
          bold: true,
        }),
      ],
    })
  }
  if (payload.remark) {
    sections.push({
      id: 'remark',
      lines: [
        renderText('----------', { align: 'center', bold: true }),
        renderText(`NOTE: ${payload.remark}`),
        renderText('----------', { align: 'center', bold: true }),
      ],
    })
  }
  sections.push({
    id: 'footer',
    lines: [
      renderSeparator(),
      renderText('Made with smarteat.fr', { align: 'center' }),
      renderFeed(5),
      renderCut(),
    ],
  })

  return {
    schemaVersion: 1,
    kind: 'order_ticket',
    business: {
      orderId: payload.orderId,
      orderNumber: payload.orderNumber,
      shop: {
        name: optionalText(shop.shop_name),
      },
      table: payload.table,
      customer: payload.customer,
      created: payload.created,
      currentDate: formatDate(payload.created),
      paymentMethod: payload.paymentMethod,
      saleMode: payload.saleMode,
      total: payload.total,
      remark: payload.remark,
      items,
    },
    render: {
      paperWidth: 36,
      sections,
    },
  }
}

const sendOrderTicket = ({
  payload,
  smartPrint,
  printerIp,
  kitchenPrinterMode,
  kitchenPrinterIp,
  dispatch,
  fetchImplementation,
} = {}) => {
  if (!payload || !payload.orderId) {
    throw new TypeError("La commande est introuvable pour l'impression.")
  }

  const sharedSmartPrint = kitchenPrinterMode === 'smartprint'
  const kitchenCloud = kitchenPrinterMode === 'cloud'
  if (sharedSmartPrint || (!kitchenCloud && isEnabled(smartPrint))) {
    const requestFetch =
      fetchImplementation || (typeof fetch === 'function' ? fetch : null)
    if (sharedSmartPrint && !Array.isArray(kitchenPrinterIp) && !isKitchenPrinterIp(kitchenPrinterIp)) {
      throw new TypeError('Renseignez l’adresse IP du SmartPrint partagé dans les réglages.')
    }
    const destination = sharedSmartPrint ? kitchenPrinterIp : printerIp
    const host = typeof destination === 'string' ? destination.trim() : destination
    if (!requestFetch || !host) {
      throw new TypeError("SmartPrint n'est pas configuré.")
    }
    const send = () => requestSmartPrint(requestFetch, host, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(sharedSmartPrint ? { targetAddressSpace: 'local' } : {}),
      body: JSON.stringify({
        ticketType: 'cuisine',
        dataFormatESCPOS: buildOrderTicketEscPos(payload).toString('base64'),
        dataFormatXML: buildOrderTicketCloudXml(payload),
        ticketData: buildOrderTicketData(payload),
      }),
    })
    if (Array.isArray(host)) {
      Promise.resolve().then(send).then(result => notifySmartPrint(dispatch, result)).catch(() => {})
      return true
    }
    if (sharedSmartPrint) {
      Promise.resolve().then(send).then(
        (response) => {
          const notification = response.ok
            ? ['notifications/success', 'Ticket transmis par SmartPrint.']
            : ['notifications/error', 'SmartPrint signale un échec. Vérifiez l’imprimante cuisine et le journal SmartPrint.']
          dispatch?.(...notification, { root: true })
        },
        () => dispatch?.(
          'notifications/error',
          `SmartPrint cuisine inaccessible (${host}). Vérifiez le PC hôte et l’accès au réseau local.`,
          { root: true }
        )
      )
      return true
    }
    Promise.resolve(send()).catch(() => {})
    if (typeof dispatch === 'function') {
      dispatch('notifications/success', 'Impression envoyée.', { root: true })
    }
    return true
  }

  if (typeof dispatch !== 'function') {
    throw new TypeError("Le service d'impression cloud est indisponible.")
  }
  const job = {
    requete: buildOrderTicketCloudXml(payload),
    ticketType: 'commande',
    orderId: payload.orderId,
  }
  if (kitchenCloud) {
    Promise.resolve(dispatch('printing/postPrintingJobChecked', job)).then(
      () => dispatch(
        'notifications/success', 'Ticket cuisine ajouté à la file d’impression.', { root: true }
      ),
      () => dispatch(
        'notifications/error', 'Impossible d’ajouter le ticket cuisine à la file d’impression.', { root: true }
      )
    )
  } else {
    dispatch('printing/postPrintingJob', job)
  }
  return true
}

module.exports = {
  buildOrderTicketPayload,
  buildOrderTicketEscPos,
  buildOrderTicketCloudXml,
  buildOrderTicketData,
  isKitchenPrinterIp,
  sendOrderTicket,
  formatAmount,
}
